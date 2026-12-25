import type { FastifyInstance } from "fastify";
import type { Pool, PoolClient } from "pg";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import {
  createRuntimePool,
  withWorkspace,
} from "../../../../../packages/database/src/client.js";
import {
  current,
  csrfMatches,
  type IdentityRuntime,
} from "../identity/routes.js";
import { problem } from "../projects/routes.js";
import { instagramConfig, openToken, tokenContext } from "./config.js";
const endpoint = "/api/v1/instagram/comment-rule",
  hook = "/api/v1/instagram/comments";
export function matches(word: string, text: unknown) {
  return (
    typeof text === "string" &&
    word.length >= 2 &&
    word.normalize("NFKC").toLowerCase() ===
      text.trim().normalize("NFKC").toLowerCase()
  );
}
export function verifyBody(body: Buffer, signature: unknown, secret: string) {
  if (
    !secret ||
    typeof signature !== "string" ||
    !/^sha256=[a-f0-9]{64}$/.test(signature)
  )
    return false;
  const expected = createHmac("sha256", secret).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"));
}
// The reserved prefix cannot be entered as an exact keyword.
const reelId = (value: unknown): value is string =>
  typeof value === "string" && /^\d{3,30}$/.test(value);
function target(trigger: string) {
  return trigger.startsWith("*:") ? trigger.slice(2) : null;
}
export function readRule(body: any) {
  if (body?.mode !== undefined && !["any", "keyword"].includes(body.mode))
    return;
  const any = body?.mode === "any";
  const keyword = typeof body?.keyword === "string" ? body.keyword.trim() : "";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  const link = typeof body?.link === "string" ? body.link.trim() : "";
  if (
    (any
      ? !reelId(body.mediaId)
      : !/^[\p{L}\p{M}\p{N}_-]{2,32}$/u.test(keyword)) ||
    !message ||
    message.length > 400 ||
    link.length > 500 ||
    !link.startsWith("https://") ||
    /\s/.test(link)
  )
    return;
  try {
    const u = new URL(link);
    if (
      u.username ||
      u.password ||
      !u.hostname.includes(".") ||
      u.hostname.endsWith(".local")
    )
      return;
  } catch {
    return;
  }
  return { keyword: any ? "*:" + body.mediaId : keyword, message, link };
}
export function registerReplies(
  app: FastifyInstance,
  pool: Pool,
  identity: IdentityRuntime,
  request: typeof fetch = fetch,
) {
  const cfg = instagramConfig(identity.config.origin),
    verify = process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN || "";
  const ready =
    cfg.configured &&
    verify.length >= 24 &&
    !!process.env.WORKER_DATABASE_URL &&
    process.env.INSTAGRAM_REPLIES_ENABLED === "true";
  const worker = ready
    ? createRuntimePool(process.env.WORKER_DATABASE_URL!)
    : null;
  if (worker)
    app.addHook("onClose", async () => {
      await worker.end();
    });
  const account = async (c: PoolClient) =>
    (
      await c.query(
        "SELECT id,remote_account_id,secret_ref,display_name FROM newbert.instagram_connections WHERE status='active' AND (expires_at>now() OR (expires_at IS NULL AND 'instagram_basic'=ANY(granted_scopes))) AND granted_scopes @> $1::text[] FOR SHARE",
        [cfg.replyScopes],
      )
    ).rows[0];
  async function token(c: PoolClient, w: string, row: any) {
    const s = (
      await c.query(
        "SELECT envelope FROM newbert.instagram_secrets WHERE id=$1 AND connection_id=$2",
        [row.secret_ref, row.id],
      )
    ).rows[0];
    return openToken(
      s.envelope,
      cfg.key,
      tokenContext(w, row.id, row.secret_ref),
    );
  }
  async function graph(
    id: string,
    path: string,
    t: string,
    body: object,
    onError?: (code: string) => void,
  ) {
    if (!/^\d+$/.test(id)) throw Error("Bad account");
    const res = await request(
      cfg.graphOrigin + "/" + cfg.version + "/" + id + "/" + path,
      {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(6500),
        headers: {
          Authorization: "Bearer " + t,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
    );
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) onError?.(metaError(res.status, data));
    return res.ok &&
      (data?.success === true || typeof data?.message_id === "string")
      ? "sent"
      : res.status >= 400 && res.status < 500
        ? "failed"
        : "uncertain";
  }
  function metaError(status: number, data: any) {
    const codes = [data?.error?.code, data?.error?.error_subcode].filter(
      Number.isInteger,
    );
    return codes.length ? "Meta #" + codes.join("/") : "HTTP " + status;
  }
  async function owns(c: PoolClient, connection: string, id: unknown) {
    return (
      reelId(id) &&
      !!(
        await c.query(
          "SELECT 1 FROM newbert.social_reels WHERE connection_id=$1 AND state='published' AND media_id=$2",
          [connection, id],
        )
      ).rowCount
    );
  }
  app.get(endpoint, async (r, reply) => {
    const s = await current(r, reply, identity);
    if (!s) return;
    return withWorkspace(pool, s.domain.workspace_id, async (c) => {
      const a = await account(c);
      const rule = (
        await c.query(
          "SELECT keyword,message,link,enabled,connection_id FROM newbert.comment_rules",
        )
      ).rows[0];
      const counts = (
        await c.query(
          "SELECT status,count(*)::int AS n FROM newbert.comment_receipts GROUP BY status",
        )
      ).rows;
      return {
        ready,
        reels: a
          ? (
              await c.query(
                "SELECT media_id AS id, left(caption,80) AS title FROM newbert.social_reels WHERE connection_id=$1 AND state='published' AND media_id IS NOT NULL ORDER BY created_at DESC",
                [a.id],
              )
            ).rows
          : [],
        account: a?.display_name || null,
        rule: rule
          ? {
              mode: target(rule.keyword) ? "any" : "keyword",
              mediaId: target(rule.keyword),
              keyword: target(rule.keyword) ? "" : rule.keyword,
              message: rule.message,
              link: rule.link,
              enabled: !!(
                ready &&
                a &&
                rule.enabled &&
                rule.connection_id === a.id
              ),
            }
          : null,
        counts,
      };
    });
  });
  app.post(endpoint, async (r, reply) => {
    const s = await current(r, reply, identity);
    if (!s) return;
    if (
      r.headers.origin !== identity.config.origin ||
      !csrfMatches(s.csrfToken, r.headers["x-csrf-token"])
    )
      return problem(reply, r, 403, "CSRF_REJECTED", "Refresh your browser.");
    const b = r.body as any,
      w = s.domain.workspace_id;
    if (b?.action === "pause") {
      await withWorkspace(pool, w, async (c) => {
        await c.query("UPDATE newbert.comment_rules SET enabled=false");
      });
      return { enabled: false };
    }
    if (b?.action === "check") {
      if (!worker || !reelId(b.mediaId) || typeof b.confirmAccount !== "string")
        return problem(
          reply,
          r,
          422,
          "INVALID_CHECK",
          "Select your published Reel first.",
        );
      const result = await checkRecent(w, {
        mediaId: b.mediaId,
        account: b.confirmAccount,
      });
      if (!result)
        return problem(
          reply,
          r,
          409,
          "RULE_CHANGED",
          "Refresh and select a Reel on the active account.",
        );
      return result;
    }
    const rule = readRule(b);
    if (!rule || !["save", "activate"].includes(b.action))
      return problem(
        reply,
        r,
        422,
        "INVALID_RULE",
        "Use one keyword, a short message and an HTTPS link.",
      );
    const enabled = b.action === "activate";
    return withWorkspace(pool, w, async (c) => {
      const a = await account(c);
      const media = target(rule.keyword);
      if (media && (!a || !(await owns(c, a.id, media))))
        return problem(
          reply,
          r,
          422,
          "INVALID_REEL",
          "Select a Reel published by this account in Newbird.",
        );
      if (enabled) {
        if (!ready || !a || b.confirmAccount !== a.display_name)
          return problem(
            reply,
            r,
            409,
            "ACCOUNT_REQUIRED",
            "Connect a professional Instagram account with reply permissions first.",
          );
        try {
          if (
            (await graph(
              a.remote_account_id,
              "subscribed_apps?subscribed_fields=comments",
              await token(c, w, a),
              {},
            )) !== "sent"
          )
            throw Error();
        } catch {
          return problem(
            reply,
            r,
            502,
            "SUBSCRIPTION_FAILED",
            "Meta did not confirm the comments subscription. Check the webhook and permissions.",
          );
        }
      }
      await c.query(
        `INSERT INTO newbert.comment_rules AS t(workspace_id,connection_id,remote_id,keyword,message,link,enabled) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(workspace_id) DO UPDATE SET connection_id=excluded.connection_id,remote_id=excluded.remote_id,keyword=excluded.keyword,message=excluded.message,link=excluded.link,enabled=excluded.enabled,activated_at=now()`,
        [
          w,
          a?.id || null,
          a?.remote_account_id || null,
          rule.keyword,
          rule.message,
          rule.link,
          enabled,
        ],
      );
      return { enabled };
    });
  });
  app.get(hook, async (r, reply) => {
    const q = r.query as Record<string, string>;
    if (
      !ready ||
      q["hub.mode"] !== "subscribe" ||
      q["hub.verify_token"] !== verify ||
      !/^\d{1,100}$/.test(q["hub.challenge"] || "")
    )
      return reply.code(403).send();
    return reply.type("text/plain").send(q["hub.challenge"]);
  });
  app.register(async (scope) => {
    scope.removeContentTypeParser("application/json");
    scope.addContentTypeParser(
      "application/json",
      { parseAs: "buffer", bodyLimit: 256000 },
      (_r, b, done) => done(null, b),
    );
    scope.post(hook, async (r, reply) => {
      const raw = r.body;
      if (
        !worker ||
        !Buffer.isBuffer(raw) ||
        !verifyBody(raw, r.headers["x-hub-signature-256"], cfg.appSecret)
      )
        return reply.code(403).send();
      let payload: any;
      try {
        payload = JSON.parse(raw.toString("utf8"));
      } catch {
        return reply.code(400).send();
      }
      if (payload?.object !== "instagram" || !Array.isArray(payload.entry))
        return reply.code(400).send();
      await processEntries(payload.entry);
      return { received: true };
    });
  });

  function summary() {
    return {
      checked: 0,
      matched: 0,
      duplicate: 0,
      sent: 0,
      failed: 0,
      uncertain: 0,
      error: "",
    };
  }
  // Only signed webhook events or the server's own Graph response reach this path.
  async function processEntries(
    entries: any[],
    expected?: { workspace_id: string; generation: number },
  ) {
    const result = summary();
    if (!worker) return result;
    for (const entry of entries) {
      if (!/^\d{3,40}$/.test(entry?.id) || !Array.isArray(entry.changes))
        continue;
      const stamp = Number(entry.time) * (Number(entry.time) > 1e12 ? 1 : 1000);
      if (
        !Number.isFinite(stamp) ||
        stamp < Date.now() - 7 * 86400000 ||
        stamp > Date.now() + 60000
      )
        continue;
      const owner =
        expected ||
        (
          await worker.query(
            "SELECT workspace_id FROM newbert.comment_rules WHERE enabled AND remote_id=$1",
            [entry.id],
          )
        ).rows[0];
      if (!owner) continue;
      const w = owner.workspace_id;
      for (const change of entry.changes) {
        const v = change?.value;
        if (
          change?.field !== "comments" ||
          !/^\d{3,40}$/.test(v?.id) ||
          !v?.from?.id ||
          String(v.from.id) === String(entry.id) ||
          v.parent_id ||
          !v.media?.id
        )
          continue;
        const key = createHash("sha256")
          .update(entry.id + ":" + v.id)
          .digest("hex");
        const ticket = await withWorkspace(pool, w, async (c) => {
          const a = await account(c);
          if (!a || a.remote_account_id !== String(entry.id)) return;
          const rule = (
            await c.query(
              "SELECT * FROM newbert.comment_rules WHERE enabled AND connection_id=$1 FOR UPDATE",
              [a.id],
            )
          ).rows[0];
          if (
            !rule ||
            stamp + 999 < rule.activated_at.getTime() ||
            (expected && rule.activated_at.getTime() !== expected.generation) ||
            (v.from.username &&
              v.from.username.toLowerCase() ===
                a.display_name?.toLowerCase()) ||
            (target(rule.keyword)
              ? target(rule.keyword) !== String(v.media.id) ||
                typeof v.text !== "string" ||
                !v.text.trim()
              : !matches(rule.keyword, v.text))
          )
            return;
          result.matched++;
          const got = await c.query(
            "INSERT INTO newbert.comment_receipts(workspace_id,event_hash,status) VALUES($1,$2,'pending') ON CONFLICT DO NOTHING",
            [w, key],
          );
          if (got.rowCount) return { generation: rule.activated_at.getTime() };
          result.duplicate++;
        });
        if (!ticket) continue;
        // Commit the unique receipt before sending. Never replay a possible delivery.
        await withWorkspace(pool, w, async (c) => {
          const a = await account(c);
          const rule = (
            await c.query(
              "SELECT * FROM newbert.comment_rules WHERE enabled AND connection_id=$1 FOR SHARE",
              [a?.id],
            )
          ).rows[0];
          let state: "sent" | "failed" | "uncertain" = "failed";
          if (rule && a && rule.activated_at.getTime() === ticket.generation) {
            try {
              state = await graph(
                a.remote_account_id,
                "messages",
                await token(c, w, a),
                {
                  recipient: { comment_id: String(v.id) },
                  message: { text: rule.message + "\n" + rule.link },
                },
                (code) => {
                  result.error = code;
                },
              );
            } catch {
              state = "uncertain";
            }
          }
          result[state]++;
          await c.query(
            "UPDATE newbert.comment_receipts SET status=$1 WHERE event_hash=$2",
            [state, key],
          );
        });
      }
    }

    return result;
  }

  async function checkRecent(
    w: string,
    manual?: { mediaId: string; account: string },
  ) {
    const source = await withWorkspace(pool, w, async (c) => {
      const rule = (
        await c.query(
          "SELECT connection_id,keyword,activated_at FROM newbert.comment_rules WHERE enabled",
        )
      ).rows[0];
      if (!rule) return;
      const scoped = target(rule.keyword);
      const mediaId = scoped || manual?.mediaId;
      if (!mediaId || (manual && mediaId !== manual.mediaId)) return;
      const a = await account(c);
      if (
        !a ||
        a.id !== rule.connection_id ||
        (manual && manual.account !== a.display_name) ||
        !(await owns(c, a.id, mediaId))
      )
        return;
      return {
        id: a.remote_account_id,
        mediaId,
        generation: rule.activated_at.getTime(),
        access: await token(c, w, a),
      };
    });
    if (!source) return;
    const url =
      cfg.graphOrigin +
      "/" +
      cfg.version +
      "/" +
      source.mediaId +
      "/comments?fields=id,text,timestamp,from&limit=25";
    let rows: any[];
    try {
      const response = await request(url, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(6500),
        headers: { Authorization: "Bearer " + source.access },
      });
      const data = (await response.json().catch(() => null)) as any;
      if (!response.ok || !Array.isArray(data?.data))
        return { ...summary(), error: metaError(response.status, data) };
      rows = data.data.slice(0, 25);
    } catch {
      return { ...summary(), error: "Instagram unavailable" };
    }
    const entries = rows.map((v) => ({
      id: source.id,
      time: Date.parse(v?.timestamp),
      changes: [
        { field: "comments", value: { ...v, media: { id: source.mediaId } } },
      ],
    }));
    const outcome = await processEntries(entries, {
      workspace_id: w,
      generation: source.generation,
    });
    return { ...outcome, checked: rows.length };
  }

  // Only Reel-specific opt-ins are checked in the background. Webhooks remain
  // the primary transport. A unique receipt also protects across API replicas.
  if (worker) {
    let running = false;
    const backoff = new Map<string, number>();
    const timer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        const workspaces = await worker.query(
          "SELECT workspace_id FROM newbert.comment_rules WHERE enabled",
        );
        for (const { workspace_id: w } of workspaces.rows) {
          if ((backoff.get(w) || 0) > Date.now()) continue;
          backoff.delete(w);
          try {
            const result = await checkRecent(w);
            if (result?.error) backoff.set(w, Date.now() + 15 * 60_000);
          } catch {
            app.log.warn("Instagram comment check unavailable");
          }
        }
      } catch {
        app.log.warn("Could not list active comment rules");
      } finally {
        running = false;
      }
    }, 120_000);
    timer.unref();
    app.addHook("onClose", async () => {
      clearInterval(timer);
    });
  }
}
