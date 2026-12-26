export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const unavailable =
  "Newbert’s server is temporarily unavailable. Please try again shortly.";

function isJson(response: Response) {
  return /[/+]json\b/i.test(response.headers.get("content-type") || "");
}

function retryDelay(response: Response) {
  const value = response.headers.get("retry-after");
  if (!value) return 0;
  const ms = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  return Number.isFinite(ms) ? Math.max(ms, 0) : 0;
}

function temporaryGateway(response: Response) {
  // The hosting edge can return a challenge or plain text before the API wakes.
  // App rate limits are JSON and must never be retried automatically.
  return (
    response.headers.get("cf-mitigated") === "challenge" ||
    (response.status === 429 && !isJson(response)) ||
    (response.ok && !isJson(response) && response.status !== 204)
  );
}

const reads = new Map<string, Promise<unknown>>();

// Only share outstanding reads. A completed session must not be cached across logins.
async function readSession<T>(path: string): Promise<T> {
  const deadline = Date.now() + 100000;
  for (let attempt = 0; attempt < 6; attempt++) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    let response: Response | undefined;
    try {
      response = await fetch(path, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(Math.min(left, 35000)),
      });
    } catch {
      // A cold start can close the connection before sending any headers.
    }
    if (
      response &&
      !temporaryGateway(response) &&
      !([502, 503, 504].includes(response.status) && !isJson(response))
    ) {
      return decode<T>(response);
    }
    const delay = Math.max(
      Math.min(4000 * 2 ** attempt, 20000),
      response ? retryDelay(response) : 0,
    );
    if (response) await response.body?.cancel().catch(() => {});
    if (attempt === 5 || Date.now() + delay >= deadline) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw new ApiError(503, unavailable);
}

export async function waitForAuthService() {
  try {
    await api("/api/v1/me");
  } catch (e) {
    if (e instanceof ApiError && [401, 403].includes(e.status)) return;
    if (e instanceof ApiError && e.status === 503)
      throw new Error(unavailable + " Your form was not submitted.");
    throw e;
  }
}
export async function api<T = Record<string, unknown>>(
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
  method?: string,
): Promise<T> {
  if (
    body === undefined &&
    (!method || method === "GET") &&
    !Object.keys(headers).length &&
    (path === "/api/v1/me" || path === "/api/auth/get-session")
  ) {
    const existing = reads.get(path);
    if (existing) return existing as Promise<T>;
    const request = readSession<T>(path).finally(() => reads.delete(path));
    reads.set(path, request);
    return request;
  }
  const response = await fetch(path, {
    method: method || (body === undefined ? "GET" : "POST"),
    credentials: "same-origin",
    cache: "no-store",
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (
    temporaryGateway(response) &&
    (!response.ok || path.startsWith("/api/auth/"))
  )
    throw new ApiError(503, unavailable);
  return decode<T>(response);
}

async function decode<T>(response: Response): Promise<T> {
  const seconds = Math.ceil(retryDelay(response) / 1000);
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new ApiError(
      response.status,
      response.status === 503 &&
      ["PLATFORM_CAPACITY", "ADMISSION_PAUSED", "PROCESSING_PAUSED"].includes(
        data.code,
      )
        ? data.detail
        : response.status >= 500
          ? "The service is temporarily unavailable. Please try again."
          : response.status === 429
            ? data.detail ||
              (seconds
                ? `Too many attempts. Try again in ${seconds} seconds.`
                : "Too many requests. Please try again later.")
            : data.detail ||
              data.message ||
              "This action could not be completed.",
    );
  return data as T;
}
export function safeNext(value: string | null) {
  if (
    !value ||
    value.length > 512 ||
    !/^\/app(?:\/|$)/.test(value) ||
    /[\\?#%\u0000-\u0020\u007f]/.test(value) ||
    value.split("/").some((part) => part === "." || part === "..")
  )
    return "/app";
  return value;
}
