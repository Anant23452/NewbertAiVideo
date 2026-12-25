import { readFileSync } from "node:fs";
import { hash } from "../projects/core.js";

export const scopes = ["openid", "profile", "w_member_social"];
export function linkedInConfig(origin: string, env = process.env) {
  const endpoint = new URL(origin);
  const local =
    env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  const id = env.LINKEDIN_CLIENT_ID || "",
    secret = env.LINKEDIN_CLIENT_SECRET || "";
  let key = env.LINKEDIN_TOKEN_KEY || "";
  if (!key && local)
    try {
      key = readFileSync(".local/linkedin-token.key", "utf8").trim();
    } catch {}
  const redirect = origin + "/api/v1/linkedin/callback",
    version = env.LINKEDIN_API_VERSION || "";
  const missing = [
    !/^[a-zA-Z0-9_-]{4,128}$/.test(id) && "client_id",
    !secret && "client_secret",
    !/^[a-f0-9]{64}$/i.test(key) && "token_encryption_key",
    ((!local && endpoint.protocol !== "https:") ||
      (env.LINKEDIN_REDIRECT_URI && env.LINKEDIN_REDIRECT_URI !== redirect)) &&
      "redirect_uri",
  ].filter(Boolean) as string[];
  const configured = missing.length === 0;
  const enabled = Boolean(
    configured &&
      !local &&
      env.LINKEDIN_PUBLISH_ENABLED === "true" &&
      env.WORKER_DATABASE_URL &&
      /^20\d\d(0[1-9]|1[0-2])$/.test(version),
  );
  return {
    id,
    secret,
    key,
    version,
    redirect,
    configured,
    enabled,
    missing,
    fingerprint: hash({ id, redirect, secret, keyId: hash(key) }),
  };
}
export type Config = ReturnType<typeof linkedInConfig>;
export const context = (workspace: string, id: string, member: string) =>
  "newbert:linkedin:v1:" + workspace + ":" + id + ":" + member;

async function send(request: typeof fetch, url: string, settings: RequestInit) {
  const res = await request(url, {
    ...settings,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw Error("LinkedIn request declined");
  }
  return res;
}
export function linkedInClient(cfg: Config, request: typeof fetch = fetch) {
  const rest = (token: string, resource: string, payload?: object) =>
    send(request, "https://api.linkedin.com/rest/" + resource, {
      method: payload ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "LinkedIn-Version": cfg.version,
        "X-Restli-Protocol-Version": "2.0.0",
        "Content-Type": "application/json",
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
  return {
    async exchange(code: string) {
      const token = (await (
        await send(request, "https://www.linkedin.com/oauth/v2/accessToken", {
          method: "POST",
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: cfg.redirect,
            client_id: cfg.id,
            client_secret: cfg.secret,
          }),
        })
      ).json()) as {
        access_token?: string;
        expires_in?: number;
        scope?: string;
      };
      const lifetime = Number(token.expires_in);
      if (
        typeof token.access_token !== "string" ||
        !token.access_token ||
        !Number.isSafeInteger(lifetime) ||
        lifetime <= 0 ||
        lifetime > 31536000
      )
        throw Error("Invalid LinkedIn grant");
      if (
        token.scope !== undefined &&
        !scopes.every((s) => token.scope!.split(/[ ,]+/).includes(s))
      )
        throw Error("Missing grant");
      const user = (await (
        await send(request, "https://api.linkedin.com/v2/userinfo", {
          headers: { Authorization: "Bearer " + token.access_token },
        })
      ).json()) as { sub?: string; name?: string };
      if (!user.sub || !/^[A-Za-z0-9_-]{1,180}$/.test(user.sub))
        throw Error("Invalid member");
      return {
        member: user.sub,
        name:
          typeof user.name === "string" && user.name.trim()
            ? user.name.trim().slice(0, 100)
            : "LinkedIn member",
        access: token.access_token,
        until: new Date(Date.now() + lifetime * 1000),
      };
    },
    async upload(token: string, member: string, bytes: Buffer) {
      const v = (
        (await (
          await rest(token, "videos?action=initializeUpload", {
            initializeUploadRequest: {
              owner: "urn:li:person:" + member,
              fileSizeBytes: bytes.length,
              uploadCaptions: false,
              uploadThumbnail: false,
            },
          })
        ).json()) as {
          value: {
            video: string;
            uploadInstructions: Array<{
              firstByte: number;
              lastByte: number;
              uploadUrl: string;
            }>;
            uploadToken: string;
          };
        }
      ).value;
      if (
        !/^urn:li:video:[\w-]+$/.test(v.video) ||
        !Array.isArray(v.uploadInstructions) ||
        v.uploadInstructions.length > 8
      )
        throw Error("Invalid upload");
      let start = 0;
      const parts: string[] = [];
      for (const part of v.uploadInstructions) {
        const u = new URL(part.uploadUrl);
        if (
          u.origin !== "https://www.linkedin.com" ||
          u.username ||
          u.password ||
          !u.pathname.startsWith("/dms-uploads/") ||
          part.firstByte !== start ||
          !Number.isSafeInteger(part.lastByte) ||
          part.lastByte < start ||
          start >= bytes.length
        )
          throw Error("Unexpected upload target");
        const end = Math.min(part.lastByte + 1, bytes.length);
        const res = await send(request, u.href, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: new Uint8Array(bytes.subarray(start, end)),
        });
        const tag = res.headers.get("etag")?.replace(/^"|"$/g, "");
        await res.body?.cancel();
        if (!tag) throw Error("Missing upload receipt");
        parts.push(tag);
        start = end;
      }
      if (start !== bytes.length) throw Error("Incomplete upload");
      const done = await rest(token, "videos?action=finalizeUpload", {
        finalizeUploadRequest: {
          video: v.video,
          uploadToken: v.uploadToken ?? "",
          uploadedPartIds: parts,
        },
      });
      await done.body?.cancel();
      return v.video;
    },
    async status(token: string, video: string) {
      const r = (await (
        await rest(token, "videos/" + encodeURIComponent(video))
      ).json()) as { status: string; id: string };
      if (r.id !== video) throw Error("Video mismatch");
      return r.status;
    },
    async publish(
      token: string,
      member: string,
      caption: string,
      video: string,
    ) {
      const response = await rest(token, "posts", {
        author: "urn:li:person:" + member,
        commentary: caption.replace(/[\\|{}@\[\]()<>#*_~]/g, (c) => "\\" + c),
        visibility: "PUBLIC",
        distribution: {
          feedDistribution: "MAIN_FEED",
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        content: { media: { id: video } },
        lifecycleState: "PUBLISHED",
        isReshareDisabledByAuthor: false,
      });
      const id = response.headers.get("x-restli-id");
      await response.body?.cancel();
      if (
        response.status !== 201 ||
        !id ||
        !/^urn:li:(share|ugcPost):\d+$/.test(id)
      )
        throw Error("Unconfirmed post");
      return id;
    },
  };
}
export type LinkedInClient = ReturnType<typeof linkedInClient>;
