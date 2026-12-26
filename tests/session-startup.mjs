// Run after npm run build:api with node --import tsx --test tests/session-startup.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import Fastify from "fastify";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { identityOptions } from "../dist/apps/api/src/modules/identity/service.js";
import { registerIdentityRoutes } from "../dist/apps/api/src/modules/identity/routes.js";
import { api, waitForAuthService } from "../apps/web/lib/api.ts";

test("a temporary hosting challenge shares one readiness check and never replays a form", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1)
      return new Response("<html>Just a moment...</html>", {
        status: 429,
        headers: { "cf-mitigated": "challenge", "content-type": "text/html" },
      });
    return Response.json({ code: "AUTHENTICATION_REQUIRED" }, { status: 401 });
  });
  await Promise.all([waitForAuthService(), waitForAuthService()]);
  assert.equal(calls, 2);
});
test("honor a real login limit and never retry an interrupted POST", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    return calls === 1
      ? Response.json({}, { status: 429, headers: { "Retry-After": "42" } })
      : new Response("Too Many Requests", { status: 429 });
  });
  await assert.rejects(
    api("/api/auth/sign-in/email", {}),
    (e) => e.status === 429 && /42 seconds/.test(e.message),
  );
  await assert.rejects(
    api("/api/auth/sign-up/email", {}),
    (e) => e.status === 503 && !/attempts/.test(e.message),
  );
  assert.equal(calls, 2);
});
test("signup opens the workspace and login needs no verification mail", async (t) => {
  const app = Fastify();
  t.after(() => app.close());
  const origin = "http://127.0.0.1:3001";
  const config = {
    origin,
    baseUrl: origin,
    production: false,
    secret: randomBytes(32).toString("hex"),
  };
  const messages = [];
  const options = identityOptions({}, config, async (m) => {
    messages.push(m);
  });
  const service = betterAuth({
    ...options,
    database: memoryAdapter({
      user: [],
      account: [],
      session: [],
      verification: [],
      rateLimit: [],
    }),
  });
  const workspaceId = "ac1dcf99-63d3-43fc-a706-96c55b8dfdaf";
  const pool = {
    query: async () => ({ rows: [{ user_id: "creator", workspace_id: workspaceId, status: "active" }] }),
    connect: async () => ({
      query: async () => ({ rows: [{ id: workspaceId, revision: 1 }] }),
      release() {},
    }),
  };
  registerIdentityRoutes(app, pool, { config, service, pool });
  const email = "studio-check@example.test",
    password = randomBytes(18).toString("hex");
  const post = (path) =>
    app.inject({
      method: "POST",
      url: "/api/auth/" + path,
      headers: { origin },
      payload: { email, password },
    });
  const created = await post("sign-up/email");
  assert.equal(created.statusCode, 200);
  assert.equal(messages.length, 0);
  assert.equal(created.json().user.emailVerified, false);
  assert.equal(created.json().token, undefined);
  const session = created.cookies.find(c => c.name === "newbert_session");
  assert.ok(session?.httpOnly);
  const cookie = session.name + "=" + session.value;
  const me = await app.inject({ url: "/api/v1/me", headers: { cookie } });
  assert.equal(me.statusCode, 200, me.body);
  assert.equal(me.json().workspace.id, workspaceId);
  const logout = await app.inject({
    method: "POST", url: "/api/auth/sign-out", payload: {},
    headers: { origin, cookie, "x-csrf-token": me.json().csrfToken },
  });
  assert.equal(logout.statusCode, 200);
  const duplicate = await post("sign-up/email");
  assert.equal(duplicate.statusCode, 422);
  assert.equal(duplicate.cookies.length, 0);
  const login = await post("sign-in/email");
  assert.equal(login.statusCode, 200);
  assert.ok(
    login.cookies.some((c) => c.name === "newbert_session" && c.httpOnly),
  );
  assert.equal(messages.length, 0);
  assert.equal((await post("send-verification-email")).statusCode, 404);
  assert.equal((await app.inject({ url: "/api/auth/verify-email?token=old" })).statusCode, 404);
  const reset = await app.inject({
    method: "POST", url: "/api/auth/request-password-reset", headers: { origin },
    payload: { email, redirectTo: origin + "/reset-password" },
  });
  assert.equal(reset.statusCode, 200);
  assert.deepEqual(messages.map(m => m.kind), ["password_reset"]);
});
