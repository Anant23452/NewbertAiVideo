"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useWorkspace } from "./workspace";
import { api } from "../lib/api";
import {
  LeadManager,
  SendReel,
  LinkedInDelivery,
  type Social,
} from "./campaigns";
export function WorkspaceAutomation() {
  return (
    <div className="quick">
      <h1>Share a narrated video</h1>
      <Link className="button" href="/app/create">
        Create a video
      </Link>
      <Publishing />
    </div>
  );
}
export function Publishing({
  src = "",
  title = "",
}: {
  src?: string;
  title?: string;
}) {
  const { me } = useWorkspace();
  const [data, setData] = useState<Social>(),
    [error, warn] = useState(""),
    [link, setLink] = useState("");
  const [clip, setClip] = useState<File>(),
    [preview, setPreview] = useState("");
  const [caption, edit] = useState(title);
  const [mediaError, fail] = useState("");
  const refresh = useCallback(async () => {
    try {
      setData(await api<Social>("/api/v1/social"));
      warn("");
    } catch {
      warn("Cannot load Instagram. Refresh to retry.");
    }
  }, []);
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);
  const pending = data?.deliveries.some((d) =>
    ["starting", "processing", "publishing", "scheduled"].includes(d.state),
  );
  useEffect(() => {
    if (pending) {
      const id = setInterval(refresh, 10000);
      return () => clearInterval(id);
    }
  }, [pending, refresh]);
  useEffect(() => {
    if (!src) return;
    let active = true;
    fetch(src)
      .then(async (r) => {
        if (!r.ok) throw Error();
        const blob = await r.blob();
        if (active)
          setClip(new File([blob], "video.mp4", { type: "video/mp4" }));
      })
      .catch(() => {
        if (active)
          fail("Could not load the video for posting. Reopen the project.");
      });
    return () => {
      active = false;
    };
  }, [src]);
  useEffect(() => {
    if (clip && !src) {
      const url = URL.createObjectURL(clip);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    }
  }, [clip, src]);
  const finalCaption =
    caption.trim() + (src ? "\n\nVoice generated with ElevenLabs." : "");
  return (
    <section className="panel">
      {!src && (
        <>
          <label>
            Upload narrated MP4 · up to 3 MB
            <input
              type="file"
              accept="video/mp4"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                setClip(undefined);
                setPreview("");
                fail("");
                if (!file) return;
                if (file.size > 3000000)
                  return fail("Choose a video under 3 MB.");
                const ctx = new AudioContext();
                try {
                  const audio = await ctx.decodeAudioData(
                    await file.arrayBuffer(),
                  );
                  if (!audio.getChannelData(0).some((v) => Math.abs(v) > 0.001))
                    throw Error();
                  setClip(file);
                } catch {
                  fail("Choose an MP4 with audible narration.");
                } finally {
                  void ctx.close();
                }
              }}
            />
          </label>
          {preview && <video controls src={preview} />}
        </>
      )}
      {mediaError && <p role="alert">{mediaError}</p>}
      {error && <p role="alert">{error}</p>}
      {(clip || src) && (
        <>
          <label>
            Instagram caption
            <textarea
              rows={3}
              maxLength={1950}
              value={caption}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {src && (
            <small>
              Voice generated with ElevenLabs. This credit is included in your
              post.
            </small>
          )}
        </>
      )}
      {data && (
        <SendReel
          csrf={me.csrfToken}
          data={data}
          refresh={refresh}
          caption={caption.trim() ? finalCaption : ""}
          clip={clip}
        />
      )}
      {!src && (
        <>
          <details>
            <summary>LinkedIn</summary>
            <LinkedInDelivery
              csrf={me.csrfToken}
              caption={caption}
              clip={clip}
            />
          </details>
          <section id="lead-forms">
            {data && (
              <LeadManager
                csrf={me.csrfToken}
                data={data}
                refresh={refresh}
                link={link}
                setLink={setLink}
                disabled={false}
              />
            )}
          </section>
        </>
      )}
    </section>
  );
}
