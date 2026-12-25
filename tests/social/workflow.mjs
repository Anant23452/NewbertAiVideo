// npm run build:api, then node tests/social/workflow.mjs with local PostgreSQL running.
// Only fixture credentials are used. Never contact the real publishing or AI services.
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import pg from "pg";
import { connectionUrl, localConfig } from "../../scripts/db/local-cluster.mjs";
import { migrate } from "../../scripts/db/migrations.mjs";
import {
  createRuntimePool,
  withWorkspace,
} from "../../dist/packages/database/src/client.js";
import { buildApi } from "../../dist/apps/api/src/app.js";
import {
  createIdentityPool,
  createIdentityService,
} from "../../dist/apps/api/src/modules/identity/service.js";
import {
  advance,
  socialConfig,
  sealLink,
  resolveLink,
  graph,
} from "../../dist/apps/api/src/modules/social/delivery.js";
import {
  sealToken,
  tokenContext,
  IG_SCOPES,
} from "../../dist/apps/api/src/modules/instagram/config.js";
import { LocalMediaStore } from "../../dist/packages/database/src/media.js";

const env = parseEnv(await readFile("apps/api/.env", "utf8"));
const local = await localConfig(),
  name = "social_check_" + randomBytes(8).toString("hex");
const origin = "https://studio.example.test",
  secret = randomBytes(32).toString("hex");
const admin = new pg.Client({
  connectionString: connectionUrl(local, "postgres"),
});
const owner = new pg.Client({ connectionString: connectionUrl(local, name) });
function fixtureUrl(key) {
  const url = new URL(env[key]);
  if (url.hostname !== "127.0.0.1" || Number(url.port) !== local.port)
    throw Error("Expected the local cluster only.");
  url.pathname = "/" + name;
  return url.href;
}
const runtime = createRuntimePool(fixtureUrl("RUNTIME_DATABASE_URL")),
  worker = createRuntimePool(fixtureUrl("WORKER_DATABASE_URL"));
const auth = createIdentityPool(fixtureUrl("AUTH_DATABASE_URL"));
Object.assign(process.env, {
  WORKER_DATABASE_URL: fixtureUrl("WORKER_DATABASE_URL"),
  INSTAGRAM_TOKEN_KEY: randomBytes(32).toString("hex"),
  INSTAGRAM_API_VERSION: "v25.0",
  INSTAGRAM_APP_ID: "123456789",
  INSTAGRAM_APP_SECRET: "fixture",
  INSTAGRAM_MEDIA_ORIGIN: origin,
  INSTAGRAM_PUBLISH_ENABLED: "true",
  INSTAGRAM_REDIRECT_URI: origin + "/api/v1/instagram/callback",
});
const cfg = socialConfig(origin),
  mail = [];
const config = {
  origin,
  baseUrl: origin,
  secret,
  databaseUrl: "unused",
  production: false,
  mailMode: "local",
};
let app,
  created = false;
