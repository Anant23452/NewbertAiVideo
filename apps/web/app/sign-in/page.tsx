import Auth from "../../components/auth";
import { hasSessionCookie } from "../../lib/session-cookie";
export default async function Page() {
  return <Auth mode="sign-in" sessionHint={await hasSessionCookie()} />;
}
