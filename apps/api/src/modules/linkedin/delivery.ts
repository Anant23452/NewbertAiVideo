import type { Pool } from "pg";
import { withWorkspace } from "../../../../../packages/database/src/client.js";
import { openToken } from "../instagram/config.js";
import {
  context,
  linkedInClient,
  type Config,
  type LinkedInClient,
} from "./provider.js";

export async function advanceLinkedIn(
  pool: Pool,
  w: string,
  id: string,
  cfg: Config,
  client: LinkedInClient = linkedInClient(cfg),
) {
  const finish = (
    from: string,
    state: string,
    video: string | null = null,
    post: string | null = null,
  ) =>
    withWorkspace(pool, w, async (c) =>
      c.query(
        "UPDATE newbert.linkedin_deliveries SET state=$2,video=NULL,video_urn=COALESCE($3,video_urn),post_urn=$4,changed_at=now() WHERE id=$1 AND state=$5",
        [id, state, video, post, from],
      ),
    );
  const claim = (publish = false) =>
    withWorkspace(pool, w, async (c) => {
      // Use the same lock order as connection changes. Never hold a DB lock over a network call.
      await c.query(
        "SELECT id FROM newbert.workspaces WHERE id=$1 FOR UPDATE",
        [w],
      );
      const row = (
        await c.query(
          `SELECT *,changed_at<now()-interval '3 minutes' AS stale,
     created_at<now()-interval '12 minutes' AS overdue FROM newbert.linkedin_deliveries WHERE id=$1 FOR UPDATE`,
          [id],
        )
      ).rows[0];
      if (
        !row ||
        !["starting", "uploading", "processing", "publishing"].includes(
          row.state,
        )
      )
        return;
      const end = async (state: string) => {
        await c.query(
          "UPDATE newbert.linkedin_deliveries SET state=$2,video=NULL,changed_at=now() WHERE id=$1",
          [id, state],
        );
      };
      if (row.state === "publishing" || row.state === "uploading") {
        if (row.stale)
          await end(row.state === "publishing" ? "check_account" : "failed");
        return;
      }
      if (row.overdue) {
        await end("failed");
        return;
      }
      if (publish && row.state !== "processing") return;
      const account = (
        await c.query(
          "SELECT id,member_id,envelope FROM newbert.linkedin_accounts WHERE id=$1 AND revision=$2 AND expires_at>now() AND grant_config=$3 AND envelope IS NOT NULL FOR SHARE",
          [row.account_id, row.revision, cfg.fingerprint],
        )
      ).rows[0];
      if (!cfg.enabled || !account) {
        await end("cancelled");
        return;
      }
      let access: string;
      try {
        access = openToken(
          account.envelope,
          cfg.key,
          context(w, account.id, account.member_id),
        );
      } catch {
        await end("cancelled");
        return;
      }
      if (row.state === "starting") await end("uploading");
      else if (publish) await end("publishing");
      else
        await c.query(
          "UPDATE newbert.linkedin_deliveries SET changed_at=now() WHERE id=$1",
          [id],
        );
      return { row, access, member: account.member_id as string };
    });
  const job = await claim();
  if (!job) return;
  if (job.row.state === "starting") {
    const video = await client
      .upload(job.access, job.member, job.row.video)
      .catch(() => null);
    await finish("uploading", video ? "processing" : "failed", video);
    return;
  }
  const status = await client.status(job.access, job.row.video_urn);
  if (["WAITING_UPLOAD", "PROCESSING"].includes(status)) return;
  if (status !== "AVAILABLE") {
    await finish("processing", "failed");
    return;
  }
  const approved = await claim(true);
  if (!approved) return;
  const post = await client
    .publish(
      approved.access,
      approved.member,
      approved.row.caption,
      approved.row.video_urn,
    )
    .catch(() => null);
  await finish("publishing", post ? "published" : "check_account", null, post);
}
export function startLinkedIn(reader: Pool, api: Pool, cfg: Config) {
  let stopped = false,
    running = false;
  const tick = async () => {
    if (running || stopped) return;
    running = true;
    try {
      const pending = await reader.query(
        "SELECT id,workspace_id FROM newbert.linkedin_deliveries ORDER BY changed_at LIMIT 8",
      );
      for (const row of pending.rows) {
        if (stopped) break;
        await advanceLinkedIn(api, row.workspace_id, row.id, cfg).catch(() =>
          console.error("LinkedIn delivery pending. Details withheld."),
        );
      }
    } catch {
      console.error(
        "LinkedIn dispatch unavailable. Check database migration and role.",
      );
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), 30000);
  timer.unref();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
