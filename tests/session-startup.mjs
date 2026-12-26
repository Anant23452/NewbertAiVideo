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
test("signup, verification and login using the application auth routes and an isolated mailbox", async (t) => {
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
  registerIdentityRoutes(app, {}, { config, service, pool: {} });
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
  assert.equal(messages.length, 1);
  const verification = new URL(messages[0].url);
  const verified = await app.inject({
    method: "GET",
    url: verification.pathname + verification.search,
  });
  assert.ok([200, 302].includes(verified.statusCode));
  const login = await post("sign-in/email");
  assert.equal(login.statusCode, 200);
  assert.ok(
    login.cookies.some((c) => c.name === "newbert_session" && c.httpOnly),
  );
});
