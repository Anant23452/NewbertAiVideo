import { IG_SCOPES, REPLY_SCOPES, type InstagramConfig } from "./config.js";
export class InstagramError extends Error {
  constructor(public code: string) {
    super(code);
  }
}
const token = (v: unknown) =>
  typeof v === "string" &&
  v.length > 5 &&
  v.length <= 8192 &&
  !/[\s\u0000-\u001f]/.test(v);
const remoteId = (v: unknown) =>
  typeof v === "string" && /^\d{3,40}$/.test(v)
    ? v
    : typeof v === "number" && Number.isSafeInteger(v) && v > 0
      ? String(v)
      : null;
async function request(
  fetcher: typeof fetch,
  url: string,
  init: RequestInit = {},
) {
  try {
    const r = await fetcher(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) {
      await r.body?.cancel();
      throw new InstagramError(
        [400, 401, 403].includes(r.status)
          ? "INSTAGRAM_REAUTH_REQUIRED"
          : r.status === 429
            ? "INSTAGRAM_RATE_LIMIT"
            : "INSTAGRAM_UNAVAILABLE",
      );
    }
    const reader = r.body?.getReader();
    if (!reader) throw new InstagramError("INSTAGRAM_RESPONSE_INVALID");
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 100000) {
        await reader.cancel();
        throw new InstagramError("INSTAGRAM_RESPONSE_INVALID");
      }
      chunks.push(value);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString());
    if (!data || typeof data !== "object" || data.error)
      throw new InstagramError("INSTAGRAM_RESPONSE_INVALID");
    return data;
  } catch (e) {
    if (e instanceof InstagramError) throw e;
    throw new InstagramError("INSTAGRAM_UNAVAILABLE");
  }
}
function expiry(data: any) {
  if (
    !token(data.access_token) ||
    !Number.isInteger(data.expires_in) ||
    data.expires_in < 1 ||
    data.expires_in > 90 * 86400
  )
    throw new InstagramError("INSTAGRAM_RESPONSE_INVALID");
  return {
    token: data.access_token as string,
    expiresAt: new Date(Date.now() + data.expires_in * 1000),
  };
}
// A system user grant belongs to the selected business asset, not the Facebook profile.
async function exchangeUnified(config: InstagramConfig, code: string, fetcher: typeof fetch) {
  const base = config.graphOrigin + "/" + config.version;
  const grant = await request(fetcher, base + "/oauth/access_token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: config.appId, client_secret: config.appSecret,
      redirect_uri: config.redirect, code,
    }),
  });
  if (!token(grant.access_token)) throw new InstagramError("INSTAGRAM_RESPONSE_INVALID");
  const check = new URL(base + "/debug_token");
  check.searchParams.set("input_token", grant.access_token);
  const {data} = await request(fetcher, check.href, {
    headers: {Authorization: "Bearer " + config.appId + "|" + config.appSecret},
  });
  if (data?.is_valid !== true || String(data.app_id) !== config.appId ||
      !Number.isSafeInteger(data.expires_at) || data.expires_at < 0)
    throw new InstagramError("INSTAGRAM_REAUTH_REQUIRED");
  if (!Array.isArray(data.scopes) || !config.required.every(s => data.scopes.includes(s)))
    throw new InstagramError("INSTAGRAM_PERMISSIONS_REQUIRED");
  const limits = [data.expires_at, data.data_access_expires_at].filter(x => Number.isSafeInteger(x) && x > 0);
  const expiresAt = limits.length ? new Date(Math.min(...limits)*1000) : null;
  if (expiresAt && !(expiresAt.getTime() > Date.now())) throw new InstagramError("INSTAGRAM_REAUTH_REQUIRED");
  const list = await request(fetcher, base + "/me/assigned_instagram_accounts?fields=id,username&limit=2", {
    headers: {Authorization: "Bearer " + grant.access_token},
  });
  if (!Array.isArray(list.data) || list.data.length !== 1 || list.paging?.next)
    throw new InstagramError("INSTAGRAM_SELECT_ONE");
  const account = list.data[0], id = remoteId(account?.id);
  if (!id || typeof account.username !== "string" || !/^[A-Za-z0-9._]{1,160}$/.test(account.username))
    throw new InstagramError("INSTAGRAM_PROFESSIONAL_REQUIRED");
  return {token: grant.access_token as string, remoteAccountId:id,
    displayName:account.username as string, scopes:config.required, expiresAt};
}
export async function exchangeCode(
  config: InstagramConfig,
  code: string,
  fetcher: typeof fetch = fetch,
) {
  if (config.unified) return exchangeUnified(config,code,fetcher);
  const short = await request(
    fetcher,
    "https://api.instagram.com/oauth/access_token",
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: config.appId,
        client_secret: config.appSecret,
        grant_type: "authorization_code",
        redirect_uri: config.redirect,
        code,
      }),
    },
  );
  const record =
    Array.isArray(short.data) && short.data.length === 1 && !short.access_token
      ? short.data[0]
      : short;
  const account = remoteId(record.user_id);
  if (!account || !token(record.access_token))
    throw new InstagramError("INSTAGRAM_RESPONSE_INVALID");
  const granted = Array.isArray(record.permissions)
    ? record.permissions
    : typeof record.permissions === "string"
      ? record.permissions.split(/[ ,]+/)
      : [];
  if (!IG_SCOPES.every((s) => granted.includes(s)))
    throw new InstagramError("INSTAGRAM_PERMISSIONS_REQUIRED");
  const longURL = new URL("https://graph.instagram.com/access_token");
  longURL.search = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: config.appSecret,
    access_token: record.access_token,
  }).toString();
  const result = expiry(await request(fetcher, longURL.href));
  const profile = await request(
    fetcher,
    "https://graph.instagram.com/" +
      config.version +
      "/" +
      account +
      "?fields=user_id,username,account_type",
    { headers: { Authorization: "Bearer " + result.token } },
  );
  const id = remoteId(profile.user_id);
  if (
    !id ||
    typeof profile.username !== "string" ||
    !profile.username.length ||
    profile.username.length > 160 ||
    !["BUSINESS", "MEDIA_CREATOR", "CREATOR"].includes(profile.account_type)
  )
    throw new InstagramError("INSTAGRAM_PROFESSIONAL_REQUIRED");
  return {
    ...result,
    remoteAccountId: id,
    displayName: profile.username,
    scopes: [...IG_SCOPES,...REPLY_SCOPES.filter(s=>granted.includes(s))],
  };
}
export async function refreshToken(
  config: InstagramConfig,
  token: string,
  fetcher: typeof fetch = fetch,
) {
  const url = new URL("https://graph.instagram.com/refresh_access_token");
  url.search = new URLSearchParams({
    grant_type: "ig_refresh_token",
    access_token: token,
  }).toString();
  return expiry(await request(fetcher, url.href));
}
export type InstagramProvider = {
  exchangeCode: typeof exchangeCode;
  refreshToken: typeof refreshToken;
};
