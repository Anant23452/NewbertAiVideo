// Existing hosted pilot only. Default to a read-only history check. No data export.
import { readdir } from "node:fs/promises";
import { hostedClient } from "./database.mjs";
import { migrate, migrationDirectory } from "../db/migrations.mjs";

const target = "1793664000018_comment-replies";
const apply = process.argv.slice(2).join(" ") === "--apply";
let db;
let step = "checking the pinned Supabase project, credentials and TLS";
try {
  db = await hostedClient();
  await db.connect();
  step = "checking the existing pilot through 0015 to 0018";
  const list = (await readdir(migrationDirectory))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => name.slice(0, -4));
  const history = (
    await db.query("SELECT name FROM public.pgmigrations ORDER BY id")
  ).rows.map((row) => row.name);
  const current = history.length === list.length;
  if (
    list.at(-1) !== target ||
    list.length !== 19 ||
    list.at(-2) !== "1793664000017_linkedin" || list.at(-3) !== "1793664000016_social-campaigns" ||
    history.length < 16 ||
    history.length > list.length ||
    history.some((name, i) => list[i] !== name)
  )
    throw Error();
  if (!current && !apply) {
    console.log(
      "Read-only check passed. Pending migrations: " +
        list.slice(history.length).join(", ") +
        ". Verify the hosted backup before --apply.",
    );
  } else {
    if (!current) {
      step = "applying the pending social migrations in a locked transaction";
      await migrate(db);
    }
    step = "verifying the seven tables, forced row security and role grants";
    const { rows } = await db.query(`
      SELECT count(*)::int AS n FROM pg_class
      WHERE relnamespace = 'newbert'::regnamespace
        AND relname IN ('lead_forms','lead_responses','social_reels','linkedin_accounts','linkedin_deliveries','comment_rules','comment_receipts')
        AND relkind='r' AND relrowsecurity AND relforcerowsecurity
        AND has_table_privilege('newbert_runtime',oid,'SELECT')
        AND has_table_privilege('newbert_runtime',oid,'INSERT')`);
    const worker = (
      await db.query(`
      SELECT has_column_privilege('newbert_worker','newbert.social_reels','id','SELECT')
         AND NOT has_column_privilege('newbert_worker','newbert.social_reels','video','SELECT')
         AND has_column_privilege('newbert_worker','newbert.linkedin_deliveries','id','SELECT')
         AND NOT has_column_privilege('newbert_worker','newbert.linkedin_deliveries','video','SELECT')
         AND has_column_privilege('newbert_worker','newbert.comment_rules','remote_id','SELECT') AND NOT has_column_privilege('newbert_worker','newbert.comment_rules','message','SELECT')
         AND NOT has_column_privilege('newbert_worker','newbert.linkedin_accounts','envelope','SELECT') AS restricted`)
    ).rows[0];
    if (rows[0].n !== 7 || !worker.restricted) throw Error();
    console.log(
      "Social tables and basic role checks passed. Run the application smoke tests.",
    );
  }
} catch {
  console.error(
    "Hosted release stopped while " +
      step +
      ". Check the target and migration history before retrying. Credentials omitted.",
  );
  process.exitCode = 1;
} finally {
  await db?.end().catch(() => {});
}
