// npm run build:api, then node tests/social/workflow.mjs with local PostgreSQL running.
// Only fixture credentials are used. Never contact the real publishing or AI services.
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHmac } from "node:crypto";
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
  REPLY_SCOPES,
} from "../../dist/apps/api/src/modules/instagram/config.js";
import { LocalMediaStore } from "../../dist/packages/database/src/media.js";
import {
  linkedInClient,
  linkedInConfig,
} from "../../dist/apps/api/src/modules/linkedin/provider.js";
import { advanceLinkedIn } from "../../dist/apps/api/src/modules/linkedin/delivery.js";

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
  INSTAGRAM_REPLIES_ENABLED: "true",
  INSTAGRAM_WEBHOOK_VERIFY_TOKEN: randomBytes(32).toString("hex"),
  INSTAGRAM_REDIRECT_URI: origin + "/api/v1/instagram/callback",
  LINKEDIN_CLIENT_ID: "mockclient",
  LINKEDIN_CLIENT_SECRET: randomBytes(30).toString("hex"),
  LINKEDIN_REDIRECT_URI: origin + "/api/v1/linkedin/callback",
  LINKEDIN_TOKEN_KEY: randomBytes(32).toString("hex"),
  LINKEDIN_API_VERSION: "202607",
  LINKEDIN_PUBLISH_ENABLED: "true",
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
  const li = linkedInConfig(origin),
    testAccess = randomBytes(25).toString("hex");
  let uploads = 0,
    posts = 0,
    timedOut = false;
  const simulated = linkedInClient(li, async (url, opts) => {
    const path = new URL(url);
    if (path.pathname === "/oauth/v2/accessToken") {
      assert.equal(opts.body.get("redirect_uri"), li.redirect);
      return Response.json({
        access_token: testAccess,
        expires_in: 3600,
        scope: "openid profile w_member_social",
      });
    }
    if (path.pathname.startsWith("/dms-uploads/")) {
      assert.equal(opts.method, "PUT");
      assert(!opts.headers.Authorization);
      assert.equal(opts.body.length, 90000);
      uploads++;
      return new Response(null, { status: 201, headers: { etag: '"part1"' } });
    }
    assert.equal(opts.headers.Authorization, "Bearer " + testAccess);
    if (path.pathname === "/v2/userinfo")
      return Response.json({ sub: "exampleMember", name: "Test account" });
    assert.equal(opts.headers["LinkedIn-Version"], "202607");
    if (path.search === "?action=initializeUpload")
      return Response.json({
        value: {
          video: "urn:li:video:test",
          uploadToken: "",
          uploadInstructions: [
            {
              firstByte: 0,
              lastByte: 89999,
              uploadUrl: "https://www.linkedin.com/dms-uploads/test",
            },
          ],
        },
      });
    if (path.search === "?action=finalizeUpload") {
      assert.deepEqual(
        JSON.parse(opts.body).finalizeUploadRequest.uploadedPartIds,
        ["part1"],
      );
      return new Response(null, { status: 200 });
    }
    if (path.pathname.startsWith("/rest/videos/"))
      return Response.json({ id: "urn:li:video:test", status: "AVAILABLE" });
    assert.equal(path.pathname, "/rest/posts");
    assert.equal(JSON.parse(opts.body).author, "urn:li:person:exampleMember");
    posts++;
    if (timedOut) throw Error("timeout");
    return new Response(null, {
      status: 201,
      headers: { "x-restli-id": "urn:li:share:123" },
    });
  });
  const replies = [];
  const recentComments = [];
  let denyRead = false;
  app = buildApi({
    replyRequest: async (url, init) => {
      assert.equal(init.headers.Authorization, "Bearer test-only");
      if (url.includes("/456/comments?")) {
        assert.equal(init.method, "GET");
        if (denyRead)
          return Response.json(
            { error: { code: 10, message: "private detail" } },
            { status: 403 },
          );
        return Response.json({ data: recentComments });
      }
      if (url.includes("subscribed_apps"))
        return Response.json({ success: true });
      assert.match(url, /17840001\/messages$/);
      replies.push(JSON.parse(init.body));
      return Response.json({ message_id: "111" });
    },
    identity: { config, pool: auth, service },
    database: runtime,
    media: new LocalMediaStore(".local/social-fixtures"),
    linkedinProvider: simulated,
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
      [connectionId, a.ws, ref, [...IG_SCOPES, ...REPLY_SCOPES]],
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
  const video = execFileSync(env.FFMPEG_PATH||"ffmpeg",["-loglevel","error","-f","lavfi","-i","color=s=360x640:d=3","-f","lavfi","-i","sine=duration=3","-c:v","libx264","-c:a","aac","-movflags","frag_keyframe+empty_moov","-f","mp4","pipe:1"]);
  const ep = "/api/v1/instagram/comment-rule",
    hook = "/api/v1/instagram/comments";
  const rule = {
    keyword: "GUIDE",
    message: "Your notes",
    link: "https://example.com/notes",
    confirmAccount: "fixture",
    action: "activate",
  };
  ok((await call(ep)).statusCode === 401, "anonymous users cannot read rules");
  ok(
    (await call(ep, "POST", { ...rule, link: "javascript:void(0)" }, a))
      .statusCode === 422,
    "reject unsafe link",
  );
  ok(
    (await call(ep, "POST", rule, b)).statusCode === 409,
    "cannot activate another user's account",
  );
  const activated = await call(ep, "POST", rule, a);
  ok(activated.json().enabled === true, "owner activates with account consent");
  ok(
    !(await call(ep, "GET", undefined, b)).json().rule,
    "isolated reply settings",
  );
  function event(text, id = "12345", signed = true, media = "1234") {
    const body = JSON.stringify({
      object: "instagram",
      entry: [
        {
          id: "17840001",
          time: Math.floor(Date.now() / 1000),
          changes: [
            {
              field: "comments",
              value: { id, from: { id: "27788" }, media: { id: media }, text },
            },
          ],
        },
      ],
    });
    const sig = createHmac("sha256", signed ? cfg.appSecret : "wrong")
      .update(body)
      .digest("hex");
    return call(hook, "POST", body, null, {
      "content-type": "application/json",
      "x-hub-signature-256": "sha256=" + sig,
    });
  }
  ok(
    (await event("GUIDE", "12345", false)).statusCode === 403,
    "forged webhook rejected",
  );
  await event("send my guide");
  ok(!replies.length, "only exact keyword qualifies");
  const events = await Promise.all([event(" Guide "), event("GUIDE")]);
  assert.equal(events[0].statusCode, 200, events[0].body);
  ok(
    replies.length === 1 &&
      replies[0].recipient.comment_id === "12345" &&
      replies[0].message.text === "Your notes\nhttps://example.com/notes",
    "parallel deliveries send one private link",
  );
  await call(ep, "POST", { action: "pause" }, a);
  await event("GUIDE", "12399");
  ok(replies.length === 1, "pause prevents sending");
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
  const muted=await readFile("apps/web/public/studio/Chasing-Light.mp4");
  assert.equal((await submit({...reel,video:muted.toString("base64")})).statusCode,400);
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
  const scheduled=(await submit({...reel,video:Buffer.concat([video,Buffer.from([11])]).toString("base64"),publishNow:false,scheduledAt:new Date(Date.now()+3600000).toISOString()})).json();
  assert.equal(scheduled.state,"scheduled");
  let attempted=false;
  await go(scheduled.id,async()=>{attempted=true});
  assert.equal(attempted,false);
  assert.equal((await call(base+"/reels/"+scheduled.id,"DELETE",undefined,a)).statusCode,200);
  const anyRule = { ...rule, mode: "any", mediaId: "456", keyword: "" };
  const scan = (user = a) =>
    call(ep, "POST", { ...anyRule, action: "check" }, user);
  ok(
    (await call(ep, "POST", { ...anyRule, mediaId: "999" }, a)).statusCode ===
      422,
    "reject unowned Reel",
  );
  ok(
    (await call(ep, "POST", { ...rule, keyword: "*:456" }, a)).statusCode ===
      422,
    "cannot smuggle a wildcard",
  );
  ok(
    (await call(ep, "POST", anyRule, a)).json().enabled,
    "enable any comment on a published Reel",
  );
  const saved = (await call(ep, "GET", undefined, a)).json();
  ok(
    saved.rule.mode === "any" &&
      saved.rule.mediaId === "456" &&
      saved.reels[0].id === "456",
    "restore scoped rule",
  );
  ok(
    (await scan(b)).statusCode === 409,
    "another workspace cannot check this Reel",
  );
  await event("hello", "33333");
  await event("  ", "33332", true, "456");
  ok(replies.length === 1, "wrong Reel and blank comments ignored");
  await event("👍", "33334", true, "456");
  ok(replies.length === 2, "emoji triggers a private reply");
  const comment = {
    text: "hello",
    timestamp: new Date().toISOString(),
    from: { id: "88888" },
  };
  recentComments.push(
    { ...comment, id: "33334" },
    { ...comment, id: "33335" },
    {
      ...comment,
      id: "33336",
      timestamp: new Date(Date.now() - 3600000).toISOString(),
    },
    { ...comment, id: "33337", from: { id: "17840001" } },
    { ...comment, id: "33338", parent_id: "11111" },
  );
  const caught = (await scan()).json();
  await event("hello", "33335", true, "456");
  ok(
    caught.sent === 1 &&
      caught.duplicate === 1 &&
      replies.length === 3 &&
      replies[2].recipient.comment_id === "33335",
    "recover missed comment once and skip old, nested and own comments",
  );
  denyRead = true;
  ok(
    (await scan()).json().error === "Meta #10",
    "report permission failures without exposing private data",
  );
  denyRead = false;
  await call(ep, "POST", { action: "pause" }, a);
  ok((await scan()).statusCode === 409, "paused rules cannot scan");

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
  const link = "/api/v1/linkedin",
    status = async (person = a) =>
      (await call(link + "/connection", "GET", undefined, person)).json();
  const options = (await call("/api/v1/connections/status")).json();
  ok(
    options.instagram.configured &&
      options.linkedin.configured &&
      !JSON.stringify(options).includes(li.secret),
    "public configuration exposes flags only",
  );
  const init = { acknowledgedAccountAccess: true };
  const startLI = () => call(link + "/authorization", "POST", init, a);
  ok(
    (
      await call(link + "/authorization", "POST", init, a, {
        "x-csrf-token": "wrong",
      })
    ).statusCode === 403,
    "LinkedIn rejects missing session proof",
  );
  ok(
    (await call(link + "/authorization", "POST", {}, a)).statusCode === 400,
    "LinkedIn requires user acknowledgement",
  );
  const oauth = new URL((await startLI()).json().authorizationUrl);
  ok(
    oauth.origin === "https://www.linkedin.com" &&
      oauth.searchParams.get("redirect_uri") === li.redirect &&
      oauth.searchParams.get("scope") === "openid profile w_member_social",
    "LinkedIn requests the expected callback and permissions",
  );
  const callback =
    link +
    "/callback?state=" +
    oauth.searchParams.get("state") +
    "&code=sample";
  ok(
    (await call(callback, "GET", undefined, b)).headers.location.endsWith(
      "invalid_state",
    ),
    "the wrong workspace cannot use a callback",
  );
  ok(
    (await call(callback, "GET", undefined, a)).headers.location.endsWith(
      "linkedin=connected",
    ),
    "simulated LinkedIn authorization succeeds",
  );
  ok(
    (await call(callback, "GET", undefined, a)).headers.location.endsWith(
      "invalid_state",
    ),
    "callback state is single use",
  );
  const lstate = await status(),
    acct = lstate.connection;
  ok(
    acct.status === "active" &&
      !JSON.stringify(lstate).includes(testAccess) &&
      !(await status(b)).connection,
    "member profiles are private and token-free",
  );
  const stored = await withWorkspace(runtime, a.ws, (c) =>
    c.query("SELECT envelope FROM newbert.linkedin_accounts"),
  );
  ok(
    !JSON.stringify(stored.rows).includes(testAccess),
    "LinkedIn grant encrypted at rest",
  );
  const queueLI = async (num, change = {}) => {
    const buffer = Buffer.alloc(90000, num);
    buffer.write("ftypavc1mdat", 4);
    return call(
      link + "/reels",
      "POST",
      {
        publishNow: true,
        caption: "Workshop",
        connectionId: acct.id,
        revision: acct.revision,
        video: buffer.toString("base64"),
        ...change,
      },
      a,
    );
  };
  const step = (id) => advanceLinkedIn(runtime, a.ws, id, li, simulated);
  ok(
    (await queueLI(5, { publishNow: false })).statusCode === 400,
    "LinkedIn requires approval for each post",
  );
  ok(
    (await queueLI(5, { revision: 999 })).statusCode === 409,
    "stale LinkedIn profiles cannot publish",
  );
  const delivery = (await queueLI(1)).json();
  assert(delivery.id);
  ok(
    (await queueLI(1)).json().id === delivery.id,
    "duplicate LinkedIn video is deduplicated",
  );
  ok(
    (
      await worker.query(
        "SELECT id FROM newbert.linkedin_deliveries WHERE id=$1",
        [delivery.id],
      )
    ).rowCount === 1,
    "dispatcher discovers pending records",
  );
  await assert.rejects(
    worker.query("SELECT envelope FROM newbert.linkedin_accounts"),
  );
  await Promise.all([step(delivery.id), step(delivery.id)]);
  await Promise.all([step(delivery.id), step(delivery.id)]);
  ok(
    uploads === 1 &&
      posts === 1 &&
      (await status()).deliveries[0].state === "published",
    "parallel dispatch publishes exactly once",
  );
  timedOut = true;
  const missingAck = (await queueLI(2)).json();
  await step(missingAck.id);
  await step(missingAck.id);
  await step(missingAck.id);
  ok(
    posts === 2 && (await status()).deliveries[0].state === "check_account",
    "an unknown LinkedIn outcome never auto-reposts",
  );
  const pendingLI = (await queueLI(3)).json();
  const remove = await call(link + "/connection", "DELETE", null, a, {
    "if-match": '"linkedin:' + acct.id + ":" + acct.revision + '"',
  });
  await step(pendingLI.id);
  ok(
    remove.statusCode === 200 &&
      !(await status()).connection &&
      (await status()).deliveries[0].state === "cancelled" &&
      uploads === 2,
    "disconnect erases grant and cancels pending work",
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
