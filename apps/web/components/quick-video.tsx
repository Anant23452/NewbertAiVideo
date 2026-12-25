"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useWorkspace } from "./workspace";
import { api } from "../lib/api";
import {
  mutate,
  draftTag,
  errorText,
  type Usage,
  type Project,
  type Draft,
  type Job,
} from "../lib/projects";
import { Icon } from "./brand";
import { rememberIdea } from "../lib/templates";
import { useAutoPost } from "./auto-post";
type ClipJob = Job & { stage?: string; outputArtifactId?: string };
type Board = Draft & { approval?: unknown; planningVersionId?: string };
type Claim = {
  id: string;
  sceneId: string;
  text: string;
  sourceIds: string[];
  blocking: boolean;
  status: string;
};
type Source = { id: string; title: string; url: string; excerpt: string };
type Scene = { id: string; title: string; spokenNarration: string };
const reasons: Record<string, string> = {
  PLANNING_DAILY_LIMIT:
    "Today's script allowance has been used. Check Usage for the reset time.",
  RESEARCH_UNAVAILABLE:
    "No usable sources were found. Try a shorter, specific topic.",
  EVIDENCE_UNAVAILABLE:
    "Research could not finish. Try a specific topic with a published source.",
  TEXT_TOO_WIDE:
    "A visual label is too wide. Open the storyboard and shorten the label.",
  TEXT_TOO_TALL:
    "A visual label needs too many lines. Shorten it in the storyboard.",
  SPEECH_NOT_CONFIGURED:
    "Voice generation needs ElevenLabs setup on the server.",
  SPEECH_PROVIDER_UNAVAILABLE:
    "The voice service could not complete narration. Check the project's progress before retrying.",
  PROVIDER_OUTCOME_UNKNOWN:
    "The provider did not confirm this request. Check the project before retrying to avoid using more credits.",
};
export function QuickVideo() {
  const { me } = useWorkspace(),
    csrf = me.csrfToken;
  const [topic, setTopic] = useState(""),
    [language, setLanguage] = useState("English");
  const [project, setProject] = useState(""),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [draft, setDraft] = useState<Board>(),
    [claims, setClaims] = useState<Claim[]>([]),
    [sources, setSources] = useState<Source[]>([]);
  const [voices, setVoices] = useState<
      { name: string; catalogVoiceId: string }[]
    >([]),
    [voice, setVoice] = useState("");
  const [review, setReview] = useState(false),
    [download, setDownload] = useState(""),
    [video, setVideo] = useState(""),
    [step, setStep] = useState(1);
  const [caption,setCaption]=useState("");
  const post=useAutoPost(JSON.stringify([project,voice,draft?.content]),caption.trim()+"\n\nVoice generated with ElevenLabs.",!!draft && !!caption.trim());
  const live = useRef(true),
    lock = useRef(false);
  useEffect(() => {
    live.current = true;
    try {
      const seed = JSON.parse(
        sessionStorage.getItem("newbird-idea") || "null",
      );
      if (seed?.topic) {
        setTopic(seed.topic);
        setLanguage(seed.language === "Hindi" || seed.language === "Hinglish" ? seed.language : "English");
      }
    } catch {}
    return () => {
      live.current = false;
    };
  }, []);
  async function act(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  async function follow(j: ClipJob, production = false) {
    for (let i = 0; ["queued", "running"].includes(j.state); i++) {
      if (i >= 240)
        throw Error(
          "This job is still running. Follow it in your saved project.",
        );
      if (production && /render|checking|compos|encod/.test(j.stage || ""))
        setStep(3);
      setBusy(
        j.state === "queued"
          ? "Waiting for the worker…"
          : production
            ? /render|checking|compos|encod/.test(j.stage || "")
              ? "Rendering and checking the MP4…"
              : "Recording and timing your voiceover…"
            : "Researching your idea and writing scenes…",
      );
      await new Promise((r) => setTimeout(r, 2500));
      if (!live.current) throw Error("View progress in Projects.");
      j = await api<ClipJob>("/api/v1/jobs/" + j.id);
    }
    if (j.state !== "succeeded") {
      const key = j.error?.code || j.pauseReason || j.state;
      throw Error(
        reasons[key] ||
          j.error?.detail ||
          "Job stopped (" + key + "). Open your project for recovery options.",
      );
    }
    return j;
  }
  async function plan() {
    setBusy("Checking your daily allowance.");
    const {resources}=await api<Usage>("/api/v1/usage");
    if(resources.some(r=>r.resource==="planning_requests" && r.remaining===0))
      throw Error("Daily script limit reached. Try again after 05:30 IST or choose Silent Reel.");
    if(resources.some(r=>r.resource==="generation_count" && r.remaining===0))
      throw Error("No processing slots available. Check Projects or choose Silent Reel.");
    setBusy("Saving your idea…");
    setProject("");
    setReview(false);
    setDraft(undefined);
    setStep(1);
    setVideo("");
    setDownload("");
    const p = await mutate<Project>(
      "/api/v1/projects",
      {
        title: topic.trim().slice(0, 75),
        brief: {
          topic: topic.trim(),
          language,
          audience: "curious",
          mode: "guided",
        },
        style: { preset: "standard" },
      },
      csrf,
    );
    setProject(p.id);
    const root = "/api/v1/projects/" + p.id;
    const original = await api<Draft>(root + "/draft");
    const done = await follow(
      await mutate<ClipJob>(
        root + "/jobs",
        { kind: "plan", acknowledgedUsageTerms: true },
        csrf,
        draftTag(original),
      ),
    );
    if (!done.outputArtifactId)
      throw Error("No script returned. Check project progress.");
    await mutate(
      root + "/draft/apply-result",
      { artifactId: done.outputArtifactId },
      csrf,
      draftTag(original),
    );
    const board = await api<Board>(root + "/storyboard");
    if (!board.planningVersionId || !board.content.scenes.length)
      throw Error("No scenes available. Check project progress.");
    const [facts, choices] = await Promise.all([
      api<{ claims: Claim[]; sources: Source[] }>(
        "/api/v1/versions/" + board.planningVersionId + "/evidence",
      ),
      api<{ items: typeof voices }>("/api/v1/voices"),
    ]);
    setClaims(facts.claims.filter((c) => c.blocking));
    setSources(facts.sources);
    setVoices(choices.items);
    setVoice(choices.items[0]?.catalogVoiceId || "");
    setDraft(board);
    setStep(2);
  }
  async function produce() {
    if (!draft || !review || !voice || blocked) return;
    setBusy("Saving your approval…");
    const root = "/api/v1/projects/" + project;
    const chosen = await mutate<Draft>(
      root + "/draft",
      {
        content: {
          ...draft.content,
          voice: { catalogVoiceId: voice, providerConnectionId: null },
        },
      },
      csrf,
      draftTag(draft),
      "PATCH",
    );
    setDraft(chosen);
    await mutate(
      root + "/storyboard/approve",
      {
        reviewedClaimIds: claims.map((c) => c.id),
        acknowledgedVoiceTerms: true,
      },
      csrf,
      draftTag(chosen),
    );
    const j = await mutate<ClipJob>(
      root + "/jobs",
      {
        kind: "produce",
        acknowledgedUsageTerms: true,
        acknowledgedVoiceTerms: true,
        scriptApproved: true,
      },
      csrf,
      draftTag(chosen),
    );
    setReview(false);
    const done = await follow(j, true);
    setStep(3);
    if (!done.outputArtifactId)
      throw Error("Open the project to check the saved output.");
    const link = await mutate<{ url: string }>(
      "/api/v1/artifacts/" + done.outputArtifactId + "/access",
      { purpose: "preview" },
      csrf,
    );
    setVideo(link.url);
    if(post.selected){
      setBusy("Posting to Instagram");
      const response=await fetch(link.url);
      if(!response.ok)throw Error("Video saved. Could not read the MP4 for Instagram.");
      await post.send(await response.blob(),csrf);
    }
    const file = await mutate<{url:string}>("/api/v1/artifacts/"+done.outputArtifactId+"/access",{purpose:"download"},csrf);
    setDownload(file.url);
  }
  const missing = claims.filter(
    (c) => c.status === "unsupported" || !c.sourceIds.length,
  );
  const blocked = missing.length > 0;
  return (
    <div className="quick">
      <div className="page-heading">
        <span className="eyebrow">NEWBIRD SOCIAL AUTOMATION</span>
        <h1>Create a video</h1>
        <p>
          Start with one idea. Review the script once. We’ll handle the voice
          and video together.
        </p>
      </div>
      <nav aria-label="Video format" className="format-switch">
        <span aria-current="page">Narrated video</span>
        <Link href="/app/automation" onClick={()=>{if(topic.trim())rememberIdea(topic,language,"orbit")}}>Silent Reel</Link>
      </nav>
      <ol className="q-steps">
        {["Idea & story", "Voiceover", "Video"].map((s, i) => (
          <li className={step >= i + 1 ? "past" : ""} key={s}>
            <b>{i + 1}</b>
            {s}
          </li>
        ))}
      </ol>
      <section className="panel">
        {!draft ? (
          <>
            <h2>What would you like to explain?</h2>
            <textarea
              aria-label="Video idea"
              placeholder="Why does the sky look blue?"
              rows={4}
              maxLength={1800}
              value={topic}
              disabled={!!busy}
              onChange={(e) => setTopic(e.target.value)}
            />
            <div className="q-examples">
              {[
                "Why is the sky blue?",
                "How do solar panels work?",
                "The spotlight effect",
              ].map((t) => (
                <button
                  className="secondary"
                  key={t}
                  disabled={!!busy}
                  onClick={() => setTopic(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <label>
              Narration language
              <select
                value={language}
                disabled={!!busy}
                onChange={(e) => setLanguage(e.target.value)}
              >
                <option>English</option><option>Hinglish</option>
                <option>Hindi</option>
              </select>
            </label>
            <p className="fine">
              Writing a script uses your planning allowance. Voice credits are
              used only after approval.
            </p>
            <button
              disabled={!!busy || topic.trim().length < 3}
              onClick={() => void act(plan)}
            >
              <Icon name="spark" /> Write my script
            </button>
          </>
        ) : video ? (
          <>
            <h2>Your video is ready</h2>
            <video
              aria-label="Finished video"
              controls
              playsInline
              src={video}
              onError={() =>
                setError(
                  "Playback link expired. Reopen your saved project for a fresh link.",
                )
              }
            />
            <a className="button" href={download || video} download="Newbird.mp4">
              Download MP4
            </a>
            {post.status}
          </>
        ) : (
          <>
            <h2>{topic}</h2>
            {(draft.content.scenes as Scene[]).map((s, i) => (
              <div className="q-scene" key={s.id}>
                <strong>
                  {i + 1}. {s.title}
                </strong>
                <p>{s.spokenNarration}</p>
              </div>
            ))}
            {claims.length > 0 && (
              <>
                <h3>Check the facts</h3>
                {claims.filter((c) => !missing.includes(c)).map((c) => (
                  <details key={c.id}>
                    <summary>{c.text}</summary>
                    {sources
                      .filter((s) => c.sourceIds.includes(s.id))
                      .map((s) => (
                        <p key={s.id}>
                          {s.excerpt}{" "}
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {s.title}
                          </a>
                        </p>
                      ))}
                  </details>
                ))}
              </>
            )}
            {blocked && (
              <div role="alert">
                <strong>These lines need a source before you can record.</strong>
                <ul>
                  {missing.map(c => (
                    <li key={c.id}>
                      Scene {(draft.content.scenes as Scene[]).findIndex(s => s.id === c.sceneId) + 1} · {c.text}
                    </li>
                  ))}
                </ul>
                <p>Try a fresh script using the same topic, or choose Change topic to narrow it down. A new script uses a planning slot. No voice credits have been used.</p>
                <button className="secondary" disabled={!!busy} onClick={() => void act(plan)}>
                  Rewrite from sources
                </button>
              </div>
            )}
            <label>
              ElevenLabs voice
              <select
                value={voice}
                disabled={!!busy}
                onChange={(e) => setVoice(e.target.value)}
              >
                {voices.map((v) => (
                  <option key={v.catalogVoiceId} value={v.catalogVoiceId}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            {!voice && (
              <p role="alert">
                The server needs an ElevenLabs voice. You can still render a
                silent Reel using the tab above.
              </p>
            )}
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={review}
                disabled={!!busy || blocked}
                onChange={(e) => setReview(e.target.checked)}
              />
              I reviewed the script and sources. I approve free-plan ElevenLabs
              credits for this narration and render. Noncommercial use only,
              credit ElevenLabs.
            </label>
            <label>Instagram caption (optional)
              <textarea disabled={!!busy} maxLength={1950} value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Add a caption to enable automatic posting" />
            </label>
            {caption.trim() && <p>Voice generated with ElevenLabs.</p>}
            {post.option(!!busy)}
            <button
              disabled={!!busy || !review || !voice || blocked}
              onClick={() => void act(produce)}
            >
              {post.selected?"Generate and post to Instagram":"Generate voice & video"} <Icon name="arrow" />
            </button>
          </>
        )}
        {busy && (
          <p role="status" className="q-progress">
            {busy}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="q-links">
          {project && (
            <Link href={"/app/projects/" + project}>Saved project</Link>
          )}
          {draft && (
            <Link href={"/app/projects/" + project + "/storyboard"}>
              Edit storyboard
            </Link>
          )}
          {draft && !busy && (
            <button
              className="secondary"
              onClick={() => {
                setDraft(undefined);
                setError("");
                setStep(1);
                setVideo("");
                setProject("");
              }}
            >
              {blocked ? "Change topic" : "Start over"}
            </button>
          )}
        </div>
      </section>
      <div className="q-links">
        <Link href="/app/automation#lead-forms">Lead forms</Link>
      </div>
    </div>
  );
}
