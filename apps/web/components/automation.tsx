"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useWorkspace } from "./workspace";
import { Icon } from "./brand";
import { api } from "../lib/api";
import { useAutoPost } from "./auto-post";
import {
  mutate,
  draftTag,
  type Draft,
  type Project,
  type Page,
  type Job,
  errorText,
} from "../lib/projects";
import {
  templates,
  artwork,
  findTemplate,
  rememberIdea,
} from "../lib/templates";
import {
  type Reel,
  plan,
  composition,
  captionFor,
  recordReel,
  loadArt,
  SECONDS,
} from "../lib/reel";
import {
  LeadManager,
  SendReel,
  LinkedInDelivery,
  type Social,
} from "./campaigns";
import { ChannelLogo } from "./connections";

export function WorkspaceAutomation() {
  const { me } = useWorkspace();
  return <Automation csrf={me.csrfToken} />;
}
type Download = { file: File; url: string };
function signupText(platform: string, language: string) {
  const bio = platform === "Instagram";
  if (language === "Hindi")
    return bio
      ? "साइन अप करने के लिए बायो में दिए लिंक पर जाएँ।"
      : "साइन अप करने के लिए पोस्ट में दिए लिंक पर जाएँ।";
  return bio
    ? "Sign up using the link in bio."
    : "Sign up with the link in this post.";
}
export function Automation({ csrf }: { csrf?: string }) {
  const [topic, topicSet] = useState(templates[0].topic),
    [lang, langSet] = useState("English");
  const [reel, setReel] = useState(() => plan("", "English", "orbit")),
    [pos, setPos] = useState(0);
  const [channel, setChannel] = useState("Instagram"),
    [link, setLink] = useState(""),
    [edit, editCaption] = useState<string | null>(null);
  const originalAction = useRef("");
  const [file, saveFile] = useState<Download | null>(null),
    [progress, setProgress] = useState<number | null>(null);
  const [message, report] = useState(""),
    [error, warn] = useState(""),
    [ready, setReady] = useState(false),
    [consent, confirm] = useState(false),
    [waiting, wait] = useState(false);
  const [project, setProject] = useState(""),
    [source, setSource] = useState<Project[]>([]),
    [social, loadSocial] = useState<Social | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null),
    draw = useRef<((sec: number) => void) | null>(null),
    aborter = useRef<AbortController | null>(null);
  const running = progress !== null;
  const caption = edit ?? captionFor(reel, channel, link);
  const post=useAutoPost(JSON.stringify(reel),caption,!!csrf && channel==="Instagram");
  function choose(next: Reel) {
    setReady(false);
    setReel(next);
    saveFile(null);
    editCaption(null);
    report("");
    warn("");
    setPos(0);
  }
  function changeIdea(text: string, language = lang, style = reel.design) {
    setJob(null);
    setProject("");
    confirm(false);
    topicSet(text);
    langSet(language);
    const next = plan(text, language, style);
    originalAction.current = next.action;
    if (link) next.action = signupText(channel, language);
    choose(next);
    try {
      rememberIdea(text, language, style);
    } catch {}
  }
  useEffect(() => {
    try {
      if (new URL(location.href).searchParams.get("channel") === "linkedin")
        setChannel("LinkedIn");
      const seed = JSON.parse(
        sessionStorage.getItem("newbird-idea") || "null",
      );
      if (seed?.topic)
        changeIdea(
          seed.topic,
          seed.language === "Hindi" || seed.language === "Hinglish" ? seed.language : "English",
          findTemplate(seed.design).id,
        );
    } catch {}
    return () => aborter.current?.abort();
  }, []);
  useEffect(() => {
    let disposed = false;
    draw.current = null;
    loadArt(reel.design)
      .then((art) => {
        if (disposed || !canvas.current) return;
        draw.current = composition(canvas.current, reel, art);
        draw.current(0.95);
        setReady(true);
      })
      .catch(() => {
        if (!disposed)
          warn(
            "This preview could not load. Try shorter text or another template.",
          );
      });
    return () => {
      disposed = true;
    };
  }, [reel]);
  useEffect(() => {
    if (ready && !running) draw.current?.(pos * 4 + 0.95);
  }, [pos, ready, running]);
  useEffect(
    () => () => {
      if (file) URL.revokeObjectURL(file.url);
    },
    [file],
  );
  useEffect(() => {
    if (!csrf) return;
    void api<Page<Project>>("/api/v1/projects?status=active&limit=20")
      .then((x) => setSource(x.items))
      .catch((e) => warn(errorText(e)));
  }, [csrf]);
  async function refresh() {
    try {
      loadSocial(await api<Social>("/api/v1/social"));
    } catch (e) {
      warn("Social tools unavailable. " + errorText(e));
    }
  }
  useEffect(() => {
    if (!csrf) return;
    const check = () => void refresh();
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [csrf]);
  const pending = social?.deliveries.some((d) =>
    ["starting", "processing", "publishing"].includes(d.state),
  );
  useEffect(() => {
    if (!job || !["running", "queued"].includes(job.state)) return;
    let active = true;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const next = await api<Job>("/api/v1/jobs/" + job.id);
        if (active) setJob(next);
      } catch {
        if (active)
          warn(
            "Could not check the script yet. Open project progress for details.",
          );
      }
    }, 4500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [job]);
  useEffect(() => {
    if (pending) {
      const task = setInterval(() => void refresh(), 12000);
      return () => clearInterval(task);
    }
  }, [pending]);
  async function render() {
    if (!canvas.current || !draw.current || running) return;
    const controller = new AbortController();
    aborter.current = controller;
    setProgress(0);
    saveFile(null);
    warn("");
    report("");
    try {
      const clip = await recordReel(
        canvas.current,
        draw.current,
        setProgress,
        controller.signal,
      );
      saveFile({ file: clip, url: URL.createObjectURL(clip) });
      if(post.selected && csrf){
        await post.send(clip,csrf);
        await refresh();
        return;
      }
      report(
        "Video ready. Play it back and check your caption before sharing.",
      );
    } catch (e) {
      warn(errorText(e));
    } finally {
      setProgress(null);
      aborter.current = null;
    }
  }
  async function ai() {
    if (!csrf || !consent || !topic.trim() || waiting) return;
    wait(true);
    warn("");
    setProject("");
    let path = "";
    try {
      const row = await mutate<Project>(
        "/api/v1/projects",
        {
          title: topic.trim().slice(0, 75),
          brief: {
            topic: topic.trim(),
            language: lang,
            audience: "curious",
            mode: "guided",
          },
          style: { preset: "standard" },
        },
        csrf,
      );
      path = "/api/v1/projects/" + row.id;
      setProject(row.id);
      const saved = await api<Draft>(path + "/draft");
      setJob(
        await mutate<Job>(
          path + "/jobs",
          { kind: "plan", acknowledgedUsageTerms: true },
          csrf,
          draftTag(saved),
        ),
      );
      confirm(false);
      report("Follow the project to review sources and approve narration.");
      setSource((old) => [row, ...old]);
    } catch (e) {
      warn(
        (path ? "Project saved. Continue from its draft. " : "") + errorText(e),
      );
    } finally {
      wait(false);
    }
  }
  async function loadDraft(id: string) {
    if (!id || running) return;
    wait(true);
    try {
      const { content } = await api<Draft>("/api/v1/projects/" + id + "/draft");
      const scenes = content.scenes as { spokenNarration: string }[];
      if (!scenes[0]?.spokenNarration)
        throw Error(
          "There is no applied script yet. Check the project’s planning status.",
        );
      const first = scenes[0].spokenNarration,
        next = scenes[1]?.spokenNarration || first;
      topicSet(content.brief.topic);
      langSet(content.brief.language);
      setProject(id);
      setJob(null);
      choose({ ...reel, hook: first.slice(0, 82), story: next.slice(0, 160) });
      report(
        "Imported excerpts from the first two scenes. Review the cuts and claims against the original.",
      );
    } catch (e) {
      warn(errorText(e));
    } finally {
      wait(false);
    }
  }
  async function share() {
    if (!file) return;
    if (!navigator.canShare?.({ files: [file.file] })) {
      report(
        "File sharing isn’t available here. Download the video and copy the caption instead.",
      );
      return;
    }
    try {
      await navigator.share({ files: [file.file], text: caption });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        warn(
          "Your device couldn’t share this format. Download the file instead.",
        );
    }
  }
  return (
    <div className="campaign">
      <div className="page-heading">
        <span className="nb-kicker">
          <Icon name="bolt" size={16} /> Social automation
        </span>
        <h1>Create a video</h1>
        <nav aria-label="Video format" className="format-switch">
          <Link href="/app/create" onClick={()=>rememberIdea(topic,lang,reel.design)}>Narrated video</Link>
          <span aria-current="page">Silent Reel</span>
        </nav>
        <p>
          Shape three scenes, render a vertical video and prepare a post for
          your audience.
        </p>
        <Link
          href={csrf ? "/app/publishing" : "/connect"}
          className="accounts-link"
          target="_blank"
          rel="noopener noreferrer"
        >
          <ChannelLogo network="instagram" />
          <ChannelLogo network="linkedin" />
          Connect Instagram &amp; LinkedIn <Icon name="upRight" size={16} />
        </Link>
      </div>
      <div className="editor-grid">
        <div className="controls">
          <fieldset disabled={running || waiting} className="panel">
            <h2>
              <span>1</span> Your brief
            </h2>
            <label>
              Video idea
              <textarea
                rows={3}
                value={topic}
                maxLength={2000}
                placeholder="What are you sharing? Add one key point."
                onChange={(e) => changeIdea(e.target.value)}
              />
            </label>
            <div className="two">
              <label>
                Language
                <select
                  value={lang}
                  onChange={(e) => changeIdea(topic, e.target.value)}
                >
                  <option>English</option><option>Hinglish</option>
                  <option>Hindi</option>
                </select>
              </label>
              <label>
                Platform
                <select
                  value={channel}
                  onChange={(e) => {
                    if (link && reel.action === signupText(channel, lang))
                      choose({
                        ...reel,
                        action: signupText(e.target.value, lang),
                      });
                    setChannel(e.target.value);
                    editCaption(null);
                  }}
                >
                  <option>Instagram</option>
                  <option>YouTube</option>
                  <option>LinkedIn</option>
                </select>
              </label>
            </div>
            <label>Visual style</label>
            <div className="styles">
              {templates.map((t) => (
                <button
                  key={t.id}
                  title={t.title}
                  aria-label={t.title}
                  aria-pressed={t.id === reel.design}
                  onClick={() => choose({ ...reel, design: t.id })}
                >
                  <img alt="" src={artwork(t.id)} />
                </button>
              ))}
            </div>
            <details>
              <summary>
                <span>
                  <Icon name="spark" size={17} /> AI script &amp; narration
                </span>
                <Icon name="down" size={17} />
              </summary>
              <p>
                The quick editor uses templates and your text. For a researched
                script and AI narration, use the private studio.
              </p>
              {!csrf ? (
                <Link
                  className="button secondary"
                  href="/app/automation"
                  onClick={() => rememberIdea(topic, lang, reel.design)}
                >
                  Continue in AI studio <Icon name="arrow" size={17} />
                </Link>
              ) : (
                <>
                  <label className="ack">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => confirm(e.target.checked)}
                    />
                    Send this topic to Wikipedia and Gemini. This uses a
                    planning slot and provider quotas may apply.
                  </label>
                  <button
                    onClick={() => void ai()}
                    disabled={
                      !consent ||
                      topic.trim().length < 3 ||
                      waiting ||
                      !!project
                    }
                  >
                    Create project &amp; queue script
                  </button>
                  {source.length > 0 && (
                    <label>
                      Use a saved storyboard
                      <select
                        defaultValue=""
                        onChange={(e) => {
                          void loadDraft(e.target.value);
                          e.target.value = "";
                        }}
                      >
                        <option value="">Choose a project</option>
                        {source.map((s) => (
                          <option value={s.id} key={s.id}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}
            </details>
            {job && (
              <p role="status">
                Script {job.state}. {job.error?.detail || job.pauseReason || ""}
              </p>
            )}
            {job?.state === "succeeded" && (
              <button
                className="secondary"
                onClick={() => void loadDraft(project)}
              >
                Use script in this reel
              </button>
            )}
            {project && (
              <Link className="inline-action" href={"/app/projects/" + project}>
                Review project progress →
              </Link>
            )}
          </fieldset>
          <fieldset className="panel" disabled={running || waiting}>
            <h2>
              <span>2</span> Edit the reel
            </h2>
            <p className="fine">
              Each scene lasts four seconds. Changing the brief rebuilds the
              text and caption.
            </p>
            {(["hook", "story", "action"] as const).map((k, i) => (
              <label key={k}>
                {["Opening hook", "Key message", "Call to action"][i]}
                <textarea
                  value={reel[k]}
                  rows={i === 1 ? 3 : 2}
                  maxLength={[82, 160, 95][i]}
                  onFocus={() => setPos(i)}
                  onChange={(e) => {
                    choose({ ...reel, [k]: e.target.value });
                    setPos(i);
                  }}
                />
              </label>
            ))}
          </fieldset>
          <section className="panel" id="lead-forms">
            <h2>
              <span>3</span> Prepare the post
            </h2>
            {csrf && social ? (
              <LeadManager
                data={social}
                csrf={csrf}
                refresh={refresh}
                link={link}
                setLink={(value) => {
                  setLink(value);
                  editCaption(null);
                  if (value && !link) {
                    originalAction.current = reel.action;
                    choose({ ...reel, action: signupText(channel, lang) });
                  } else if (
                    !value &&
                    reel.action === signupText(channel, lang)
                  ) {
                    choose({ ...reel, action: originalAction.current });
                  }
                }}
                disabled={running}
              />
            ) : (
              <p>
                Collect opt-in requests with a form in your{" "}
                <Link
                  className="inline-action"
                  href="/app/automation"
                  onClick={() => rememberIdea(topic, lang, reel.design)}
                >
                  private workspace
                </Link>
                .
              </p>
            )}
            <label>
              {channel} caption
              <textarea
                rows={6}
                maxLength={2000}
                value={caption}
                onChange={(e) => editCaption(e.target.value)}
              />
            </label>
            <div className="actions">
              <button
                className="secondary"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(caption)
                    .then(() => report("Caption copied."))
                    .catch(() =>
                      warn("Select the caption text to copy it manually."),
                    )
                }
              >
                <Icon name="copy" size={16} /> Copy caption
              </button>
              <button className="secondary" onClick={() => editCaption(null)}>
                Reset caption
              </button>
              {file && (
                <button onClick={() => void share()}>
                  Share file <Icon name="send" size={17} />
                </button>
              )}
            </div>
            {csrf && channel === "LinkedIn" && (
              <LinkedInDelivery
                csrf={csrf}
                clip={file?.file}
                caption={caption}
              />
            )}
            {csrf && social && channel === "Instagram" && (
              <SendReel
                data={social}
                csrf={csrf}
                clip={file?.file}
                caption={caption}
                refresh={refresh}
              />
            )}
          </section>
        </div>
        <aside className="panel reel-preview">
          <div className="nb-line">
            <h3>{file ? "Export" : "Preview"}</h3>
            <span className="pill">9:16 · 12s · Silent</span>
          </div>
          <div className="reel-monitor">
            <canvas
              width="720"
              height="1280"
              ref={canvas}
              hidden={!!file}
              aria-label="Video preview"
            />
            {file && (
              <video
                controls
                playsInline
                src={file.url}
                aria-label="Rendered social video"
              />
            )}
          </div>
          {!file && !running && (
            <div className="scene-switch">
              {[0, 1, 2].map((i) => (
                <button
                  key={i}
                  aria-pressed={i === pos}
                  onClick={() => setPos(i)}
                >
                  Scene {i + 1}
                </button>
              ))}
            </div>
          )}
          {running && file ? (
            <p>Video ready. Checking Instagram delivery…</p>
          ) : running ? (
            <>
              <progress value={progress ?? 0} max={100} />
              <p role="status">Rendering {progress}% · Keep this tab visible</p>
              <button
                className="secondary full"
                onClick={() => aborter.current?.abort()}
              >
                Cancel render
              </button>
            </>
          ) : file ? (
            <>
              <a
                className="button full"
                href={file.url}
                download={file.file.name}
              >
                <Icon name="download" size={18} /> Download{" "}
                {file.file.type === "video/mp4" ? "MP4" : "WebM"}
              </a>
              <button
                className="secondary full"
                onClick={() => {
                  saveFile(null);
                  report("");
                }}
              >
                Edit again
              </button>
            </>
          ) : (
            <button
              className="full"
              disabled={
                !topic.trim() ||
                !ready ||
                waiting ||
                ![reel.action, reel.hook, reel.story].every((t) => !!t.trim())
              }
              onClick={() => void render()}
            >
              <Icon name="film" size={19} />
              {post.selected?"Render and post to Instagram":"Render "+SECONDS+"s video"}
            </button>
          )}
          {!file && post.option(running||waiting)}
          {post.status}
          {error && (
            <p className="message error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="message success" role="status">
              {message}
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
