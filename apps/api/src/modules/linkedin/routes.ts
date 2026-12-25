import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { Pool, PoolClient } from "pg";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { withWorkspace } from "../../../../../packages/database/src/client.js";
import {
  current,
  csrfMatches,
  type IdentityRuntime,
} from "../identity/routes.js";
import { sealToken } from "../instagram/config.js";
import { socialConfig } from "../social/delivery.js";
import { hash, tag } from "../projects/core.js";
import { problem } from "../projects/routes.js";
import {
  linkedInConfig,
  linkedInClient,
  scopes,
  context,
  type LinkedInClient,
} from "./provider.js";

export function registerLinkedIn(
  app: FastifyInstance,
  pool: Pool,
  identity: IdentityRuntime,
  client?: LinkedInClient,
) {
  const base = "/api/v1/linkedin",
    origin = identity.config.origin;
  const cfg = linkedInConfig(origin),
    service = client ?? linkedInClient(cfg);
  // Only availability flags are public. No profile, identifiers or credential values.
  app.get("/api/v1/connections/status", async () => {
    const ig = socialConfig(origin);
    return {
      instagram: { configured: ig.configured, publishingAvailable: ig.enabled },
      linkedin: {
        configured: cfg.configured,
        publishingAvailable: cfg.enabled,
      },
    };
  });
  const gate = async (
    r: FastifyRequest,
    reply: FastifyReply,
    run: (c: PoolClient, w: string, csrf: string) => Promise<unknown>,
  ) => {
    const s = await current(r, reply, identity);
    if (!s) return;
    const write = r.method !== "GET";
    if (
      write &&
      (r.headers.origin !== origin ||
        !csrfMatches(s.csrfToken, r.headers["x-csrf-token"]))
    )
      return problem(
        reply,
        r,
        403,
        "CSRF_REJECTED",
        "Refresh your workspace first.",
      );
    const w = s.domain.workspace_id;
    return withWorkspace(pool, w, async (c) => {
      if (write)
        await c.query(
          "SELECT id FROM newbert.workspaces WHERE id=$1 FOR UPDATE",
          [w],
        );
      return run(c, w, s.csrfToken);
    });
  };
  const cancel = (c: PoolClient) =>
    c.query(
      "UPDATE newbert.linkedin_deliveries SET state='cancelled',video=NULL,changed_at=now() WHERE state IN ('starting','uploading','processing')",
    );
  app.get(base + "/connection", (r, reply) =>
    gate(r, reply, async (c) => {
      const row = (
        await c.query(
          "SELECT id,revision,display_name,expires_at,grant_config,expires_at>now() AS valid FROM newbert.linkedin_accounts WHERE member_id IS NOT NULL",
        )
      ).rows[0];
      if (row) reply.header("ETag", tag("linkedin", row));
      const deliveries = (
        await c.query(
          "SELECT id,state,created_at,post_urn AS media_id FROM newbert.linkedin_deliveries ORDER BY created_at DESC LIMIT 15",
        )
      ).rows;
      return {
        connection: row
          ? {
              id: row.id,
              revision: row.revision,
              displayName: row.display_name,
              expiresAt: row.expires_at,
              status:
                row.valid && row.grant_config === cfg.fingerprint
                  ? "active"
                  : "reauth_required",
            }
          : null,
        deliveries,
        setup: {
          configured: cfg.configured,
          publishingAvailable: cfg.enabled,
          missing: cfg.missing,
          requiredScopes: scopes,
        },
      };
    }),
  );
  app.post(base + "/authorization", (r, reply) =>
    gate(r, reply, async (c, w, csrf) => {
      if (!cfg.configured)
        return problem(
          reply,
          r,
          503,
          "SETUP_REQUIRED",
          "Finish LinkedIn app setup first.",
        );
      if ((r.body as any)?.acknowledgedAccountAccess !== true)
        return problem(
          reply,
          r,
          400,
          "ACK_REQUIRED",
          "Confirm the requested permissions.",
        );
      const row = (
        await c.query("SELECT * FROM newbert.linkedin_accounts FOR UPDATE")
      ).rows[0];
      if (row?.member_id && tag("linkedin", row) !== r.headers["if-match"])
        return problem(
          reply,
          r,
          412,
          "CONNECTION_CHANGED",
          "Refresh the account first.",
        );
      const state = randomBytes(32).toString("hex");
      const started = await c.query(
        `INSERT INTO newbert.linkedin_accounts AS a
     (id,workspace_id,auth_hash,session_hash,auth_config,auth_generation,auth_until)
     VALUES($1,$2,$3,$4,$5,$6,now()+interval '10 minutes')
     ON CONFLICT(workspace_id) DO UPDATE SET
       auth_hash=excluded.auth_hash,session_hash=excluded.session_hash,auth_config=excluded.auth_config,
       auth_generation=excluded.auth_generation,auth_until=excluded.auth_until,
       attempts=CASE WHEN a.attempt_start<=now()-interval '10 minutes' THEN 1 ELSE a.attempts+1 END,
       attempt_start=CASE WHEN a.attempt_start<=now()-interval '10 minutes' THEN now() ELSE a.attempt_start END
     WHERE a.attempts<10 OR a.attempt_start<=now()-interval '10 minutes' RETURNING auth_until`,
        [
          randomUUID(),
          w,
          hash(state),
          hash(csrf),
          cfg.fingerprint,
          randomUUID(),
        ],
      );
      if (!started.rowCount)
        return problem(
          reply,
          r,
          429,
          "RATE_LIMIT",
          "Wait ten minutes before requesting another connection.",
        );
      const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: cfg.id,
        redirect_uri: cfg.redirect,
        state,
        scope: scopes.join(" "),
      }).toString();
      return {
        authorizationUrl: url.href,
        expiresAt: started.rows[0].auth_until,
      };
    }),
  );
  app.get(base + "/callback", async (r, reply) => {
    reply.header("Referrer-Policy", "no-referrer");
    const session = await current(r, reply, identity);
    if (!session) return;
    const w = session.domain.workspace_id;
    const end = (state: string) =>
      reply.redirect(origin + "/app/publishing?linkedin=" + state);
    const q = r.query as Record<string, unknown>;
    if (
      !cfg.configured ||
      typeof q.state !== "string" ||
      !/^[a-f0-9]{64}$/.test(q.state)
    )
      return end("invalid_state");
    try {
      const claim = await withWorkspace(
        pool,
        w,
        async (c) =>
          (
            await c.query(
              `UPDATE newbert.linkedin_accounts
       SET auth_hash=NULL,session_hash=NULL WHERE auth_hash=$1 AND session_hash=$2 AND auth_until>now() AND auth_config=$3
       RETURNING id,auth_generation`,
              [hash(q.state), hash(session.csrfToken), cfg.fingerprint],
            )
          ).rows[0],
      );
      if (!claim) return end("invalid_state");
      if (q.error !== undefined) return end("cancelled");
      if (typeof q.code !== "string" || !q.code || q.code.length > 4096)
        return end("invalid_code");
      const profile = await service.exchange(q.code);
      const envelope = sealToken(
        profile.access,
        cfg.key,
        context(w, claim.id, profile.member),
      );
      const saved = await withWorkspace(pool, w, async (c) => {
        await c.query(
          "SELECT id FROM newbert.workspaces WHERE id=$1 FOR UPDATE",
          [w],
        );
        const result = await c.query(
          `UPDATE newbert.linkedin_accounts SET revision=revision+1,member_id=$1,display_name=$2,envelope=$3,
        expires_at=$4,grant_config=$5,auth_generation=NULL,auth_until=NULL,auth_config=NULL
        WHERE auth_generation=$6 AND auth_until>now() AND id=$7`,
          [
            profile.member,
            profile.name,
            JSON.stringify(envelope),
            profile.until,
            cfg.fingerprint,
            claim.auth_generation,
            claim.id,
          ],
        );
        if (result.rowCount) await cancel(c);
        return result.rowCount;
      });
      return end(saved ? "connected" : "invalid_state");
    } catch {
      return end("connection_failed");
    }
  });
  app.delete(base + "/connection", (r, reply) =>
    gate(r, reply, async (c) => {
      const row = (
        await c.query(
          "SELECT id,revision FROM newbert.linkedin_accounts WHERE member_id IS NOT NULL FOR UPDATE",
        )
      ).rows[0];
      if (!row || tag("linkedin", row) !== r.headers["if-match"])
        return problem(
          reply,
          r,
          412,
          "CONNECTION_CHANGED",
          "Refresh the account first.",
        );
      await c.query(
        "UPDATE newbert.linkedin_accounts SET revision=revision+1,member_id=NULL,display_name=NULL,envelope=NULL,expires_at=NULL,grant_config=NULL,auth_hash=NULL,session_hash=NULL,auth_config=NULL,auth_generation=NULL,auth_until=NULL",
      );
      await cancel(c);
      return { disconnected: true };
    }),
  );
  app.post(base + "/reels", { bodyLimit: 4050000 }, (r, reply) =>
    gate(r, reply, async (c, w) => {
      if (!cfg.enabled)
        return problem(
          reply,
          r,
          409,
          "PUBLISH_INACTIVE",
          "LinkedIn delivery is disabled.",
        );
      const b = r.body as any;
      if (
        !b ||
        b.publishNow !== true ||
        typeof b.caption !== "string" ||
        !b.caption.trim() ||
        b.caption.length > 2000 ||
        b.caption.includes("\u0000") ||
        typeof b.video !== "string" ||
        b.video.length > 4000000
      )
        return problem(
          reply,
          r,
          400,
          "REVIEW_REQUIRED",
          "Review the video, profile and caption before posting.",
        );
      const bytes = Buffer.from(b.video, "base64");
      if (
        bytes.length < 76800 ||
        bytes.length > 3000000 ||
        bytes.toString("ascii", 4, 8) !== "ftyp" ||
        !bytes.includes("avc1") ||
        !bytes.includes("mdat")
      )
        return problem(
          reply,
          r,
          400,
          "INVALID_MP4",
          "Render an H.264 MP4 between 75 KB and 3 MB.",
        );
      const row = (
        await c.query(
          "SELECT id,revision,member_id FROM newbert.linkedin_accounts WHERE expires_at>now() AND grant_config=$1 AND envelope IS NOT NULL FOR SHARE",
          [cfg.fingerprint],
        )
      ).rows[0];
      if (
        !row ||
        row.id !== b.connectionId ||
        String(row.revision) !== String(b.revision)
      )
        return problem(
          reply,
          r,
          409,
          "STALE_CONNECTION",
          "Check the linked profile before posting.",
        );
      const digest = createHash("sha256")
        .update(row.member_id + ":")
        .update(bytes)
        .digest("hex");
      const prior = (
        await c.query(
          "SELECT id,state FROM newbert.linkedin_deliveries WHERE digest=$1 AND state NOT IN ('failed','cancelled')",
          [digest],
        )
      ).rows[0];
      if (prior) return prior;
      if (
        (
          await c.query(
            "SELECT count(*)::int n FROM newbert.linkedin_deliveries WHERE created_at>now()-interval '1 day'",
          )
        ).rows[0].n >= 5
      )
        return problem(
          reply,
          r,
          429,
          "PUBLISH_LIMIT",
          "Five LinkedIn deliveries are allowed per workspace in 24 hours.",
        );
      return (
        await c.query(
          "INSERT INTO newbert.linkedin_deliveries(id,workspace_id,account_id,revision,caption,digest,video,state) VALUES($1,$2,$3,$4,$5,$6,$7,'starting') RETURNING id,state",
          [
            randomUUID(),
            w,
            row.id,
            row.revision,
            b.caption.trim(),
            digest,
            bytes,
          ],
        )
      ).rows[0];
    }),
  );
  app.delete(base + "/reels/:id", (r, reply) =>
    gate(r, reply, async (c) => {
      const result = await c.query(
        "UPDATE newbert.linkedin_deliveries SET video=NULL,state='cancelled',changed_at=now() WHERE id::text=$1 AND state IN ('starting','uploading','processing')",
        [(r.params as any).id],
      );
      if (!result.rowCount)
        return problem(
          reply,
          r,
          409,
          "ALREADY_SENT",
          "Check the delivery status.",
        );
      return { cancelled: true };
    }),
  );
}
