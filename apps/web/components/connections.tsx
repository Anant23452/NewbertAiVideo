"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { api, ApiError } from "../lib/api";
import { mutate, errorText } from "../lib/projects";
import { Icon } from "./brand";

const channels = ["instagram", "linkedin"] as const;
type Channel = (typeof channels)[number];
export function validInstagramLogin(target: URL, unified=false) {
  if (target.username || target.password || target.hash) return false;
  return unified
    ? target.origin === "https://www.facebook.com" &&
      /^\/v\d{2}\.0\/dialog\/oauth$/.test(target.pathname) &&
      /^\d{5,40}$/.test(target.searchParams.get("config_id") || "")
    : target.origin === "https://www.instagram.com" && target.pathname === "/oauth/authorize";
}
type Setup = {
  configured: boolean;
  unified?: boolean;
  publishingAvailable: boolean;
  missing?: string[];
};
type State = {
  setup: Setup;
  connection: null | {
    id: string;
    revision: string | number;
    status: string;
    displayName: string;
    expiresAt: string | null;
  };
};
const details = {
  instagram: {
    title: "Instagram",
    type: "Business or Creator",
    feature:
      "Set up keyword replies for comments, or publish approved Reels when available.",
    portal: "https://developers.facebook.com/apps/",
    developer: "Meta for Developers",
    rights: "Read your professional profile and publish approved Reels. If comment replies are configured, also manage comments and messages for keyword replies.",
    host: "https://www.instagram.com",
    path: "/oauth/authorize",
  },
  linkedin: {
    title: "LinkedIn",
    type: "Personal profile",
    feature:
      "Share your video with a professional caption and a clickable signup link in the post.",
    portal: "https://www.linkedin.com/developers/apps",
    developer: "LinkedIn Developers",
    rights: "Read your profile and request permission to post as you.",
    host: "https://www.linkedin.com",
    path: "/oauth/v2/authorization",
  },
};
export function ChannelLogo({ network }: { network: Channel }) {
  return (
    <span className={"channel-logo " + network} aria-hidden="true">
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
        {network === "instagram" ? (
          <g stroke="white" strokeWidth="2.7">
            <rect x="3.3" y="3.3" width="25.4" height="25.4" rx="7.3" />
            <circle cx="16" cy="16" r="6.2" />
            <circle cx="23.3" cy="8.7" r="1.65" fill="white" stroke="none" />
          </g>
        ) : (
          <g fill="white">
            <circle cx="6" cy="6" r="3" />
            <rect x="3.4" y="11" width="5.2" height="17" />
            <path d="M12 11h5v2.4c1.2-2 3.1-2.9 5.6-2.9 4.5 0 6.4 2.9 6.4 8.1V28h-5.3v-8.4c0-2.8-.5-4.5-3-4.5-2.1 0-3.4 1.4-3.4 4.5V28H12Z" />
          </g>
        )}
      </svg>
    </span>
  );
}
function SetupSteps({
  network,
  origin,
  setup,
}: {
  network: Channel;
  origin: string;
  setup?: Setup;
}) {
  const ig = network === "instagram",
    info = details[network];
  const [copied, setCopied] = useState("");
  const url = origin + "/api/v1/" + network + "/callback";
  return (
    <div className="connect-help">
      <strong>One-time app setup</strong>
      <p>
        The Newbird owner configures this once. Everyone else signs in with
        their own account.
      </p>
      <ol>
        <li>
          <a href={info.portal} target="_blank" rel="noopener noreferrer">
            Open {info.developer} <Icon name="upRight" size={14} />
          </a>
          .{" "}
          {ig
            ? "Choose Manage messaging & content on Instagram. For Unified Login, create a General configuration with a system-user token, Never expiry and Instagram as the only asset."
            : "Choose the Newbert app or create one. If prompted, verify the associated company Page with its administrator."}
        </li>
        <li>
          {ig
            ? "For comment replies select instagram_basic, instagram_manage_comments and instagram_manage_messages. Register this exact login redirect URL."
            : "Enable Sign In with LinkedIn using OpenID Connect and Share on LinkedIn. Add this URL under Auth."}
        </li>
      </ol>
      <div className="callback-box">
        <code>{url}</code>
        <button
          className="secondary"
          type="button"
          onClick={() =>
            void navigator.clipboard
              .writeText(url)
              .then(() => setCopied("Copied"))
              .catch(() => setCopied("Select the URL above to copy it"))
          }
        >
          <Icon name="copy" size={15} />
          {copied || "Copy callback URL"}
        </button>
      </div>
      {origin.startsWith("http:") && (
        <p>
          For a live account, copy the URL on the{" "}
          <a href="https://newbert-ai-video.vercel.app/connect">hosted page</a>.
        </p>
      )}
      <p>
        {ig
          ? "Store the Meta App ID, secret, API version and INSTAGRAM_LOGIN_CONFIG_ID on the server. Select one professional account during login. Older Instagram Login apps omit the configuration ID and use their Instagram credentials."
          : "Configure the client ID, client secret and supported API version on the API server."}{" "}
        Keep secrets in the host’s secure environment settings.
      </p>
      {!!setup?.missing?.length && (
        <p>
          Missing on this server —{" "}
          {setup.missing.map((x) => x.replaceAll("_", " ")).join(", ")}.
        </p>
      )}
      <a href="/Newbert-Social-Setup.pdf" target="_blank" rel="noopener">
        Open the setup PDF <Icon name="upRight" size={14} />
      </a>
    </div>
  );
}
function AccountCard({
  network,
  csrf,
  origin,
  readiness,
  unavailable,
  retry,
}: {
  network: Channel;
  csrf?: string;
  origin: string;
  readiness?: Setup;
  unavailable: boolean;
  retry: () => void;
}) {
  const def = details[network],
    ig = network === "instagram",
    root = "/api/v1/" + network;
  const [data, save] = useState<State | null>(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState(""),
    [expanded, expand] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const row = data?.connection,
    active = row?.status === "active",
    setup = data?.setup ?? readiness;
  const etag = row
    ? '"' + network + ":" + row.id + ":" + row.revision + '"'
    : undefined;
  async function reload() {
    const next = await api<State>(root + "/connection");
    if (!next.setup) throw Error("Service offline");
    save(next);
    return next;
  }
  useEffect(() => {
    save(null);
    fail("");
    say("");
    if (!csrf) return;
    let disposed = false;
    const result = new URL(location.href).searchParams.get(network);
    void api<State>(root + "/connection")
      .then((next) => {
        if (disposed) return;
        if (!next.setup) throw Error();
        save(next);
        if (result === "connected" && next.connection?.status === "active")
          say(def.title + " connected. You can now prepare a post.");
        else if (result === "cancelled")
          say("Sign-in cancelled. No new account was connected.");
        else if (result === "instagram_select_one")
          fail("Select exactly one professional Instagram account in Meta and try again.");
        else if (result)
          fail(
            "Sign-in could not be completed. Start again in this tab and approve the requested permissions.",
          );
        if (result) {
          const u = new URL(location.href);
          u.searchParams.delete(network);
          history.replaceState(null, "", u.pathname + u.search);
        }
      })
      .catch(() => {
        if (!disposed)
          fail(
            "Account status unavailable. Check the API and database setup, then retry.",
          );
      });
    return () => {
      disposed = true;
    };
  }, [csrf, root, network, def.title]);
  async function act(fn: () => Promise<void>) {
    wait(true);
    fail("");
    say("");
    try {
      await fn();
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  async function authorize() {
    if (!csrf || !data?.setup.configured) return;
    const { authorizationUrl } = await mutate<{ authorizationUrl: string }>(
      root + "/authorization",
      {
        acknowledgedAccountAccess: true,
        ...(ig ? { returnPath: "/app/publishing" } : {}),
      },
      csrf,
      etag,
    );
    const target = new URL(authorizationUrl);
    if (
      ig ? !validInstagramLogin(target,setup?.unified)
         : target.origin !== def.host || target.pathname !== def.path || target.username || target.password
    )
      throw Error("Unexpected sign-in destination.");
    location.assign(target.href);
  }
  const status = active
    ? "Connected"
    : row
      ? "Reconnect"
      : unavailable || error
        ? "Service unavailable"
        : setup && !setup.configured
          ? "Setup needed"
          : csrf && data
            ? "Not connected"
            : !csrf && readiness
              ? "Sign in first"
              : "Checking";
  function start() {
    if (status === "Checking") {
      expand(true);
      return;
    }
    if (active || row || (setup?.configured && csrf && data))
      dialog.current?.showModal();
    else if (unavailable || setup?.configured === false || error) expand(true);
    else if (!csrf) location.assign("/sign-in?next=%2Fapp%2Fpublishing");
  }
  return (
    <article className={"channel-card " + network} id={network}>
      <div className="channel-row">
        <ChannelLogo network={network} />
        <span
          className={
            "net-state " +
            (active
              ? "on"
              : unavailable || setup?.configured === false
                ? "off"
                : "")
          }
        >
          {status}
        </span>
      </div>
      <h2>{def.title}</h2>
      <p className="net-type">{def.type}</p>
      <p className="net-purpose">{def.feature}</p>
      {row && (
        <div className="net-account">
          <strong>
            {ig ? "@" : ""}
            {row.displayName}
          </strong>
          <p>
            {!active ? "Reconnect to renew access" : row.expiresAt
              ? "Access expires " + new Date(row.expiresAt).toLocaleDateString("en-IN")
              : "Business access · no scheduled expiry"}
          </p>
        </div>
      )}
      {active && (
        <p className="net-info">
          {setup?.publishingAvailable
            ? "Delivery enabled after you approve a post."
            : "Publishing is off. Manage comment replies separately."}
        </p>
      )}
      {notice && (
        <p role="status" className="net-info">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="net-warning">
          {error}
        </p>
      )}
      <div className="net-controls">
        {active && (
          <Link href={network==="instagram"?"/app/create":"/app/automation?channel="+network} className="button">
            Create a {ig ? "Reel" : "LinkedIn post"}{" "}
            <Icon name="arrow" size={17} />
          </Link>
        )}
        <button
          type="button"
          className={active ? "secondary" : "net-connect"}
          onClick={start}
          disabled={busy}
        >
          {active
            ? "Manage " + def.title
            : row
              ? "Reconnect " + def.title
              : "Connect " + def.title}
          <Icon name={active ? "settings" : "arrow"} size={17} />
        </button>
        {expanded && status === "Checking" && (
          <p role="status">
            Checking account access. Try again when the check finishes.
          </p>
        )}
        {expanded &&
          status !== "Checking" &&
          (!setup?.configured || unavailable || !!error) && (
            <div role="status" className="net-warning">
              {unavailable || error
                ? "The connection service cannot confirm your account yet. Try again after the server responds."
                : "The server needs its developer credentials before it can open " +
                  def.title +
                  " sign-in."}{" "}
              <button className="net-retry" type="button" onClick={retry}>
                Retry connection check
              </button>
            </div>
          )}
        <button
          type="button"
          className="net-guide"
          onClick={() => expand(!expanded)}
          aria-expanded={expanded}
        >
          {expanded ? "Hide setup" : "App setup & callback URL"}{" "}
          <Icon name="down" size={16} />
        </button>
      </div>
      {expanded && (
        <SetupSteps network={network} origin={origin} setup={setup} />
      )}
      <dialog
        className="net-dialog"
        ref={dialog}
        aria-label={def.title + " access"}
      >
        <div className="channel-row">
          <ChannelLogo network={network} />
          <button
            type="button"
            className="secondary"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <Icon name="close" size={17} />
          </button>
        </div>
        <h2>
          {active ? "Manage " : "Connect "}
          {def.title}
        </h2>
        <p>
          {ig && setup?.unified
            ? "Continue through Meta and select one professional Instagram account. Check access for comments and private replies. Activating a rule is a separate step."
            : def.rights} Newbird stores the access
            token encrypted. You review every post first.{" "}
            <Link href="/privacy">Privacy policy</Link> · <Link href="/data-deletion">Data deletion</Link>
        </p>
        {row && (
          <p>
            Reconnecting or disconnecting can cancel pending deliveries.
            Published posts remain on {def.title}.
          </p>
        )}
        {setup?.configured ? (
          <button
            className="net-connect"
            type="button"
            disabled={busy}
            onClick={() => {
              dialog.current?.close();
              void act(authorize);
            }}
          >
            Continue to {ig && setup?.unified ? "Meta" : def.title} <Icon name="upRight" size={16} />
          </button>
        ) : (
          <p>The app configuration is incomplete.</p>
        )}
        {ig && active && csrf && setup?.configured && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              dialog.current?.close();
              void act(async () => {
                await mutate(root + "/connection/refresh", {}, csrf, etag);
                await reload();
                say("Instagram access renewed.");
              });
            }}
          >
            Renew access
          </button>
        )}
        {row && (
          <button
            type="button"
            className="secondary net-disconnect"
            disabled={busy}
            onClick={() => {
              if (
                !csrf ||
                !window.confirm(
                  "Disconnect " + def.title + " and cancel pending deliveries?",
                )
              )
                return;
              dialog.current?.close();
              void act(async () => {
                await mutate(
                  root + "/connection",
                  undefined,
                  csrf,
                  etag,
                  "DELETE",
                );
                await reload();
                say(
                  "Disconnected. You can also revoke app permissions in " +
                    def.title +
                    " settings.",
                );
              });
            }}
          >
            Disconnect {def.title}
          </button>
        )}
      </dialog>
    </article>
  );
}
export function Connections({ workspaceToken }: { workspaceToken?: string }) {
  const [csrf, setCsrf] = useState(workspaceToken),
    [origin, setOrigin] = useState(""),
    [info, setInfo] = useState<Record<Channel, Setup>>(),
    [unavailable, offline] = useState(false),
    [revision, refresh] = useState(0);
  useEffect(() => {
    let stale = false;
    offline(false);
    setInfo(undefined);
    setOrigin(location.origin);
    const guard = setTimeout(() => {
      if (!stale) offline(true);
    }, 9000);
    const status = api<Record<Channel, Setup>>("/api/v1/connections/status");
    const session = workspaceToken
      ? Promise.resolve({ csrfToken: workspaceToken })
      : api<{ csrfToken: string }>("/api/v1/me").catch((e) => {
          if (e instanceof ApiError && e.status === 401) return undefined;
          throw e;
        });
    void Promise.allSettled([status, session]).then(([s, m]) => {
      if (stale) return;
      clearTimeout(guard);
      const auth =
        (m.status === "fulfilled" && m.value?.csrfToken) || undefined;
      setCsrf(auth);
      const valid =
        s.status === "fulfilled" && s.value.instagram && s.value.linkedin;
      if (s.status === "fulfilled" && valid) setInfo(s.value);
      offline(!auth && (!valid || m.status === "rejected"));
    });
    return () => {
      stale = true;
      clearTimeout(guard);
    };
  }, [revision, workspaceToken]);
  return (
    <div className="connections">
      <div className="net-heading">
        <span className="nb-kicker">
          <Icon name="bolt" size={16} /> Social automation
        </span>
        <h1>Connect your accounts</h1><div className="q-links"><Link href="/app/replies">Instagram comment replies</Link><a href="/Newbert-Social-Setup.pdf">Setup guide (PDF)</a></div>
        <p>
          Choose where to share your videos. You approve each post before it
          goes live.
        </p>
      </div>
      <section className="net-grid" aria-label="Social accounts">
        {channels.map((network) => (
          <AccountCard
            key={network + revision}
            network={network}
            csrf={csrf}
            origin={origin}
            readiness={info?.[network]}
            unavailable={unavailable}
            retry={() => refresh((x) => x + 1)}
          />
        ))}
      </section>
      <div className="net-bottom">
        <span>
          <Icon name="check" size={17} /> Your passwords stay with Instagram and
          LinkedIn.
        </span>
        {workspaceToken || csrf ? (
          <Link href="/app/create">Create a narrated video →</Link>
        ) : (
          <Link href="/sign-in?next=%2Fapp%2Fpublishing">
            Sign in to Newbird →
          </Link>
        )}
      </div>
    </div>
  );
}
