"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api } from "../lib/api";
import { errorText, mutate } from "../lib/projects";
import { Brand, Icon } from "./brand";

type Form = {
  id: string;
  title: string;
  owner_label: string;
  link: string;
  active: boolean;
};
export type Social = {
  forms: Form[];
  leads: {
    id: string;
    form_id: string;
    email: string;
    consent_at: string;
    consent_version: string;
  }[];
  deliveries: {
    id: string;
    state: string;
    created_at: string;
    media_id: string | null;
    scheduled_at?: string;
  }[];
  connection: { id: string; revision: string; display_name: string } | null;
  publishing: boolean;
};
const root = "/api/v1/social";
type Props = { csrf: string; data: Social; refresh: () => Promise<void> };
function useAction(refresh: Props["refresh"]) {
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  async function run(work: () => Promise<string>) {
    setBusy(true);
    setStatus("");
    try {
      setStatus(await work());
      await refresh();
    } catch (e) {
      setStatus(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, run, status };
}
export function LeadManager({
  csrf,
  data,
  refresh,
  link,
  setLink,
  disabled,
}: Props & { link: string; setLink: (v: string) => void; disabled: boolean }) {
  const [title, nameForm] = useState(""),
    [owner, nameOwner] = useState("");
  const { busy, run, status } = useAction(refresh);
  const formId = useRef("");
  function exportFile() {
    const rows = data.leads.map((lead) => [
      data.forms.find((f) => f.id === lead.form_id)?.title ?? "",
      lead.email,
      lead.consent_at,
      lead.consent_version,
    ]);
    const csv = [["Campaign", "Email", "Consent (UTC)", "Version"], ...rows]
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              (/^\s*[=+\-@]/u.test(v) ? "'" : "") +
              v.replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" }),
    );
    a.download = "Newbird-Leads.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  return (
    <fieldset disabled={busy || disabled} className="lead-manager">
      <label>
        Lead form
        <select value={link} onChange={(e) => setLink(e.target.value)}>
          <option value="">No signup link</option>
          {data.forms
            .filter((f) => f.active)
            .map((f) => (
              <option key={f.id} value={f.link}>
                {f.title} · {f.owner_label}
              </option>
            ))}
        </select>
      </label>
      {link && (
        <>
          <a
            className="inline-action"
            target="_blank"
            rel="noreferrer"
            href={link}
          >
            Preview signup page ↗
          </a>
          <input
            aria-label="Lead form link"
            value={link}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <p className="fine">
            {link.startsWith("http://127.") ||
            link.startsWith("http://localhost")
              ? "Local test only. This address will not work on another device."
              : "Copy this URL into your bio before sharing the reel."}
          </p>
          <button
            className="secondary"
            onClick={() => {
              if (
                window.confirm(
                  "Close this form to new signups? Existing responses will remain.",
                )
              )
                void run(async () => {
                  const id = data.forms.find((f) => f.link === link)!.id;
                  await mutate(
                    root + "/forms/" + id,
                    undefined,
                    csrf,
                    undefined,
                    "DELETE",
                  );
                  setLink("");
                  return "Form closed.";
                });
            }}
          >
            Close form
          </button>
        </>
      )}
      <details>
        <summary>
          Create a signup link <Icon name="down" size={17} />
        </summary>
        <label>
          Your public brand name
          <input
            maxLength={60}
            value={owner}
            onChange={(e) => {
              nameOwner(e.target.value);
              formId.current = "";
            }}
            placeholder="Newbird"
          />
        </label>
        <label>
          What are you offering?
          <input
            value={title}
            maxLength={100}
            onChange={(e) => {
              nameForm(e.target.value);
              formId.current = "";
            }}
            placeholder="Get the free video checklist"
          />
        </label>
        <p className="fine">
          Anyone with the link can see your offer and brand. Only your workspace
          can see email responses.
        </p>
        <button
          disabled={owner.trim().length < 2 || title.trim().length < 2}
          onClick={() =>
            void run(async () => {
              formId.current ||= crypto.randomUUID();
              const form = await mutate<Form>(
                root + "/forms",
                { owner, title, id: formId.current, public: true },
                csrf,
              );
              formId.current = "";
              nameForm("");
              nameOwner("");
              setLink(form.link);
              return "Form created. Check the updated call to action.";
            })
          }
        >
          Create public form
        </button>
      </details>
      <details>
        <summary>
          Opt-in leads ({data.leads.length}) <Icon name="down" size={17} />
        </summary>
        <div className="actions">
          <button className="secondary" onClick={() => void refresh()}>
            Refresh
          </button>
          <button disabled={!data.leads.length} onClick={exportFile}>
            Export CSV
          </button>
        </div>
        {!data.leads.length && (
          <p className="fine">
            Share a signup link to start collecting responses.
          </p>
        )}
        {data.leads.map((lead) => (
          <article key={lead.id}>
            <strong>{lead.email}</strong>
            <p>
              {data.forms.find((f) => f.id === lead.form_id)?.title} ·{" "}
              {new Date(lead.consent_at).toLocaleString()}
            </p>
            <button
              className="secondary"
              onClick={() => {
                if (window.confirm("Permanently remove this response?"))
                  void run(async () => {
                    await mutate(
                      root + "/leads/" + lead.id,
                      undefined,
                      csrf,
                      undefined,
                      "DELETE",
                    );
                    return "Response removed.";
                  });
              }}
            >
              Remove response
            </button>
          </article>
        ))}
      </details>
      {status && <p role="status">{status}</p>}
    </fieldset>
  );
}
function encode(clip: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("Video unavailable."));
    reader.readAsDataURL(clip);
  });
}
type PostProps = { csrf: string; caption: string; clip?: File };
export function LinkedInDelivery(props: PostProps) {
  const [state, save] =
      useState<Pick<Social, "publishing" | "connection" | "deliveries">>(),
    [error, warn] = useState(false);
  async function reload() {
    try {
      const data = await api<{
        connection: null | {
          displayName: string;
          status: string;
          id: string;
          revision: string;
        };
        deliveries: Social["deliveries"];
        setup: { publishingAvailable: boolean };
      }>("/api/v1/linkedin/connection");
      save({
        publishing: data.setup.publishingAvailable,
        connection:
          data.connection?.status === "active"
            ? {
                id: data.connection.id,
                revision: data.connection.revision,
                display_name: data.connection.displayName,
              }
            : null,
        deliveries: data.deliveries,
      });
      warn(false);
    } catch {
      warn(true);
    }
  }
  useEffect(() => {
    const check = () => void reload();
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);
  const pending = state?.deliveries.some((x) =>
    ["starting", "uploading", "processing", "publishing"].includes(x.state),
  );
  useEffect(() => {
    if (pending) {
      const id = setInterval(() => void reload(), 12000);
      return () => clearInterval(id);
    }
  }, [pending]);
  return (
    <>
      {error && (
        <p role="alert">
          LinkedIn is unavailable.{" "}
          <button className="secondary" onClick={() => void reload()}>
            Retry
          </button>
        </p>
      )}
      {state ? (
        <SendReel {...props} data={state} refresh={reload} channel="LinkedIn" />
      ) : (
        !error && <p>Checking LinkedIn…</p>
      )}
    </>
  );
}
export function SendReel({
  data,
  csrf,
  refresh,
  caption,
  clip,
  channel = "Instagram",
}: PostProps & {
  data: Pick<Social, "publishing" | "connection" | "deliveries">;
  refresh: Props["refresh"];
  channel?: "Instagram" | "LinkedIn";
}) {
  const isLinkedIn = channel === "LinkedIn",
    destination = isLinkedIn ? "/api/v1/linkedin" : root;
  const prefix = isLinkedIn ? "" : "@";
  const [agree, accept] = useState(false),
    { busy, status, run } = useAction(refresh);
  const [submitted, setSubmitted] = useState("");
  const delivery = data.deliveries.find((d) => d.id === submitted);
  useEffect(() => setSubmitted(""), [clip]);
  const [when, setWhen] = useState("");
  const [later, schedule] = useState(false);
  const account = data.connection;
  useEffect(
    () => accept(false),
    [clip, caption, account?.id, account?.revision, when, later],
  );
  const compatible =
    clip?.type === "video/mp4" &&
    clip.size <= 3000000 &&
    (!isLinkedIn || clip.size >= 76800);
  return (
    <div className="delivery">
      <h3>{channel} delivery</h3>
      {!data.publishing || !account ? (
        <p>
          Automatic delivery is off.{" "}
          <Link className="inline-action" href="/app/publishing">
            {account ? "Check " + channel + " setup" : "Connect " + channel} →
          </Link>
        </p>
      ) : delivery && !["cancelled", "failed"].includes(delivery.state) ? (
        <p role="status">
          {delivery.state === "published"
            ? "Published on " + prefix + account.display_name
            : "Delivery status — " + delivery.state.replaceAll("_", " ")}
        </p>
      ) : !compatible ? (
        <p>Render an H.264 MP4 under 3 MB to enable publishing.</p>
      ) : (
        <>
          {!isLinkedIn && (
            <>
              <label>
                When to post
                <select
                  disabled={busy}
                  value={later ? "later" : "now"}
                  onChange={(e) => schedule(e.target.value === "later")}
                >
                  <option value="now">Post now</option>
                  <option value="later">Schedule for later</option>
                </select>
              </label>
              {later && (
                <label>
                  Posting time (
                  {Intl.DateTimeFormat().resolvedOptions().timeZone}) · within
                  30 days
                  <input
                    type="datetime-local"
                    disabled={busy}
                    value={when}
                    onChange={(e) => setWhen(e.target.value)}
                  />
                </label>
              )}
            </>
          )}
          <label className="ack">
            <input
              type="checkbox"
              disabled={busy}
              checked={agree}
              onChange={(e) => accept(e.target.checked)}
            />
            I’ve reviewed this reel and caption. I have permission to share the
            material publicly on {prefix}
            {account.display_name}, including the {channel} feed.
          </label>
          <button
            disabled={!agree || busy || !caption.trim() || (later && !when)}
            onClick={() =>
              void run(async () => {
                if (
                  later &&
                  (Date.parse(when) < Date.now() + 60000 ||
                    Date.parse(when) > Date.now() + 30 * 86400000)
                )
                  throw Error(
                    "Choose a time between one minute and 30 days from now.",
                  );
                const item = await mutate<{ id: string; state: string }>(
                  destination + "/reels",
                  {
                    publishNow: !later,
                    ...(later
                      ? { scheduledAt: new Date(when).toISOString() }
                      : {}),
                    caption,
                    connectionId: account.id,
                    revision: account.revision,
                    video: await encode(clip),
                  },
                  csrf,
                );
                accept(false);
                setSubmitted(item.id);
                return "Delivery submitted.";
              })
            }
          >
            {later ? "Schedule on" : "Post now to"} {prefix}
            {account.display_name}
          </button>
        </>
      )}
      {status && !(submitted && status === "Delivery submitted.") && (
        <p role="status">{status}</p>
      )}
      {data.deliveries.map((row) => (
        <div key={row.id} className="post-state">
          <b>{row.state.replaceAll("_", " ")}</b> ·{" "}
          {new Date(row.scheduled_at || row.created_at).toLocaleString()}
          {row.state === "check_account" && (
            <p>
              The result is uncertain. Check {channel} before doing anything
              else. No automatic retry.
            </p>
          )}
          {["scheduled", "starting", "uploading", "processing"].includes(
            row.state,
          ) && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await mutate(
                    destination + "/reels/" + row.id,
                    undefined,
                    csrf,
                    undefined,
                    "DELETE",
                  );
                  return "Delivery cancelled.";
                })
              }
            >
              Cancel delivery
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
export function LeadForm({ token }: { token: string }) {
  const [form, load] = useState<Pick<Form, "title" | "owner_label"> | null>(
      null,
    ),
    [error, warn] = useState(""),
    [done, finish] = useState(false),
    [busy, working] = useState(false);
  const path = root + "/join/" + encodeURIComponent(token);
  useEffect(() => {
    void api<Pick<Form, "title" | "owner_label">>(path)
      .then(load)
      .catch((e) => warn(errorText(e)));
  }, [path]);
  return (
    <main className="signup-page">
      <Brand />
      <section className="panel">
        {form ? (
          <>
            <span className="tag">{form.owner_label}</span>
            <h1>{form.title}</h1>
            {done ? (
              <p role="status">Thank you. Your request has been recorded.</p>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  working(true);
                  warn("");
                  const data = new FormData(e.currentTarget);
                  try {
                    await api(path, {
                      email: data.get("email"),
                      consent: data.get("consent") === "on",
                      website: data.get("site"),
                    });
                    finish(true);
                  } catch (e) {
                    warn(errorText(e));
                  } finally {
                    working(false);
                  }
                }}
              >
                <label>
                  Email address
                  <input
                    type="email"
                    name="email"
                    maxLength={254}
                    autoComplete="email"
                    required
                  />
                </label>
                <input
                  name="site"
                  hidden
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                />
                <label className="ack">
                  <input type="checkbox" name="consent" required />I agree that{" "}
                  {form.owner_label} may store my email and contact me about
                  this offer.
                </label>
                <button disabled={busy} className="full">
                  Request information <Icon name="arrow" />
                </button>
                <small>
                  <Link href="/privacy">Privacy policy</Link> ·{" "}
                  <Link href="/data-deletion">Data deletion</Link>
                </small>
              </form>
            )}
          </>
        ) : (
          !error && <p>Opening the signup page…</p>
        )}
        {error && (
          <p role="alert" className="message error">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}
