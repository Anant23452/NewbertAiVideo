// Local launcher. Only create local credentials and run the loopback migrations.
// Production continues to use start:pilot and the separate Next build.
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { parseEnv } from "node:util";
import { connect } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { resolve } from "node:path";

const children = new Set(),
  localFile = "apps/api/.env";
const review = process.argv.includes("--review");
const built = process.argv.includes("--built");
const node = process.execPath,
  host = "127.0.0.1";
const check = (port) =>
  new Promise((done) => {
    const socket = connect(port, host);
    socket.on("connect", () => {
      socket.destroy();
      done(true);
    });
    socket.on("error", () => done(false));
  });
const env = {
  ...process.env,
  MEDIA_STORAGE_PROVIDER: process.env.MEDIA_STORAGE_PROVIDER || "local",
};
function run(args) {
  const result = spawnSync(node, args, {
    env,
    stdio: "inherit",
    windowsHide: true,
  });
  if (result.error || result.signal || result.status !== 0)
    throw Error("Setup stopped at " + args[0] + ". Check the message above.");
}
let stopping = false;
function halt(status = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children)
    if (child.exitCode === null) child.kill("SIGTERM");
  process.exitCode = status;
}
function start(args, bin = node) {
  const child = spawn(bin, args, { env, stdio: "inherit", windowsHide: true });
  children.add(child);
  child.once("error", () => halt(1));
  child.once("exit", (code) => {
    children.delete(child);
    if (!stopping) halt(code || 1);
  });
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => halt());
try {
  const config = existsSync(localFile)
    ? parseEnv(readFileSync(localFile, "utf8"))
    : {};
  for (const key of [
    "AUTH_DATABASE_URL",
    "WORKER_DATABASE_URL",
    "RUNTIME_DATABASE_URL",
  ]) {
    const url = process.env[key] ?? config[key];
    if (url && new URL(url).hostname !== host)
      throw Error("Use loopback database settings for this launcher.");
  }
  const dbPort = Number(
    process.env.LOCAL_PG_PORT ||
      (config.RUNTIME_DATABASE_URL &&
        new URL(config.RUNTIME_DATABASE_URL).port) ||
      54329,
  );
  const [ui, api, db] = await Promise.all([
    check(3001),
    check(3100),
    check(dbPort),
  ]);
  if (ui && api) {
    const res = await fetch("http://127.0.0.1:3100/health/ready", {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok || (await res.json()).service !== "newbert-api")
      throw Error(
        "A server already occupies the studio ports. Check readiness.",
      );
    console.log("Studio already running at http://127.0.0.1:3001/");
  } else {
    if (ui || api)
      throw Error(
        "Only one studio port is available. Stop the earlier studio or start the missing service separately.",
      );
    if (!db) {
      if (review) {
        if (
          process.platform !== "win32" ||
          !existsSync(".local/review-pg/PG_VERSION")
        )
          throw Error("This machine has no Windows review cluster.");
        start(
          ["-D", resolve(".local/review-pg"), "-h", host, "-p", String(dbPort)],
          resolve(
            "node_modules/@embedded-postgres/windows-x64/native/bin/postgres.exe",
          ),
        );
      } else start(["scripts/db/local.mjs"]);
      for (let i = 0; i < 90 && !stopping; i++) {
        await delay(1000);
        if ((await check(dbPort)) && existsSync(localFile)) break;
      }
      if (stopping || !(await check(dbPort)))
        throw Error("Local PostgreSQL did not become available.");
    }
    // PostgreSQL listens during crash recovery, before accepting SQL.
    const { default: pg } = await import("pg");
    const target = process.env.RUNTIME_DATABASE_URL || config.RUNTIME_DATABASE_URL;
    if (target) {
      for (let attempt = 0; ; attempt++) {
        const probe = new pg.Client({connectionString:target,connectionTimeoutMillis:2500});
        try { await probe.connect(); await probe.query("SELECT 1"); break; }
        catch (error) {
          if (stopping || attempt >= 100 || !["57P03","ECONNREFUSED"].includes(error.code))
            throw Error("Local database not ready. Check the PostgreSQL service and credentials.");
          await delay(1000);
        } finally { await probe.end().catch(()=>{}); }
      }
    }
    run(["scripts/db/cli.mjs", "up"]);
    if (!config.AUTH_DATABASE_URL || !config.BETTER_AUTH_SECRET)
      run(["scripts/db/setup-auth.mjs"]);
    if (!config.WORKER_DATABASE_URL) run(["scripts/db/setup-worker.mjs"]);
    run(["node_modules/typescript/bin/tsc", "-p", "tsconfig.backend.json"]);
    start(["--env-file=" + localFile, "dist/apps/api/src/main.js"]);
    start(["--env-file=" + localFile, "dist/apps/worker/src/main.js"]);
    const next = "node_modules/next/dist/bin/next";
    start([
      next,
      built ? "start" : "dev",
      "apps/web",
      "--hostname",
      host,
      "--port",
      "3001",
    ]);
    console.log(
      "Opening the studio services at http://127.0.0.1:3001/ — use Ctrl+C to stop.",
    );
  }
} catch (e) {
  console.error(e.message);
  halt(1);
}
