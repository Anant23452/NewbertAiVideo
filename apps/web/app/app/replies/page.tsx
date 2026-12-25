"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { api } from "../../../lib/api";
import { mutate, errorText } from "../../../lib/projects";
import { useWorkspace } from "../../../components/workspace";
import { ChannelLogo } from "../../../components/connections";
type Rule = {
  keyword: string;
  message: string;
  link: string;
  enabled: boolean;
};
type State = {
  ready: boolean;
  account: string | null;
  rule: Rule | null;
  counts: { status: string; n: number }[];
};
export default function Page() {
  const { me } = useWorkspace();
  const [state, set] = useState<State>(),
    [busy, wait] = useState(false),
    [status, report] = useState(""),
    [error, fail] = useState("");
  const [word, keyword] = useState("GUIDE"),
    [msg, message] = useState("Here’s the guide you asked for."),
    [url, link] = useState(""),
    [sample, test] = useState("GUIDE"),
    [consent, accept] = useState(false);
  async function refresh() {
    const next = await api<State>("/api/v1/instagram/comment-rule");
    set(next);
    accept(false);
    if (next.rule) {
      keyword(next.rule.keyword);
      message(next.rule.message);
      link(next.rule.link);
      test(next.rule.keyword);
    }
  }
  useEffect(() => {
    void refresh().catch((e) => fail(errorText(e)));
  }, []);
  async function save(action: string) {
    wait(true);
    fail("");
    report("");
    try {
      await mutate(
        "/api/v1/instagram/comment-rule",
        {
          action,
          keyword: word,
          message: msg,
          link: url,
          confirmAccount: state?.account,
        },
        me.csrfToken,
      );
      await refresh();
      report(
        action === "activate"
          ? "Replies are on."
          : action === "pause"
            ? "Replies paused."
            : "Draft saved. No messages will be sent.",
      );
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  const active = !!state?.rule?.enabled,
    match =
      !!word.trim() &&
      sample.trim().normalize("NFKC").toLowerCase() ===
        word.trim().normalize("NFKC").toLowerCase();
  const valid =
    /^[\p{L}\p{M}\p{N}_-]{2,32}$/u.test(word.trim()) &&
    !!msg.trim() &&
    /^https:\/\/[^\s/]+\.[^\s]+$/.test(url.trim());
  return (
    <div className="quick">
      <div className="page-heading">
        <span className="eyebrow">NEWBIRD SOCIAL AUTOMATION · INSTAGRAM</span>
        <h1>Comment to get a link</h1>
        <p>
          Offer a resource on your post. When someone comments your exact
          keyword, send one private reply.
        </p>
      </div>
      <div className="q-split">
        <section className="panel">
          <h2>1. Choose a keyword</h2>
          <label>
            Comment keyword
            <input
              disabled={busy || active}
              value={word}
              maxLength={32}
              onChange={(e) => {
                keyword(e.target.value);
                test(e.target.value);
                accept(false);
              }}
            />
          </label>
          <p className="fine">
            Try GUIDE, PRICE or NOTES. Capitalization doesn’t matter. This rule
            covers new top-level comments on all posts and reels on the
            connected account.
          </p>
          <h2>2. Write your reply</h2>
          <label>
            Message
            <textarea
              rows={3}
              disabled={busy || active}
              maxLength={400}
              value={msg}
              onChange={(e) => {
                message(e.target.value);
                accept(false);
              }}
            />
          </label>
          <label>
            Link to send
            <input
              type="url"
              disabled={busy || active}
              maxLength={500}
              placeholder="https://your-site.com/guide"
              value={url}
              onChange={(e) => {
                link(e.target.value);
                accept(false);
              }}
            />
          </label>
          <p className="fine">
            Use a secure public link. You can create a{" "}
            <Link href="/app/automation#lead-forms">lead form</Link> to collect email
            addresses with consent.
          </p>
          {!active && (
            <button
              disabled={!state || busy || !valid}
              onClick={() => void save("save")}
            >
              Save draft
            </button>
          )}
          {status && <p role="status">{status}</p>}
          {error && <p role="alert">{error}</p>}
        </section>
        <div>
          <section className="panel">
            <ChannelLogo network="instagram" />
            <h2>3. Test the reply</h2>
            <label>
              Sample comment
              <input
                maxLength={200}
                value={sample}
                onChange={(e) => test(e.target.value)}
              />
            </label>
            <p className="q-chat">
              {match
                ? msg + "\n" + (url || "Your link will appear here")
                : "No reply. Only the exact keyword triggers a message."}
            </p>
            <small>Preview only. Nothing is sent.</small>
            <h3>{active ? "Live on @" + state?.account : "Replies are off"}</h3>
            {active ? (
              <button disabled={busy} onClick={() => void save("pause")}>
                Pause replies
              </button>
            ) : state?.ready && state.account ? (
              <>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => accept(e.target.checked)}
                  />
                  Send this reply from @{state.account} to everyone who comments
                  this keyword.
                </label>
                <button
                  disabled={!consent || !valid || busy}
                  onClick={() => void save("activate")}
                >
                  Turn on replies
                </button>
              </>
            ) : (
              <>
                <p>
                  {!state
                    ? "Checking Instagram…"
                    : !state.ready
                      ? "Meta app setup is pending. Save and test a draft now."
                      : "Connect Instagram with comment and message permissions."}
                </p>
                <Link href="/app/publishing">Connect Instagram →</Link>
              </>
            )}
            {state?.counts.map((c) => (
              <p key={c.status}>
                {c.status} · {c.n}
              </p>
            ))}
            <p>
              <a href="/Newbert-Social-Setup.pdf">Open setup guide</a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