let count = 0;
function ok(v, msg) {
  assert(v, msg);
  console.log("PASS", ++count, msg);
}
await admin.connect();
try {
  await admin.query("CREATE DATABASE " + pg.escapeIdentifier(name));
  created = true;
  await owner.connect();
  await migrate(owner);
  const service = createIdentityService(
    auth,
    config,
    async (m) => {
      mail.push(m);
    },
    1000,
  );
  app = buildApi({
    identity: { config, pool: auth, service },
    database: runtime,
    media: new LocalMediaStore(".local/social-fixtures"),
  });
  await app.ready();
  const call = (url, method = "GET", body, user, extra = {}) =>
    app.inject({
      url,
      method,
      headers: {
        origin,
        ...(user ? { cookie: user.cookie, "x-csrf-token": user.csrf } : {}),
        ...extra,
      },
      ...(body ? { payload: body } : {}),
    });
  async function user() {
    const email = randomUUID() + "@example.test",
      password = randomBytes(25).toString("hex");
    const r = await call("/api/auth/sign-up/email", "POST", {
      email,
      password,
    });
    assert.equal(r.statusCode, 200);
    const link = new URL(mail.findLast((m) => m.to === email).url);
    await call(link.pathname + link.search);
    const sign = await call("/api/auth/sign-in/email", "POST", {
      email,
      password,
    });
    const cookie = sign.cookies.map((x) => x.name + "=" + x.value).join("; ");
    const me = (
      await call("/api/v1/me", "GET", undefined, { cookie, csrf: "" })
    ).json();
    return { cookie, csrf: me.csrfToken, ws: me.workspace.id };
  }
  const a = await user(),
    b = await user(),
    base = "/api/v1/social";
  ok(a.ws !== b.ws, "two verified users get separate workspaces");
  const get = async (u = a) => (await call(base, "GET", undefined, u)).json();
  ok(
    (await call(base)).statusCode === 401,
    "private campaigns require a session",
  );
  const post = {
    id: randomUUID(),
    owner: "Newbert test",
    title: "Workshop notes",
    public: true,
  };
  ok(
    (
      await call(base + "/forms", "POST", post, a, {
        "x-csrf-token": "invalid",
      })
    ).statusCode === 403,
    "owner writes check CSRF",
  );
  const form = (await call(base + "/forms", "POST", post, a)).json();
  assert.ok(form.link, "form creation returned a link");
  const join = base + new URL(form.link).pathname;
  ok(
    (await call(join)).json().title === post.title,
    "public offer is readable",
  );
  ok(
    (await call(join.slice(0, -3) + "xxx")).statusCode === 404,
    "incorrect signature is rejected",
  );
  ok(
    !resolveLink(secret, "media", form.link.split("/").at(-1)),
    "lead and media capabilities are separate",
  );
  const lead = { email: "reader@example.test", consent: true };
  ok(
    (await call(join, "POST", { ...lead, consent: false })).statusCode === 400,
    "opt-in consent required",
  );
  ok(
    (await call(join, "POST", lead, null, { origin: "https://wrong.test" }))
      .statusCode === 400,
    "unexpected origin is rejected",
  );
  const requests = await Promise.all([
    call(join, "POST", lead),
    call(join, "POST", lead),
  ]);
  const listing = await get(),
    other = await get(b);
  ok(
    requests.every((r) => r.statusCode === 200) && listing.leads.length === 1,
    "duplicate opt-ins collapse",
  );
  ok(
    !other.forms.length && !other.leads.length,
    "another workspace sees no contacts",
  );
  ok(
    (await call(base + "/forms/" + form.id, "DELETE", null, b)).statusCode ===
      404,
    "cannot close someone else's form",
  );
  await call(base + "/forms/" + form.id, "DELETE", null, a);
  ok(
    (await call(join, "POST", lead)).statusCode === 404,
    "closed links stop collecting",
  );
  await call(base + "/leads/" + listing.leads[0].id, "DELETE", null, a);
  ok(!(await get()).leads.length, "owner can remove a contact");
  const connectionId = randomUUID(),
    ref = randomUUID();
  await withWorkspace(runtime, a.ws, async (c) => {
    await c.query(
      "INSERT INTO newbert.instagram_connections(id,workspace_id,remote_account_id,display_name,status,secret_ref,granted_scopes,expires_at) VALUES($1,$2,'17840001','fixture','active',$3,$4,now()+interval '1 day')",
      [connectionId, a.ws, ref, IG_SCOPES],
    );
    await c.query(
      "INSERT INTO newbert.instagram_secrets(id,workspace_id,connection_id,envelope) VALUES($1,$2,$3,$4)",
      [
        ref,
        a.ws,
        connectionId,
        sealToken("test-only", cfg.key, tokenContext(a.ws, connectionId, ref)),
      ],
    );
  });
  const video = await readFile("apps/web/public/studio/Chasing-Light.mp4");
  const reel = {
    connectionId,
    revision: "1",
    video: video.toString("base64"),
    caption: "Test",
    publishNow: true,
  };
  const submit = async (d) => call(base + "/reels", "POST", d, a);
  ok(
    (await submit({ ...reel, publishNow: false })).statusCode === 400,
    "publishing requires explicit approval",
  );
  const queued = await submit(reel);
  assert.equal(queued.statusCode, 200);
  const job = queued.json();
  ok(
    job.state === "starting" && (await submit(reel)).json().id === job.id,
    "one delivery per approved file",
  );
  ok(
    (
      await worker.query(
        "SELECT id,workspace_id FROM newbert.social_reels ORDER BY created_at LIMIT 10",
      )
    ).rows[0].id === job.id,
    "worker can discover a pending delivery",
  );
  const url =
    base + "/media/" + sealLink(secret, "media", a.ws, job.id) + ".mp4";
  const partial = await call(url, "GET", undefined, null, {
    range: "bytes=0-23",
  });
  ok(
    partial.statusCode === 206 &&
      partial.rawPayload.equals(video.subarray(0, 24)),
    "signed media supports range fetches",
  );
  let published = 0;
  const send = async (_cfg, token, step, id, params) => {
    assert.equal(token, "test-only");
    if (step === "create") {
      assert.equal(new URL(params.video_url).origin, origin);
      const key = new URL(params.video_url).pathname
        .split("/")
        .at(-1)
        .slice(0, -4);
      assert.equal(resolveLink(secret, "media", key)?.workspace, a.ws);
      return "123";
    }
    if (step === "status") return "FINISHED";
    published++;
    return "456";
  };
  const go = (id, provider = send) =>
    advance(runtime, a.ws, id, cfg, secret, provider);
  await go(job.id);
  await Promise.all([go(job.id), go(job.id)]);
  ok(
    published === 1 && (await get()).deliveries[0].state === "published",
    "concurrent status checks publish exactly once",
  );
  ok(
    (await call(url)).statusCode === 404,
    "published media capability is retired",
  );
  const again = async (n) =>
    (
      await submit({
        ...reel,
        video: Buffer.concat([video, Buffer.from([n])]).toString("base64"),
      })
    ).json();
  const uncertain = await again(1);
  await go(uncertain.id);
  await go(uncertain.id, async (...args) => {
    if (args[2] === "publish") throw Error("timeout");
    return send(...args);
  });
  await go(uncertain.id);
  ok(
    (await get()).deliveries[0].state === "check_account" && published === 1,
    "uncertain publish never auto-retries",
  );
  const cancelled = await again(2);
  await call(base + "/reels/" + cancelled.id, "DELETE", null, a);
  await go(cancelled.id);
  ok(
    (await get()).deliveries[0].state === "cancelled",
    "queued reel can be cancelled",
  );
  const disconnected = await again(3);
  await withWorkspace(runtime, a.ws, (c) =>
    c.query(
      "UPDATE newbert.instagram_connections SET status='disconnected',revision=revision+1 WHERE id=$1",
      [connectionId],
    ),
  );
  await go(disconnected.id);
  ok(
    (await get()).deliveries[0].state === "cancelled",
    "revoked connections cancel pending work",
  );
  const request = await graph(
    cfg,
    "test-only",
    "publish",
    "17840001",
    { creation_id: "123" },
    async (url, init) => {
      assert.equal(
        url,
        "https://graph.instagram.com/v25.0/17840001/media_publish",
      );
      assert.equal(init.headers.Authorization, "Bearer test-only");
      assert.equal(init.body.get("creation_id"), "123");
      return Response.json({ id: "12345" });
    },
  );
  ok(
    request === "12345",
    "Meta request uses the approved container and bearer token",
  );
  console.log("Social checks passed. No external requests.");
} finally {
  await app?.close();
  await Promise.all([runtime.end(), worker.end(), auth.end(), owner.end()]);
  if (
    created &&
    /^social_check_[a-f0-9]{16}$/.test(name) &&
    !process.argv.includes("--keep-fixture")
  )
    await admin.query("DROP DATABASE " + pg.escapeIdentifier(name));
  await admin.end();
}
