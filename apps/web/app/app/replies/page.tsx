"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { api } from "../../../lib/api";
import { mutate, errorText } from "../../../lib/projects";
import { useWorkspace } from "../../../components/workspace";
import { ChannelLogo } from "../../../components/connections";
type Check = {
  checked: number;
  matched: number;
  duplicate: number;
  sent: number;
  failed: number;
  uncertain: number;
  error: string;
};
type Rule = {
  mode?: "any" | "keyword";
  mediaId?: string;
  keyword: string;
  message: string;
  link: string;
  enabled: boolean;
};
type State = {
  ready: boolean;
  account: string | null;
  reels?: { id: string; title: string }[];
  rule: Rule | null;
  counts: { status: string; n: number }[];
};
export default function Page() {
  const { me } = useWorkspace();
  const [state, set] = useState<State>(),
    [busy, wait] = useState(false),
    [status, report] = useState(""),
    [error, fail] = useState("");
  const [any, setAny] = useState(false),
    [mediaId, selectReel] = useState(""),
    [check, setCheck] = useState<Check>();
  const [word, keyword] = useState("GUIDE"),
    [msg, message] = useState("Here’s the guide you asked for."),
    [url, link] = useState(""),
    [sample, test] = useState("GUIDE"),
    [consent, accept] = useState(false);
  async function refresh() {
    const next = await api<State>("/api/v1/instagram/comment-rule");
    set(next);
    accept(false);
    selectReel(
      next.rule?.mediaId || (next.reels?.length === 1 ? next.reels[0].id : ""),
    );
    setAny(next.rule?.mode === "any");
    if (next.rule) {
      keyword(next.rule.keyword || "GUIDE");
      message(next.rule.message);
      link(next.rule.link);
      test(next.rule.keyword || "Thanks!");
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
      setCheck(undefined);
      const result = await mutate<Check>(
        "/api/v1/instagram/comment-rule",
        {
          action,
          mode: any ? "any" : "keyword",
          mediaId,
          keyword: word,
          message: msg,
          link: url,
          confirmAccount: state?.account,
        },
        me.csrfToken,
      );
      await refresh();
      if (action === "check") {
        setCheck(result);
        return;
      }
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
    match = any
      ? !!sample.trim()
      : !!word.trim() &&
        sample.trim().normalize("NFKC").toLowerCase() ===
          word.trim().normalize("NFKC").toLowerCase();
  const valid =
    (any ? !!mediaId : /^[\p{L}\p{M}\p{N}_-]{2,32}$/u.test(word.trim())) &&
    !!msg.trim() &&
    /^https:\/\/[^\s/]+\.[^\s]+$/.test(url.trim());
  const reelPicker = (
    <label>
      Published Reel
      <select
        style={{
          width: "100%",
          padding: "12px",
          border: "1px solid #c7c4e3",
          borderRadius: 12,
          background: "white",
          color: "inherit",
          font: "inherit",
        }}
        value={mediaId}
        disabled={busy || (active && any)}
        onChange={(e) => {
          selectReel(e.target.value);
          accept(false);
          setCheck(undefined);
        }}
      >
        <option value="">Select a Reel</option>
        {state?.reels?.map((reel) => (
          <option value={reel.id} key={reel.id}>
            {reel.title} · {reel.id.slice(-6)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="quick">
      <div className="page-heading">
        <span className="eyebrow">NEWBIRD SOCIAL AUTOMATION · INSTAGRAM</span>
        <h1>Comment to get a link</h1>
        <p>
          Send one private link when someone uses a keyword or leaves any
          comment on a selected Reel.
        </p>
      </div>
      <div className="q-split">
        <section className="panel">
          <h2>1. Choose what triggers a DM</h2>
          {state?.reels && (
            <label>
              Send a link for
              <select
                style={{
                  width: "100%",
                  padding: "12px",
                  border: "1px solid #c7c4e3",
                  borderRadius: 12,
                  background: "white",
                  color: "inherit",
                  font: "inherit",
                }}
                value={any ? "any" : "keyword"}
                disabled={busy || active}
                onChange={(e) => {
                  const next = e.target.value === "any";
                  setAny(next);
                  accept(false);
                  test(next ? "Thanks!" : word);
                  setCheck(undefined);
                  report("");
                }}
              >
                <option value="keyword">Exact keyword · all posts</option>
                <option value="any">Any comment · one Reel</option>
              </select>
            </label>
          )}
          {active && <p className="fine">Pause replies to change this rule.</p>}
          {any ? (
            <>
              {reelPicker}
              {!state?.reels?.length && (
                <p>Publish a Reel through Newbird first.</p>
              )}
              <p className="fine">
                New top-level comments on this Reel count, even an emoji. Your
                own comments and replies in a thread are skipped. Tell viewers
                they’ll receive a DM.
              </p>
            </>
          ) : (
            <>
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
                Try GUIDE, PRICE or NOTES. Capitalization doesn’t matter. This
                rule covers new top-level comments on all posts and reels on the
                connected account.
              </p>
            </>
          )}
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
            <Link href="/app/automation#lead-forms">lead form</Link> to collect
            email addresses with consent.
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
                : any
                  ? "Type a comment to preview the DM."
                  : "No reply. Only the exact keyword triggers a message."}
            </p>
            <small>Preview only. Nothing is sent.</small>
            <h3>
              {active
                ? "Rule enabled for @" + state?.account
                : "Replies are off"}
            </h3>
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
                  Send this reply from @{state.account} for{" "}
                  {any
                    ? "every new top-level comment on this Reel."
                    : "each new comment matching this keyword."}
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
            {active && !!state?.reels?.length && (
              <>
                <h3>Check recent comments</h3>
                {!any && reelPicker}
                <p className="fine">
                  {any
                    ? "While online, Newbird also checks up to 25 recent comments every two minutes. "
                    : ""}
                  Checking now sends real DMs for eligible matches since
                  activation. Newbird skips comments it already tried.
                </p>
                <button
                  disabled={!mediaId || busy}
                  onClick={() => void save("check")}
                >
                  {busy ? "Working…" : "Check now & send missed replies"}
                </button>
                {check && (
                  <div role="status">
                    <p>
                      {check.checked} checked · {check.matched} matched ·{" "}
                      {check.duplicate} already processed · {check.sent}{" "}
                      accepted by Instagram
                    </p>
                    {(check.failed > 0 || check.uncertain > 0) && (
                      <p>
                        {check.failed} failed · {check.uncertain} unconfirmed
                      </p>
                    )}
                    {check.error && (
                      <p role="alert">
                        {check.error}. Check Instagram permissions and app
                        access in Meta.
                      </p>
                    )}
                  </div>
                )}
                <p className="fine">
                  Instagram controls delivery. Ask the commenter to check
                  Message Requests.
                </p>
              </>
            )}
            <h3>All reply attempts</h3>
            {state?.counts.length === 0 && <p>No attempts recorded yet.</p>}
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
