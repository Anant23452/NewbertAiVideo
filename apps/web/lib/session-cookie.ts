import { cookies } from "next/headers";

// A display hint only. The API verifies the session on every protected request.
export async function hasSessionCookie() {
  const jar = await cookies();
  return jar.has("__Secure-newbert_session") || jar.has("newbert_session");
}
