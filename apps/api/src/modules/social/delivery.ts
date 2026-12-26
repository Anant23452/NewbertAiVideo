import { createHmac, timingSafeEqual } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { withWorkspace } from "../../../../../packages/database/src/client.js";
import {
  instagramConfig,
  openToken,
  tokenContext,
} from "../instagram/config.js";

type Kind = "join" | "media";
export function sealLink(
  secret: string,
  kind: Kind,
  workspace: string,
  id: string,
) {
  const value = workspace + "." + id;
  return (
    value +
    "." +
    createHmac("sha256", secret)
      .update("newbert:" + kind + ":v1:" + value)
      .digest("base64url")
  );
}
export function resolveLink(secret: string, kind: Kind, link: string) {
  const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  if (
    !new RegExp("^" + uuid + "\\." + uuid + "\\.[a-zA-Z0-9_-]{43}$").test(link)
  )
    return;
  const [workspace, id] = link.split(".") as [string, string, string];
  if (
    timingSafeEqual(
      Buffer.from(link),
      Buffer.from(sealLink(secret, kind, workspace, id)),
    )
  )
    return { workspace, id };
}
export function socialConfig(origin: string, env = process.env) {
  const ig = instagramConfig(origin, env);
  const media = env.INSTAGRAM_MEDIA_ORIGIN?.replace(/\/$/, "");
  let mediaOK = false;
  try {
    const u = new URL(media || "");
    mediaOK =
      u.origin === media &&
      u.protocol === "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {}
  return {
    ...ig,
    media,
    enabled: Boolean(
      ig.configured &&
        env.INSTAGRAM_PUBLISH_ENABLED === "true" &&
        env.WORKER_DATABASE_URL &&
        mediaOK &&
        origin.startsWith("https://"),
    ),
  };
}
type SocialConfig = ReturnType<typeof socialConfig>;
export async function active(c: PoolClient, cid: string, revision: string, cfg: SocialConfig) {
  return (
    await c.query(
      "SELECT id,remote_account_id,secret_ref,revision FROM newbert.instagram_connections WHERE id=$1 AND revision=$2 AND status='active' AND (expires_at>now() OR (expires_at IS NULL AND 'instagram_basic'=ANY(granted_scopes))) AND granted_scopes @> $3::text[] FOR SHARE",
      [cid, revision, cfg.publishScopes],
    )
  ).rows[0];
}
type Step = "create" | "status" | "publish";
export async function graph(
  cfg: SocialConfig,
  token: string,
  step: Step,
  id: string,
  params: Record<string, string>,
  fetcher: typeof fetch = fetch,
) {
  if (!/^\d{1,40}$/.test(id)) throw Error("Invalid Instagram identifier");
  const path =
    step === "create"
      ? "/media"
      : step === "publish"
        ? "/media_publish"
        : "?fields=status_code";
  const result = await fetcher(
    cfg.graphOrigin + "/" + cfg.version + "/" + id + path,
    {
      method: step === "status" ? "GET" : "POST",
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      ...(step === "status" ? {} : { body: new URLSearchParams(params) }),
    },
  );
  if (!result.ok) {
    await result.body?.cancel();
    throw Error("Instagram request failed");
  }
  const body = (await result.json()) as Record<string, unknown>;
  const val = step === "status" ? body.status_code : body.id;
  if (
    typeof val !== "string" ||
    !(
      step === "status"
        ? /^(?:FINISHED|IN_PROGRESS|ERROR|EXPIRED|PUBLISHED)$/
        : /^\d{1,40}$/
    ).test(val)
  )
    throw Error("Invalid Instagram response");
  return val;
}
// A transaction records each irreversible step before network I/O. A stale publishing
// state must be checked by the author, never blindly replayed after a timeout.
export async function advance(
  pool: Pool,
  workspace: string,
  id: string,
  cfg: SocialConfig,
  secret: string,
  send = graph,
) {
  const act = async (expected: string, next: string, remote?: string) => {
    return withWorkspace(
      pool,
      workspace,
      async (c) =>
        (
          await c.query(
            "UPDATE newbert.social_reels SET state=$3,video=CASE WHEN $3 IN ('processing','starting') THEN video ELSE NULL END,container_id=CASE WHEN $3='processing' THEN $4 ELSE container_id END,media_id=CASE WHEN $3='published' THEN $4 ELSE media_id END WHERE id=$1 AND state=$2 RETURNING state",
            [id, expected, next, remote ?? null],
          )
        ).rowCount === 1,
    );
  };
  async function get(ready = false) {
    return withWorkspace(pool, workspace, async (c) => {
      const row = (
        await c.query(
          "SELECT state,caption,container_id,connection_id,connection_revision,expires_at<=now() AS expired,expires_at>now()+interval '20 minutes' AS early,expires_at<now()+interval '18 minutes' AS stale,expires_at<now()+interval '14 minutes' AS overdue FROM newbert.social_reels WHERE id=$1 FOR UPDATE",
          [id],
        )
      ).rows[0];
      // Dispatch only inside the delivery window, including calls outside the timer.
      if (!row || row.early) return;
      if (row.state === "publishing") {
        if (row.stale)
          await c.query(
            "UPDATE newbert.social_reels SET state='check_account',video=NULL WHERE id=$1",
            [id],
          );
        return;
      }
      if (!["starting", "processing"].includes(row.state)) return;
      if (row.overdue) {
        await c.query(
          "UPDATE newbert.social_reels SET state='failed',video=NULL WHERE id=$1",
          [id],
        );
        return;
      }
      if (ready && row.state !== "processing") return;
      const user =
        cfg.enabled &&
        !row.expired &&
        (await active(c, row.connection_id, row.connection_revision, cfg));
      const saved =
        user &&
        (
          await c.query(
            "SELECT envelope FROM newbert.instagram_secrets WHERE id=$1 AND connection_id=$2",
            [user.secret_ref, user.id],
          )
        ).rows[0];
      if (!saved) {
        await c.query(
          "UPDATE newbert.social_reels SET state='cancelled',video=NULL WHERE id=$1",
          [id],
        );
        return;
      }
      const token = openToken(
        saved.envelope,
        cfg.key,
        tokenContext(workspace, user.id, user.secret_ref),
      );
      if (ready)
        await c.query(
          "UPDATE newbert.social_reels SET state='publishing', video=NULL WHERE id=$1",
          [id],
        );
      return {
        state: row.state,
        token,
        account: user.remote_account_id,
        container: row.container_id,
        caption: row.caption,
      };
    });
  }
  const row = await get();
  if (!row) return;
  if (row.state === "starting") {
    const url =
      cfg.media +
      "/api/v1/social/media/" +
      sealLink(secret, "media", workspace, id) +
      ".mp4";
    const container = await send(cfg, row.token, "create", row.account, {
      media_type: "REELS",
      video_url: url,
      caption: row.caption,
      share_to_feed: "true",
    }).catch(() => null);
    await act(
      "starting",
      container ? "processing" : "failed",
      container ?? undefined,
    );
    return;
  }
  const status = await send(cfg, row.token, "status", row.container, {});
  if (status === "IN_PROGRESS") return;
  if (status !== "FINISHED") {
    await act(
      "processing",
      status === "PUBLISHED" ? "check_account" : "failed",
    );
    return;
  }
  const approved = await get(true);
  if (!approved) return;
  const mediaId = await send(cfg, approved.token, "publish", approved.account, {
    creation_id: approved.container,
  }).catch(() => null);
  await act(
    "publishing",
    mediaId ? "published" : "check_account",
    mediaId ?? undefined,
  );
}
export function startDeliveryLoop(
  reader: Pool,
  api: Pool,
  cfg: SocialConfig,
  secret: string,
) {
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const jobs = await reader.query(
        "SELECT id,workspace_id FROM newbert.social_reels WHERE expires_at<=now()+interval '20 minutes' ORDER BY expires_at LIMIT 10",
      );
      for (const r of jobs.rows)
        await advance(api, r.workspace_id, r.id, cfg, secret).catch(() =>
          console.error("A pending reel could not advance. Details omitted."),
        );
    } catch {
      console.error(
        "Reel dispatch unavailable. Check the social migration and worker role.",
      );
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(() => void tick(), 60000);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
