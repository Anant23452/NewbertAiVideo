import { Landing } from "../components/landing";
import { hasSessionCookie } from "../lib/session-cookie";

export default async function Home() {
  return <Landing sessionHint={await hasSessionCookie()} />;
}
