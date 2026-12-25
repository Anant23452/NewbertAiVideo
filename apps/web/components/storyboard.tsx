"use client";
import { rememberIdea } from "../lib/templates";
import { ProductionPanel } from "./production";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "../lib/api";
import {
  mutate,
  draftTag,
  errorText,
  type Draft,
  type Page,
} from "../lib/projects";
import { useWorkspace } from "./workspace";
export function Discussion({
  projectId,
  etag,
  disabled,
  onSent,
}: {
  projectId: string;
  etag: string;
  disabled: boolean;
  onSent: () => void;
}) {
  const { me } = useWorkspace();
  const [messages, setMessages] = useState<any[]>([]),
    [text, setText] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const d = await api<Page<any>>(
        "/api/v1/projects/" + projectId + "/messages?limit=20",
      );
      setMessages(d.items.slice().reverse());
    } catch (e) {
      setError(errorText(e));
    }
  }, [projectId]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 4000);
    return () => clearInterval(timer);
  }, [load]);
  return (
    <section className="panel discussion">
      <h3>Explore the idea</h3>
      <p className="fine">
        Optional: discuss an angle before generating a storyboard. Each question
        uses one processing slot and one capped Gemini request.
      </p>
      <div className="discussion-messages" aria-live="polite">
        {messages.map((m) => (
          <article key={m.id} className={"discussion-" + m.role}>
            <span className="tag">
              {m.role === "user" ? "YOU" : "IDEA ASSISTANT"}
            </span>
            <p>{m.content}</p>
          </article>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await mutate(
              "/api/v1/projects/" + projectId + "/messages",
              { content: text },
              me.csrfToken,
              etag,
            );
            setText("");
            await load();
            onSent();
          } catch (e) {
            setError(errorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Ask about your topic
          <textarea
            required
            maxLength={4000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Which angle would make this clear for college students?"
          />
        </label>
        {error && (
          <p className="message error" role="alert">
            {error}
          </p>
        )}
        <button className="secondary" disabled={disabled || busy}>
          {busy ? "Sending…" : "Discuss idea"}
        </button>
      </form>
    </section>
  );
}
export function Storyboard({ projectId }: { projectId: string }) {
  const { me } = useWorkspace();
  const prefix = "/api/v1/projects/" + projectId;
  const [saved, setSaved] = useState<any>(null),
    [content, setContent] = useState<any>(null),
    [jobs, setJobs] = useState<any[]>([]),
    [voices, setVoices] = useState<any[]>([]),
    [evidence, setEvidence] = useState<any>({ sources: [], claims: [] }),
    [reviewed, setReviewed] = useState<string[]>([]),
    [terms, setTerms] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    const [d, j, v] = await Promise.all([
      api<any>(prefix + "/storyboard"),
      api<Page<any>>("/api/v1/jobs?projectId=" + projectId),
      api<Page<any>>("/api/v1/voices"),
    ]);
    setSaved(d);
    setContent(d.content);
    setJobs(j.items);
    setVoices(v.items);
    setReviewed(d.approval?.reviewed_claim_ids || []);
    setTerms(!!d.approval);
    if (d.planningVersionId) {
      const e = await api<any>(
        "/api/v1/versions/" + d.planningVersionId + "/evidence",
      );
      const ids = new Set(d.content.scenes.map((s: any) => s.id));
      setEvidence({
        ...e,
        claims: e.claims.filter((c: any) => ids.has(c.sceneId)),
      });
    } else setEvidence({ sources: [], claims: [] });
  }, [prefix, projectId]);
  useEffect(() => {
    void load().catch((e) => setError(errorText(e)));
  }, [load]);
  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const dirty =
    saved && JSON.stringify(content) !== JSON.stringify(saved.content);
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", handler);
    return () => removeEventListener("beforeunload", handler);
  }, [dirty]);
  function updateScene(index: number, field: string, value: unknown) {
    setContent((old: any) => ({
      ...old,
      ...(field === "spokenNarration"
        ? {
            captionOverrides: old.captionOverrides.filter(
              (o: any) => o.sceneId !== old.scenes[index].id,
            ),
          }
        : {}),
      scenes: old.scenes.map((s: any, i: number) =>
        i !== index
          ? s
          : {
              ...s,
              [field]: value,
              ...(field === "spokenNarration"
                ? { displayNarration: value, textMappings: [] }
                : {}),
            },
      ),
    }));
  }
  if (!saved || !content)
    return (
      <>
        <p role={error ? "alert" : "status"}>
          {error || "Loading storyboard…"}
        </p>
        <button
          onClick={() => void load().catch((e) => setError(errorText(e)))}
        >
          Retry
        </button>
      </>
    );
  const plan = jobs.find(j => j.kind === "plan");
  const paused = plan?.state === "paused";
  const limited = paused && plan.pauseReason === "PLANNING_DAILY_LIMIT";
  const completed = jobs.find(
    (j) => j.kind === "plan" && j.state === "succeeded" && j.outputArtifactId,
  );
  return (
    <>
      <Link href={"/app/projects/" + projectId}>← Project brief</Link>
      <div className="page-heading">
        <span className="eyebrow">SHAPE THE EXPLANATION</span>
        <h1>Storyboard review</h1>
        <p className="muted">
          Read the narration. Review sources. Choose your visual rhythm.
        </p>
      </div>
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="message success">
          {notice}
        </p>
      )}
      {content.scenes.length > 0 && !saved.approval && (
        <p className="message">Read the scenes, choose a voice and check each factual source.
          {" "}<a href="#approve-script">Go to storyboard approval</a>
        </p>
      )}
      <div className="story-actions">
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (!dirty || confirm("Discard unsaved storyboard changes?"))
              void act(load);
          }}
        >
          Refresh saved storyboard
        </button>
        {completed && (
          <button
            disabled={busy || dirty}
            onClick={() =>
              void act(async () => {
                await mutate(
                  prefix + "/draft/apply-result",
                  { artifactId: completed.outputArtifactId },
                  me.csrfToken,
                  draftTag(saved),
                );
                await load();
                setNotice(
                  "Generated storyboard applied to the editable draft.",
                );
              })
            }
          >
            Use generated storyboard
          </button>
        )}
      </div>
      {!content.scenes.length ? (
        <section className="empty-state panel">
          <h2>{completed ? "Your script is ready to load" : limited ? "Daily script limit reached" : paused ? "Planning paused" : plan?.state === "running" || plan?.state === "queued" ? "Writing your storyboard" : "Create a script first"}</h2>
          <p>{completed ? "Select Use generated storyboard above to load the saved scenes. No new script credits are needed." :
            limited ? "Brainstorming and scripts share a daily budget. After 05:30 India time (00:00 UTC), open your project and resume the existing request. No narration has been started." :
            paused ? "Open the project to review the paused request before trying again." :
            plan ? "Check processing requests in your project. Refresh this page after planning succeeds." :
            "Open the project and choose Generate storyboard. Once it finishes, return here to review and approve the scenes."}</p>
          <div className="story-actions">
            <Link className="button" href={"/app/projects/" + projectId}>Open project</Link>
            <Link className="secondary" href="/app/automation" onClick={() => rememberIdea(content.brief.topic, content.brief.language, "orbit")}>Make a silent Reel now</Link>
          </div>
        </section>
      ) : (
        <div className="storyboard-layout">
          <div>
            {content.scenes.map((scene: any, index: number) => (
              <section className="panel scene-editor" key={scene.id}>
                <span className="tag">SCENE {index + 1}</span>
                <div
                  className={"controlled-preview visual-" + scene.component}
                  aria-label={scene.component + " scene preview"}
                >
                  {scene.objects.map((o: any) => (
                    <span
                      key={o.id}
                      style={{ borderColor: o.parameters.color || "#A18BFF" }}
                    >
                      {o.label || o.type}
                    </span>
                  ))}
                </div>
                <label>
                  Scene {index + 1} title
                  <input
                    required
                    maxLength={120}
                    value={scene.title}
                    onChange={(e) =>
                      updateScene(index, "title", e.target.value)
                    }
                  />
                </label>
                <label>
                  Scene {index + 1} narration
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={scene.spokenNarration}
                    onChange={(e) =>
                      updateScene(index, "spokenNarration", e.target.value)
                    }
                  />
                </label>
                <label>
                  Scene {index + 1} caption presentation
                  <textarea
                    rows={2}
                    maxLength={200}
                    value={
                      content.captionOverrides.find(
                        (o: any) => o.sceneId === scene.id,
                      )?.displayText ?? scene.displayNarration
                    }
                    onChange={(e) => {
                      const text = e.target.value;
                      setContent((c: any) => ({
                        ...c,
                        captionOverrides: [
                          ...c.captionOverrides.filter(
                            (o: any) => o.sceneId !== scene.id,
                          ),
                          ...(text === scene.displayNarration
                            ? []
                            : [
                                {
                                  sceneId: scene.id,
                                  spokenSpan: {
                                    start: 0,
                                    end: [...scene.spokenNarration].length,
                                  },
                                  displayText: text,
                                },
                              ]),
                        ],
                      }));
                    }}
                  />
                </label>
                <p className="fine">
                  Caption-only changes support punctuation and capitalization.
                  Keep the same words and spacing between words; change
                  narration for wording or pronunciation.
                </p>
                <p className="fine">
                  Narration edits require a fresh evidence plan before approval.
                  No audio timing is claimed in this preview.
                </p>
                <label>
                  Scene {index + 1} visual
                  <select
                    value={scene.component}
                    onChange={(e) =>
                      updateScene(index, "component", e.target.value)
                    }
                  >
                    {[
                      "typography",
                      "diagram",
                      "flow",
                      "timeline",
                      "comparison",
                      "relationship",
                      "steps",
                    ].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                {scene.objects.map((o: any, n: number) => (
                  <label key={o.id}>
                    Visual label {n + 1}
                    <input
                      maxLength={100}
                      value={o.label || ""}
                      onChange={(e) =>
                        updateScene(
                          index,
                          "objects",
                          scene.objects.map((item: any) =>
                            item.id === o.id
                              ? { ...item, label: e.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </label>
                ))}
              </section>
            ))}
          </div>
          <aside>
            <section className="panel">
              <h3>Voice & style</h3>
              <label>
                Voice
                <select
                  aria-label="Voice"
                  value={content.voice?.catalogVoiceId || ""}
                  onChange={(e) =>
                    setContent({
                      ...content,
                      voice: e.target.value
                        ? {
                            catalogVoiceId: e.target.value,
                            providerConnectionId: null,
                          }
                        : null,
                    })
                  }
                >
                  <option value="">Choose a voice</option>
                  {voices.map((v) => (
                    <option key={v.catalogVoiceId} value={v.catalogVoiceId}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <p className="fine">
                Selection only. Speech generation and voice-quality checks
                arrive next. Commercial use permission is unknown; attribution
                may be required.
              </p>
              <a
                href="https://elevenlabs.io/terms-of-use"
                target="_blank"
                rel="noreferrer"
              >
                Read voice provider terms ↗
              </a>
              <label>
                Motion style
                <select
                  aria-label="Motion style"
                  value={content.style.preset}
                  onChange={(e) =>
                    setContent({
                      ...content,
                      style: { ...content.style, preset: e.target.value },
                    })
                  }
                >
                  <option value="black_glow">Black glow</option>
                  <option value="standard">Standard</option>
                  <option value="dark_light">Dark & light scenes</option>
                </select>
              </label>
              <label>
                Accent color
                <input
                  type="color"
                  value={content.style.accentColor || "#A18BFF"}
                  onChange={(e) =>
                    setContent({
                      ...content,
                      style: { ...content.style, accentColor: e.target.value },
                    })
                  }
                />
              </label>
              <section className="pronunciation-editor">
                <h3>Pronunciation</h3>
                <p className="fine">
                  Keep caption spelling while changing how a name or
                  abbreviation is spoken. Save and re-approve changes.
                </p>
                {content.pronunciationOverrides.map((o: any, i: number) => (
                  <div key={i}>
                    <label>
                      Display text
                      <input
                        maxLength={200}
                        value={o.displayText}
                        onChange={(e) =>
                          setContent({
                            ...content,
                            pronunciationOverrides:
                              content.pronunciationOverrides.map(
                                (x: any, n: number) =>
                                  n === i
                                    ? { ...x, displayText: e.target.value }
                                    : x,
                              ),
                          })
                        }
                      />
                    </label>
                    <label>
                      Spoken form
                      <input
                        maxLength={200}
                        value={o.spokenText}
                        onChange={(e) =>
                          setContent({
                            ...content,
                            pronunciationOverrides:
                              content.pronunciationOverrides.map(
                                (x: any, n: number) =>
                                  n === i
                                    ? { ...x, spokenText: e.target.value }
                                    : x,
                              ),
                          })
                        }
                      />
                    </label>
                    <button
                      className="secondary small"
                      onClick={() =>
                        setContent({
                          ...content,
                          pronunciationOverrides:
                            content.pronunciationOverrides.filter(
                              (_: any, n: number) => n !== i,
                            ),
                        })
                      }
                    >
                      Remove pronunciation
                    </button>
                  </div>
                ))}
                <button
                  className="secondary small"
                  disabled={content.pronunciationOverrides.length >= 10}
                  onClick={() =>
                    setContent({
                      ...content,
                      pronunciationOverrides: [
                        ...content.pronunciationOverrides,
                        { displayText: "", spokenText: "" },
                      ],
                    })
                  }
                >
                  Add pronunciation override
                </button>
              </section>
              <button
                className="full"
                disabled={busy || !dirty}
                onClick={() =>
                  void act(async () => {
                    await mutate<Draft>(
                      prefix + "/draft",
                      { content },
                      me.csrfToken,
                      draftTag(saved),
                      "PATCH",
                    );
                    await load();
                    setNotice(
                      "Storyboard saved. Earlier approval no longer applies.",
                    );
                  })
                }
              >
                Save storyboard
              </button>
            </section>
            <section className="panel evidence-panel">
              <h3>Evidence review</h3>
              <p className="fine">
                Retrieved excerpts are starting points, not verified fact
                checks. Unsupported factual claims block approval. Automatic
                mode keeps these checks.
              </p>
              {evidence.claims.map((claim: any) => (
                <article key={claim.id}>
                  <span className="tag">
                    {claim.classification} · {claim.status.replaceAll("_", " ")}
                  </span>
                  <p>{claim.text}</p>
                  {claim.sourceIds.map((sid: string) => {
                    const s = evidence.sources.find((s: any) => s.id === sid);
                    return s ? (
                      <details key={sid}>
                        <summary>{s.title}</summary>
                        <p>{s.excerpt}</p>
                        <a href={s.url} target="_blank" rel="noreferrer">
                          Read source ↗
                        </a>
                      </details>
                    ) : null;
                  })}
                  {claim.blocking && claim.status !== "unsupported" && (
                    <label className="checkbox-label">
                      <input
                        type="checkbox"
                        checked={reviewed.includes(claim.id)}
                        onChange={(e) =>
                          setReviewed((old) =>
                            e.target.checked
                              ? [...old, claim.id]
                              : old.filter((id) => id !== claim.id),
                          )
                        }
                      />
                      I checked that this source supports the explanation.
                    </label>
                  )}
                </article>
              ))}
              <p className="fine">
                Wikipedia excerpts: attribution via linked article, CC BY-SA.
                Review interpretation and examples separately.
              </p>
            </section>
            <section id="approve-script" className="panel approval-panel">
              <h3>
                {saved.approval && !dirty
                  ? "Approved snapshot"
                  : "Approve this draft"}
              </h3>
              <p className="fine">
                Approval binds the saved revision, narration, visuals and voice.
                Any later edit requires approval again.
              </p>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => setTerms(e.target.checked)}
                />
                I reviewed the storyboard and provider usage terms. Approval
                uses guided review when facts need confirmation.
              </label>
              <button
                className="full"
                disabled={
                  busy || dirty || !terms || !content.voice || !!saved.approval
                }
                onClick={() =>
                  void act(async () => {
                    const needsReview = evidence.claims.some(
                      (c: any) => c.blocking && c.status !== "supported",
                    );
                    if (
                      evidence.claims.some(
                        (c: any) => c.blocking && c.status === "unsupported",
                      )
                    )
                      throw Error(
                        "A claim lacks a source. Generate a fresh evidence plan.",
                      );
                    if (
                      evidence.claims.some(
                        (c: any) =>
                          c.blocking &&
                          c.status !== "supported" &&
                          !reviewed.includes(c.id),
                      )
                    )
                      throw Error(
                        "Review factual source support before approval.",
                      );
                    let revision = saved;
                    if (
                      needsReview &&
                      saved.content.brief.mode === "automatic"
                    ) {
                      revision = await mutate<Draft>(
                        prefix + "/draft",
                        {
                          content: {
                            ...saved.content,
                            brief: { ...saved.content.brief, mode: "guided" },
                          },
                        },
                        me.csrfToken,
                        draftTag(saved),
                        "PATCH",
                      );
                      setSaved({ ...saved, ...revision });
                      setContent(revision.content);
                    }
                    await mutate(
                      prefix + "/storyboard/approve",
                      {
                        reviewedClaimIds: reviewed,
                        acknowledgedVoiceTerms: terms,
                      },
                      me.csrfToken,
                      draftTag(revision),
                    );
                    await load();
                    setNotice(
                      "Approved. Continue below to generate voice and video.",
                    );
                  })
                }
              >
                Approve storyboard
              </button>
              {dirty && (
                <p className="fine">Save your edits before approval.</p>
              )}
            </section>
          </aside>
        </div>
      )}
      {content.scenes.length > 0 && (saved.approval || saved.content.brief.mode === "automatic") &&
        <ProductionPanel projectId={projectId} saved={saved} dirty={!!dirty} />}
    </>
  );
}
