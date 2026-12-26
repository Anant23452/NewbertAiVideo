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
import { Publishing } from "./automation";
import { jobTag } from "../lib/projects";
type ClipJob = Job & {
  kind?: string;
  stage?: string;
  outputArtifactId?: string;
};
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
export function QuickVideo({ savedId = "" }: { savedId?: string }) {
  const { me } = useWorkspace(),
    csrf = me.csrfToken;
  const [topic, setTopic] = useState(""),
    [language, setLanguage] = useState("English");
  const [project, setProject] = useState(savedId),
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
  const [title, setTitle] = useState(""),
    [loading, wait] = useState(!!savedId),
    [pending, setPending] = useState<ClipJob>(),
    [latest, setLatest] = useState("");
  const [reviewIds, ids] = useState<string[]>([]);
  const live = useRef(true),
    lock = useRef(false);
  useEffect(() => {
    live.current = true;
    if (savedId) {
      void act(async () => {
        const root = "/api/v1/projects/" + savedId;
        const [p, d, jobs] = await Promise.all([
          api<Project>(root),
          api<Board>(root + "/storyboard"),
          api<{ items: ClipJob[] }>("/api/v1/jobs?projectId=" + savedId),
        ]);
        setTitle(p.title);
        setTopic(d.content.brief.topic);
        setLanguage(d.content.brief.language);
        if (p.status !== "active") {
          setTitle("");
          throw Error("Restore this project in Edit brief to continue.");
        }
        const job = jobs.items.find(
          (j) => j.kind === "plan" || j.kind === "produce",
        );
        if (d.content.scenes.length) await showStory(d);
        if (job && ["paused", "queued", "running"].includes(job.state)) {
          setPending(job);
          if (job.state !== "paused") await finishJob(job, root, d);
          else
            setError(
              reasons[job.pauseReason || ""] ||
                "Processing paused. Resume or manage this request.",
            );
        } else if (p.latestOutputArtifactId && d.content.scenes.length) {
          await preview(p.latestOutputArtifactId);
        } else if (
          job?.kind === "plan" &&
          job.state === "succeeded" &&
          job.outputArtifactId &&
          job.versionId !== d.planningVersionId
        ) {
          setLatest(job.outputArtifactId);
        }
      }).finally(() => wait(false));
      return () => {
        live.current = false;
      };
    }
    try {
      const seed = JSON.parse(sessionStorage.getItem("newbird-idea") || "null");
      if (seed?.topic) {
        setTopic(seed.topic);
        setLanguage(
          seed.language === "Hindi" || seed.language === "Hinglish"
            ? seed.language
            : "English",
        );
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
        setStep(2);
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
      setPending(j.state === "paused" ? j : undefined);
      setStep(1);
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
    const { resources } = await api<Usage>("/api/v1/usage");
    if (
      resources.some(
        (r) => r.resource === "planning_requests" && r.remaining === 0,
      )
    )
      throw Error("Daily script limit reached. Try again after 05:30 IST.");
    if (
      resources.some(
        (r) => r.resource === "generation_count" && r.remaining === 0,
      )
    )
      throw Error("No processing slots available. Check Projects.");
    setBusy(project ? "Preparing your story…" : "Saving your idea…");

    setReview(false);

    setStep(1);
    setVideo("");
    setDownload("");
    const p = project
      ? { id: project }
      : await mutate<Project>(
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
    if (!project) setTitle(topic.trim().slice(0, 75));
    const root = "/api/v1/projects/" + p.id;
    const original = await api<Draft>(root + "/draft");
    const next = await mutate<ClipJob>(
      root + "/jobs",
      { kind: "plan", acknowledgedUsageTerms: true },
      csrf,
      draftTag(original),
    );
    setLatest("");
    await finishJob(next, root, original);
  }
  async function finishJob(next: ClipJob, root: string, original: Draft) {
    wait(false);
    setPending(next);
    const done = await follow(next, next.kind === "produce");
    setPending(undefined);
    if (next.kind === "produce") {
      if (!done.outputArtifactId)
        throw Error("Check saved videos for the render.");
      return preview(done.outputArtifactId);
    }
    if (!done.outputArtifactId)
      throw Error("No script returned. Check project progress.");
    await mutate(
      root + "/draft/apply-result",
      { artifactId: done.outputArtifactId },
      csrf,
      draftTag(original),
    );
    const board = await api<Board>(root + "/storyboard");
    setLatest("");
    await showStory(board);
  }
  async function showStory(board: Board) {
    if (!board.planningVersionId || !board.content.scenes.length)
      throw Error("No scenes available. Check project progress.");
    const [facts, choices] = await Promise.all([
      api<{ claims: Claim[]; sources: Source[] }>(
        "/api/v1/versions/" + board.planningVersionId + "/evidence",
      ),
      api<{ items: typeof voices }>("/api/v1/voices"),
    ]);
    const relevant = facts.claims.filter((c) =>
      (board.content.scenes as Scene[]).some((s) => s.id === c.sceneId),
    );
    ids(relevant.map((c) => c.id));
    setClaims(relevant.filter((c) => c.blocking));
    setSources(facts.sources);
    setVoices(choices.items);
    setVoice(
      choices.items.find(
        (v) => v.catalogVoiceId === board.content.voice?.catalogVoiceId,
      )?.catalogVoiceId ||
        choices.items[0]?.catalogVoiceId ||
        "",
    );
    setDraft(board);
    setReview(false);
    setStep(1);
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
        reviewedClaimIds: reviewIds,
        reviewedNarration: true,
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
    setStep(2);
    setPending(j);
    const done = await follow(j, true);
    setPending(undefined);
    setStep(3);
    if (!done.outputArtifactId)
      throw Error("Open the project to check the saved output.");
    await preview(done.outputArtifactId);
  }
  async function preview(id: string) {
    setStep(3);
    const link = await mutate<{ url: string }>(
      "/api/v1/artifacts/" + id + "/access",
      { purpose: "preview" },
      csrf,
    );
    setVideo(link.url);
    const file = await mutate<{ url: string }>(
      "/api/v1/artifacts/" + id + "/access",
      { purpose: "download" },
      csrf,
    );
    setDownload(file.url);
  }
  const missing = claims.filter(
    (c) => c.status === "unsupported" || !c.sourceIds.length,
  );
  const blocked = missing.length > 0;
  return (
    <div className="quick">
      <div className="page-heading">
        <Link href="/app/projects">← Projects</Link>
        <h1>{title || "Create a narrated video"}</h1>
        {project && (
          <div className="q-links">
            <Link href={"/app/projects/" + project + "?edit=brief"}>
              Edit brief
            </Link>
            <Link href={"/app/projects/" + project + "/preview"}>
              Saved videos
            </Link>
          </div>
        )}
      </div>
      <ol className="q-steps">
        {["Story", "Voice & video", "Instagram"].map((s, i) => (
          <li className={step >= i + 1 ? "past" : ""} key={s}>
            <b>{i + 1}</b>
            {s}
          </li>
        ))}
      </ol>
      <section className="panel">
        {loading && !busy && !error && <p role="status">Opening project…</p>}
        {busy && (
          <p role="status" className="q-progress">
            {busy}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {pending && !busy && (
          <>
            <p>
              {pending.kind === "produce" ? "Video" : "Story"} · {pending.state}{" "}
              {pending.pauseReason?.replaceAll("_", " ")}
            </p>
            {pending.state !== "paused" && (
              <button onClick={() => location.reload()}>Check progress</button>
            )}
            {pending.state === "paused" && (
              <button
                onClick={() =>
                  void act(async () => {
                    const root = "/api/v1/projects/" + project;
                    const d = await api<Draft>(root + "/draft");
                    const j = await mutate<ClipJob>(
                      "/api/v1/jobs/" + pending.id + "/resume",
                      {},
                      csrf,
                      jobTag(pending),
                    );
                    await finishJob(
                      { ...pending, ...j, state: "queued" },
                      root,
                      d,
                    );
                  })
                }
              >
                Resume {pending.kind === "produce" ? "video" : "story"}
              </button>
            )}
            <Link href={"/app/projects/" + project + "?edit=brief"}>
              Manage request
            </Link>
          </>
        )}
        {loading || pending || (!title && savedId) ? null : !draft ? (
          <>
            {project ? (
              <>
                <h2>Your idea · {language}</h2>
                <details>
                  <summary>Read brief</summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>{topic}</p>
                </details>
                {latest && (
                  <button
                    className="secondary"
                    disabled={!!busy}
                    onClick={() =>
                      void act(async () => {
                        const root = "/api/v1/projects/" + project;
                        const original = await api<Draft>(root + "/draft");
                        await finishJob(
                          {
                            state: "succeeded",
                            kind: "plan",
                            outputArtifactId: latest,
                          } as ClipJob,
                          root,
                          original,
                        );
                      })
                    }
                  >
                    Load previous story
                  </button>
                )}
              </>
            ) : (
              <>
                <h2>What would you like to explain?</h2>
                <textarea
                  aria-label="Video idea"
                  placeholder="Why does the sky look blue?"
                  rows={4}
                  maxLength={1000}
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
                    <option>English</option>
                    <option>Hinglish</option>
                    <option>Hindi</option>
                  </select>
                </label>
              </>
            )}
            <p className="fine">
              Writing a script uses your planning allowance. Voice credits are
              used only after approval.
            </p>
            <button
              disabled={!!busy || topic.trim().length < 3}
              onClick={() => void act(plan)}
            >
              <Icon name="spark" /> Generate story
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
            <a
              className="button"
              href={download || video}
              download="Newbird.mp4"
            >
              Download MP4
            </a>
            <button
              className="secondary"
              onClick={() => {
                setVideo("");
                setStep(1);
                setReview(false);
              }}
            >
              Edit story
            </button>
            <Publishing src={video} title={title || topic.slice(0, 75)} />
          </>
        ) : (
          <>
            {latest && (
              <button
                disabled={!!busy}
                onClick={() =>
                  void act(async () => {
                    await finishJob(
                      {
                        state: "succeeded",
                        kind: "plan",
                        outputArtifactId: latest,
                      } as ClipJob,
                      "/api/v1/projects/" + project,
                      draft,
                    );
                  })
                }
              >
                Use newly generated story
              </button>
            )}
            <h2>Edit your story</h2>
            <p>
              Change any line below. Your edits are saved when you generate the
              video.
            </p>
            <a href="#generate-video">Go to Generate video ↓</a>
            {(draft.content.scenes as Scene[]).map((s, i) => (
              <div className="q-scene" key={s.id}>
                <strong>
                  {i + 1}. {s.title}
                </strong>
                <textarea
                  aria-label={"Scene " + (i + 1) + " narration"}
                  rows={4}
                  maxLength={2000}
                  value={s.spokenNarration}
                  disabled={!!busy}
                  onChange={(e) => {
                    const value = e.target.value;
                    setReview(false);
                    setDraft({
                      ...draft,
                      content: {
                        ...draft.content,
                        captionOverrides: draft.content.captionOverrides.filter(
                          (o: any) => o.sceneId !== s.id,
                        ),
                        scenes: draft.content.scenes.map((scene: any, index) =>
                          index !== i
                            ? scene
                            : {
                                ...scene,
                                spokenNarration: value,
                                displayNarration: value,
                                textMappings: [],
                                cues: scene.cues.map((cue: any) => ({
                                  ...cue,
                                  spokenSpan: {
                                    start: 0,
                                    end: [...value].length,
                                  },
                                })),
                              },
                        ),
                      },
                    });
                  }}
                />
              </div>
            ))}
            {claims.length > 0 && (
              <>
                <h3>Check the facts</h3>
                {claims
                  .filter((c) => !missing.includes(c))
                  .map((c) => (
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
                <strong>
                  These lines need a source before you can record.
                </strong>
                <ul>
                  {missing.map((c) => (
                    <li key={c.id}>
                      Scene{" "}
                      {(draft.content.scenes as Scene[]).findIndex(
                        (s) => s.id === c.sceneId,
                      ) + 1}{" "}
                      · {c.text}
                    </li>
                  ))}
                </ul>
                <p>
                  Try a fresh script using the same topic, or choose Change
                  topic to narrow it down. A new script uses a planning slot. No
                  voice credits have been used.
                </p>
                <button
                  className="secondary"
                  disabled={!!busy}
                  onClick={() => void act(plan)}
                >
                  Rewrite from sources
                </button>
              </div>
            )}
            {!blocked && !latest && (
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => {
                  if (
                    confirm(
                      "Replace the current story with a new one? This uses one story request.",
                    )
                  )
                    void act(plan);
                }}
              >
                Regenerate story
              </button>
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
                Voice unavailable. Configure ElevenLabs before generating a
                video.
              </p>
            )}
            <label id="generate-video" className="checkbox-label">
              <input
                type="checkbox"
                checked={review}
                disabled={!!busy || blocked}
                onChange={(e) => setReview(e.target.checked)}
              />
              I checked the story, including my edits, against the sources. I
              approve free-plan ElevenLabs credits for this narration and
              render. Noncommercial use only, credit ElevenLabs.
            </label>
            <button
              disabled={
                !!busy ||
                !review ||
                !voice ||
                blocked ||
                (draft.content.scenes as Scene[]).some(
                  (s) => !s.spokenNarration.trim(),
                )
              }
              onClick={() => void act(produce)}
            >
              Generate video with voice <Icon name="arrow" />
            </button>
          </>
        )}
        {draft && !busy && !video && (
          <div className="q-links">
            <Link href={"/app/projects/" + project + "/storyboard"}>
              Scene settings
            </Link>
          </div>
        )}
      </section>
      <div className="q-links">
        <Link href="/app/automation">Upload a narrated MP4 for Instagram</Link>
      </div>
    </div>
  );
}
