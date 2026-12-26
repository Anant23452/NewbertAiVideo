import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool, PoolClient } from "pg";
import { randomUUID, createHash } from "node:crypto";
import { withWorkspace } from "../../../../../packages/database/src/client.js";
import {
  current,
  csrfMatches,
  type IdentityRuntime,
} from "../identity/routes.js";
import { problem } from "../projects/routes.js";
import { active, sealLink, resolveLink, socialConfig } from "./delivery.js";
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/;
const field = (value: unknown, max: number) =>
  typeof value === "string" &&
  value.trim().length <= max &&
  !/[\u0000-\u0008\u000b-\u001f]/.test(value)
    ? value.trim()
    : "";
const missing = (reply: FastifyReply) =>
  reply
    .code(404)
    .send({ detail: "This link is unavailable or has been closed." });
export function registerSocialRoutes(
  app: FastifyInstance,
  pool: Pool,
  identity: IdentityRuntime,
) {
  const { secret, origin } = identity.config;
  const cfg = socialConfig(origin);
  const local = "/api/v1/social";
  const gate = async (
    r: FastifyRequest,
    reply: FastifyReply,
    work: (c: PoolClient, w: string) => Promise<unknown>,
  ) => {
    const session = await current(r, reply, identity);
    if (!session) return;
    if (
      r.method !== "GET" &&
      (r.headers.origin !== origin ||
        !csrfMatches(session.csrfToken, r.headers["x-csrf-token"]))
    )
      return problem(
        reply,
        r,
        403,
        "CSRF_REJECTED",
        "Refresh your session before continuing.",
      );
    const workspace = session.domain.workspace_id;
    return withWorkspace(pool, workspace, async (c) => {
      if (r.method !== "GET")
        await c.query(
          "SELECT id FROM newbert.workspaces WHERE id=$1 FOR UPDATE",
          [workspace],
        );
      return work(c, workspace);
    });
  };
  const formView = (w: string, item: any) => ({
    ...item,
    link: origin + "/join/" + sealLink(secret, "join", w, item.id),
  });
  app.get(local, (r, reply) =>
    gate(r, reply, async (c, w) => {
      const forms = await c.query(
        "SELECT id,title,owner_label,active,created_at FROM newbert.lead_forms ORDER BY created_at DESC",
      );
      const leads = await c.query(
        "SELECT id,form_id,email,consent_at,consent_version FROM newbert.lead_responses ORDER BY consent_at DESC",
      );
      const deliveries = await c.query(
        "SELECT id, CASE WHEN state='starting' AND expires_at>now()+interval '20 minutes' THEN 'scheduled' ELSE state END AS state,expires_at-interval '20 minutes' AS scheduled_at,created_at,media_id FROM newbert.social_reels ORDER BY created_at DESC LIMIT 15",
      );
      const connection = (
        await c.query(
          "SELECT id,display_name,revision FROM newbert.instagram_connections WHERE status='active' AND (expires_at>now() OR (expires_at IS NULL AND 'instagram_basic'=ANY(granted_scopes))) AND granted_scopes @> $1::text[]",
          [cfg.publishScopes],
        )
      ).rows[0];
      return {
        forms: forms.rows.map((x) => formView(w, x)),
        leads: leads.rows,
        deliveries: deliveries.rows,
        connection: connection ?? null,
        publishing: cfg.enabled,
      };
    }),
  );
  app.post(local + "/forms", (r, reply) =>
    gate(r, reply, async (c, w) => {
      const b = r.body as any,
        title = field(b?.title, 100),
        owner = field(b?.owner, 60);
      if (
        title.length < 2 ||
        owner.length < 2 ||
        !uuid.test(b?.id) ||
        b?.public !== true
      )
        return problem(
          reply,
          r,
          400,
          "FORM_INVALID",
          "Enter your brand and what people will receive.",
        );
      const old = (
        await c.query(
          "SELECT id,title,owner_label,active FROM newbert.lead_forms WHERE id=$1",
          [b.id],
        )
      ).rows[0];
      if (old) return formView(w, old);
      if (
        (await c.query("SELECT count(*)::int AS n FROM newbert.lead_forms"))
          .rows[0].n >= 25
      )
        return problem(
          reply,
          r,
          429,
          "FORM_LIMIT",
          "This workspace has reached the pilot limit of 25 forms.",
        );
      const added = await c.query(
        "INSERT INTO newbert.lead_forms(id,workspace_id,title,owner_label) VALUES($1,$2,$3,$4) RETURNING id,title,owner_label,active",
        [b.id, w, title, owner],
      );
      return formView(w, added.rows[0]);
    }),
  );
  app.delete(local + "/forms/:id", (r, reply) =>
    gate(r, reply, async (c) => {
      const { id } = r.params as any;
      if (
        !uuid.test(id) ||
        !(
          await c.query(
            "UPDATE newbert.lead_forms SET active=false WHERE id=$1",
            [id],
          )
        ).rowCount
      )
        return missing(reply);
      return { closed: true };
    }),
  );
  app.delete(local + "/leads/:id", (r, reply) =>
    gate(r, reply, async (c) => {
      const { id } = r.params as any;
      if (
        !uuid.test(id) ||
        !(await c.query("DELETE FROM newbert.lead_responses WHERE id=$1", [id]))
          .rowCount
      )
        return missing(reply);
      return { removed: true };
    }),
  );
  app.route({
    method: ["GET", "POST"],
    url: local + "/join/:token",
    bodyLimit: 2048,
    handler: async (r, reply) => {
      const claim = resolveLink(secret, "join", (r.params as any).token);
      if (!claim) return missing(reply);
      const b = r.body as any,
        email = field(b?.email, 254).toLowerCase();
      if (
        r.method === "POST" &&
        (r.headers.origin !== origin ||
          b?.consent !== true ||
          b?.website ||
          !/^(?![=+\-@])[^\s@,;"<>]+@[^\s@,;"<>]+\.[^\s@,;"<>]+$/.test(email))
      )
        return problem(
          reply,
          r,
          400,
          "LEAD_INVALID",
          "Enter your email and confirm you want to be contacted.",
        );
      return withWorkspace(pool, claim.workspace, async (c) => {
        const item = (
          await c.query(
            "SELECT title,owner_label FROM newbert.lead_forms WHERE id=$1 AND active" +
              (r.method === "GET" ? "" : " FOR UPDATE"),
            [claim.id],
          )
        ).rows[0];
        if (!item) return missing(reply);
        if (r.method === "GET") return item;
        const counts = (
          await c.query(
            "SELECT count(*)::int total,count(*) FILTER(WHERE consent_at>now()-interval '1 minute')::int recent FROM newbert.lead_responses WHERE form_id=$1",
            [claim.id],
          )
        ).rows[0];
        if (counts.recent >= 10 || counts.total >= 250)
          return problem(
            reply,
            r,
            429,
            "FORM_BUSY",
            "This form cannot accept more requests right now.",
          );
        await c.query(
          "INSERT INTO newbert.lead_responses(id,workspace_id,form_id,email) VALUES($1,$2,$3,$4) ON CONFLICT(form_id,email) DO NOTHING",
          [randomUUID(), claim.workspace, claim.id, email],
        );
        return { accepted: true };
      });
    },
  });
  app.post(local + "/reels", { bodyLimit: 4050000 }, (r, reply) =>
    gate(r, reply, async (c, w) => {
      if (!cfg.enabled)
        return problem(
          reply,
          r,
          409,
          "PUBLISH_INACTIVE",
          "Instagram delivery is not enabled on this server.",
        );
      const b = r.body as any,
        caption = field(b?.caption, 2000);
      const when =
        typeof b?.scheduledAt === "string" ? Date.parse(b.scheduledAt) : NaN;
      const scheduled =
        b?.publishNow === false &&
        when > Date.now() + 30000 &&
        when <= Date.now() + 30 * 86400000;
      if (
        !uuid.test(b?.connectionId) ||
        !/^\d{1,16}$/.test(b?.revision) ||
        !caption ||
        (!scheduled && (b?.publishNow !== true || b?.scheduledAt != null)) ||
        typeof b.video !== "string" ||
        b.video.length > 4000000
      )
        return problem(
          reply,
          r,
          400,
          "INVALID_REEL",
          "Confirm your account, reel and caption before publishing.",
        );
      const video = Buffer.from(b.video, "base64");
      if (
        video.length < 1000 ||
        video.length > 3000000 ||
        video.toString("ascii", 4, 8) !== "ftyp" ||
        !video.includes("avc1") ||
        !video.includes("mdat") ||
        !video.includes("soun") ||
        !video.includes("mp4a")
      )
        return problem(
          reply,
          r,
          400,
          "INVALID_MP4",
          "Choose an H.264 MP4 with AAC narration under 3 MB.",
        );
      if (!(await active(c, b.connectionId, b.revision, cfg)))
        return problem(
          reply,
          r,
          409,
          "STALE_CONNECTION",
          "Check the connected Instagram account and try again.",
        );
      const digest = createHash("sha256").update(video).digest("hex");
      const prior = (
        await c.query(
          "SELECT id,state FROM newbert.social_reels WHERE connection_id=$1 AND digest=$2 AND state NOT IN ('cancelled','failed')",
          [b.connectionId, digest],
        )
      ).rows[0];
      if (prior) return prior;
      if (
        (
          await c.query(
            "SELECT count(*)::int AS n FROM newbert.social_reels WHERE created_at>now()-interval '1 day'",
          )
        ).rows[0].n >= 5
      )
        return problem(
          reply,
          r,
          429,
          "REEL_LIMIT",
          "This pilot allows five reels per workspace in 24 hours.",
        );
      return (
        await c.query(
          "INSERT INTO newbert.social_reels(id,workspace_id,connection_id,connection_revision,caption,video,digest,state,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,'starting',coalesce($8::timestamptz,now())+interval '20 minutes') RETURNING id,CASE WHEN expires_at>now()+interval '20 minutes' THEN 'scheduled' ELSE state END AS state",
          [
            randomUUID(),
            w,
            b.connectionId,
            b.revision,
            caption,
            video,
            digest,
            scheduled ? new Date(when) : null,
          ],
        )
      ).rows[0];
    }),
  );
  app.delete(local + "/reels/:id", (r, reply) =>
    gate(r, reply, async (c) => {
      const { id } = r.params as any;
      if (
        !uuid.test(id) ||
        !(
          await c.query(
            "UPDATE newbert.social_reels SET state='cancelled',video=NULL WHERE id=$1 AND state IN ('starting','processing')",
            [id],
          )
        ).rowCount
      )
        return problem(
          reply,
          r,
          409,
          "ALREADY_SENT",
          "Delivery has advanced. Check the latest status.",
        );
      return { cancelled: true };
    }),
  );
  app.get(local + "/media/:token.mp4", async (r, reply) => {
    const claim = resolveLink(secret, "media", (r.params as any).token);
    if (!cfg.enabled || !claim) return missing(reply);
    const video = await withWorkspace(
      pool,
      claim.workspace,
      async (c) =>
        (
          await c.query(
            "SELECT video FROM newbert.social_reels WHERE id=$1 AND state IN ('starting','processing') AND expires_at>now()",
            [claim.id],
          )
        ).rows[0]?.video as Buffer | undefined,
    );
    if (!video) return missing(reply);
    reply
      .type("video/mp4")
      .header("Accept-Ranges", "bytes")
      .header("Content-Disposition", "attachment; filename=reel.mp4");
    const range = r.headers.range;
    if (!range) return reply.send(video);
    const m = /^bytes=(\d+)-(\d*)$/.exec(range);
    const start = Number(m?.[1]),
      end = Math.min(Number(m?.[2] || video.length - 1), video.length - 1);
    if (!m || start > end || start >= video.length)
      return reply
        .code(416)
        .header("Content-Range", "bytes */" + video.length)
        .send();
    return reply
      .code(206)
      .header(
        "Content-Range",
        "bytes " + start + "-" + end + "/" + video.length,
      )
      .send(video.subarray(start, end + 1));
  });
}
