// Existing hosted pilot only. Default to a read-only history check. No data export.
import { readdir } from "node:fs/promises";
import { hostedClient } from "./database.mjs";
import { migrate, migrationDirectory } from "../db/migrations.mjs";

const target = "1793664000016_social-campaigns";
const apply = process.argv.slice(2).join(" ") === "--apply";
let db;
let step = "checking the pinned Supabase project, credentials and TLS";
try {
  db = await hostedClient();
  await db.connect();
  step = "checking history (expected the existing pilot through 0015 or 0016)";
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
    list.length !== 17 ||
    (!current && history.length !== list.length - 1) ||
    history.some((name, i) => list[i] !== name)
  )
    throw Error();
  if (!current && !apply) {
    console.log(
      "Read-only check passed. One pending migration: " +
        target +
        ". Verify the hosted backup before --apply.",
    );
  } else {
    if (!current) {
      step = "applying the single pending migration in a locked transaction";
      await migrate(db);
    }
    step = "verifying the three tables, forced row security and role grants";
    const { rows } = await db.query(`
      SELECT count(*)::int AS n FROM pg_class
      WHERE relnamespace = 'newbert'::regnamespace
        AND relname IN ('lead_forms','lead_responses','social_reels')
        AND relkind='r' AND relrowsecurity AND relforcerowsecurity
        AND has_table_privilege('newbert_runtime',oid,'SELECT')
        AND has_table_privilege('newbert_runtime',oid,'INSERT')`);
    const worker = (
      await db.query(`
      SELECT has_column_privilege('newbert_worker','newbert.social_reels','id','SELECT')
         AND NOT has_column_privilege('newbert_worker','newbert.social_reels','video','SELECT') AS restricted`)
    ).rows[0];
    if (rows[0].n !== 3 || !worker.restricted) throw Error();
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
