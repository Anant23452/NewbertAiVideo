"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Brand, Icon } from "./brand";
import { artwork, rememberIdea, templates } from "../lib/templates";
import { Motion } from "./motion";

const reel = "/studio/Chasing-Light.mp4";
const movies = [
  {
    title: "Why sunsets turn red",
    file: reel,
    cover: "orbit",
    time: "0:15",
    desc: "Hinglish · Silent motion study",
    offset: 0,
  },
  {
    title: "How computers understand binary",
    file: "/examples/binary.mp4",
    cover: "chip",
    time: "0:21",
    desc: "Hinglish · Narration by ElevenLabs",
    offset: 0,
  },
  {
    title: "The spotlight effect",
    file: "/examples/psychology.mp4",
    cover: "mind",
    time: "0:39",
    desc: "Hindi · Narration by ElevenLabs",
    offset: 0,
  },
];

export function TopBar() {
  const [expanded, setExpanded] = useState(false);
  return (
    <header className="nb-bar limit">
      <Brand />
      <nav
        id="main-menu"
        className={expanded ? "links expanded" : "links"}
        aria-label="Main"
        onClick={() => setExpanded(false)}
      >
        <Link href="/#templates">Templates</Link>
        <Link href="/#how">How it works</Link>
        <Link href="/automation">
          Automation
          <Icon name="bolt" size={15} />
        </Link>
        <Link href="/connect">Connect accounts</Link>
      </nav>
      <div className="user-nav">
        <Link href="/sign-in">Sign in</Link>
        <Link href="/create-account" className="button">
          Get started <Icon name="upRight" size={16} />
        </Link>
        <button
          className="nb-menu"
          onClick={() => setExpanded(!expanded)}
          aria-controls="main-menu"
          aria-expanded={expanded}
          aria-label={expanded ? "Close navigation" : "Open navigation"}
        >
          <Icon name={expanded ? "close" : "menu"} />
        </button>
      </div>
    </header>
  );
}

function Player({
  film,
  close,
}: {
  film: (typeof movies)[number];
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="film-modal"
      aria-label={film.title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <button className="round" onClick={close} aria-label="Close video">
          <Icon name="close" />
        </button>
        <video
          src={film.file + "#t=" + film.offset}
          controls
          playsInline
          autoPlay
          aria-label={film.title}
        />
        <h3>{film.title}</h3>
        <p>{film.desc}</p>
        <a href={film.file} download>
          <Icon name="download" size={16} /> Download MP4
        </a>
      </div>
    </dialog>
  );
}
const hints = [templates[0].topic, templates[4].topic, templates[1].topic];

export function Landing() {
  const [film, watch] = useState<(typeof movies)[number] | null>(null);
  const [topic, setTopic] = useState(""),
    [language, setLang] = useState("Hinglish");
  const [selected, select] = useState("orbit");
  const rail = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  function start(design: string, idea: string) {
    rememberIdea(idea, language, design);
    router.push("/automation");
  }
  function slide(direction: number) {
    const el = rail.current!;
    const w = el.children[0].getBoundingClientRect().width + 20;
    const end = el.scrollWidth - el.clientWidth;
    el.scrollTo({
      left:
        direction > 0 && el.scrollLeft >= end - 2
          ? 0
          : direction < 0 && el.scrollLeft <= 1
            ? end
            : el.scrollLeft + w * direction,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <div className="landing">
      <div className="nb-sky">
        <TopBar />
        <main className="nb-hero limit">
          <div className="nb-intro">
            <div className="nb-kicker">
              <Icon name="spark" size={17} /> AI video studio
            </div>
            <h1>
              Turn ideas into
              <br />
              <em>stunning videos.</em>
            </h1>
            <p>
              Go from a simple prompt to a short video with AI scripts, Hindi or
              Hinglish voiceovers, and animated captions.
            </p>
            <form
              className="idea-box"
              onSubmit={(e) => {
                e.preventDefault();
                if (!topic.trim()) {
                  input.current?.focus();
                  return;
                }
                start(selected, topic);
              }}
            >
              <textarea
                ref={input}
                id="topic"
                name="topic"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                maxLength={2000}
                placeholder="Describe the video you want to create…"
                aria-label="What do you want to explain?"
              />
              <div className="idea-actions">
                <label className="lang">
                  <Icon name="language" size={17} />
                  <select
                    aria-label="Video language"
                    value={language}
                    onChange={(e) => setLang(e.target.value)}
                  >
                    <option>Hinglish</option>
                    <option>Hindi</option>
                  </select>
                  <Icon name="down" size={14} />
                </label>
                <span className="format">
                  <Icon name="phone" size={17} /> 9:16
                </span>
                <button type="submit">
                  <Icon name="spark" size={18} />
                  Create video
                </button>
              </div>
            </form>
            <div className="ideas">
              <span>Try</span>
              {hints.map((h, i) => (
                <button
                  key={h}
                  onClick={() => {
                    setTopic(h);
                    select(["orbit", "chip", "run"][i]);
                    input.current?.focus();
                  }}
                >
                  {["Sunsets", "Binary code", "Product launch"][i]}
                </button>
              ))}
            </div>
          </div>
          <div className="nb-stage" aria-label="Featured film">
            <Motion />
            <div className="nb-deck">
              {["lake", "tokyo", "orbit"].map((cover, i) => (
                <div key={cover} className={"sleeve sleeve-" + cover}>
                  <button
                    aria-label={
                      [
                        "Watch the mountain lake scene",
                        "Watch the Tokyo sunset scene",
                        "Play Chasing Light, 15 seconds",
                      ][i]
                    }
                    className="nb-poster"
                    onClick={() =>
                      watch({ ...movies[0], offset: [5, 10, 0][i] })
                    }
                  >
                    <img
                      src={artwork(cover)}
                      alt={
                        [
                          "A canoe on an alpine lake",
                          "Tokyo at sunset",
                          "Astronaut in an orange suit above pink clouds",
                        ][i]
                      }
                      fetchPriority={i === 2 ? "high" : "auto"}
                    />
                    {i === 2 && (
                      <>
                        <span className="film-stamp">
                          <span /> Preview
                        </span>
                        <span className="glass-play">
                          <Icon name="play" size={30} />
                        </span>
                        <span className="film-strip">
                          <Icon name="play" size={15} />
                          <span className="scrub">
                            <b />
                          </span>
                          0:15
                        </span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
            <svg className="flare" aria-hidden="true" viewBox="0 0 64 68">
              <path
                d="M32 2Q35 33 62 34Q36 37 32 66Q28 37 2 34Q28 32 32 2"
                fill="#7349fe"
              />
            </svg>
            <svg className="strokes" aria-hidden="true" viewBox="0 0 69 69">
              <path
                d="m8 38 2-29m13 34 18-30M33 55l28-12"
                fill="none"
                stroke="#7047f7"
                strokeWidth="6"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </main>
      </div>
      <section id="templates" className="limit nb-block reveal">
        <div className="nb-line">
          <div>
            <h2>Start with a template</h2>
          </div>
          <div className="rail-nav">
            <button
              className="round"
              onClick={() => slide(-1)}
              aria-label="Previous templates"
            >
              <Icon name="back" />
            </button>
            <button
              className="round"
              onClick={() => slide(1)}
              aria-label="Next templates"
            >
              <Icon name="arrow" />
            </button>
          </div>
        </div>
        <div className="template-rail" ref={rail}>
          {[...templates.slice(1), templates[0]].map((t) => (
            <button
              key={t.id}
              className="template"
              onClick={() => start(t.id, t.topic)}
            >
              <span className="template-img">
                <img src={artwork(t.id)} alt="" />
                <span>
                  <Icon name="upRight" size={22} />
                </span>
              </span>
              <strong>{t.title}</strong>
              <small>{t.type}</small>
            </button>
          ))}
        </div>
      </section>
      <section id="how" className="nb-block limit reveal">
        <div className="nb-how">
          <h2>From prompt to post</h2>
          <div className="nb-process">
            {(
              [
                [
                  "wand",
                  "Write the idea",
                  "Start with a prompt or choose a template. Open the AI studio to generate a sourced storyboard.",
                ],
                [
                  "voice",
                  "Direct the edit",
                  "Review the script and captions. Use the studio for voiceover or make a silent reel in your browser.",
                ],
                [
                  "send",
                  "Prepare your post",
                  "Export your video, write a call to action and share a link where interested viewers can opt in.",
                ],
              ] as const
            ).map(([icon, title, description], i) => (
              <article key={title}>
                <span>
                  <Icon name={icon} size={24} />
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
                {i !== 2 && (
                  <svg
                    className="joiner"
                    viewBox="0 0 120 40"
                    aria-hidden="true"
                  >
                    <path
                      d="M2 33Q50 -16 112 27m-7-16 8 16-18 2"
                      fill="none"
                      pathLength="1"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeWidth="2"
                    />
                  </svg>
                )}
              </article>
            ))}
          </div>
          <Link href="/automation" className="button">
            Open automation <Icon name="arrow" size={18} />
          </Link>
        </div>
      </section>
      <section className="nb-block limit reveal" id="examples">
        <div className="nb-line">
          <h2>Made with Newbert</h2>
        </div>
        <div className="screenings">
          {movies.map((m) => (
            <button key={m.file} className="template" onClick={() => watch(m)}>
              <span className="template-img">
                <img src={artwork(m.cover)} alt="" />
                <span>
                  <Icon name="play" size={18} />
                </span>
                <time>{m.time}</time>
              </span>
              <strong>{m.title}</strong>
              <small>{m.desc}</small>
            </button>
          ))}
        </div>
      </section>
      <section className="limit nb-block nb-faq">
        <h2>Before you create</h2>
        <div>
          {[
            [
              "Can I make a video without signing in?",
              "Yes. Automation turns a short brief into a silent vertical video on your device. For AI storyboards, voice generation and private project history, sign in to the studio.",
            ],
            [
              "What does the AI studio generate?",
              "Gemini drafts educational scenes based on retrieved sources. Review claims and approve the script before requesting a voiceover. The renderer draws timed motion graphics and captions. The illustrated template covers are curated artwork.",
            ],
            [
              "Can I use it for my business?",
              "The current ElevenLabs pilot voice is for noncommercial use with attribution. For a campaign, use silent exports with material you have rights to use.",
            ],
            [
              "How do I connect Instagram or LinkedIn?",
              "Open Connect accounts and choose your Instagram professional account or LinkedIn profile. Where delivery is enabled, approve a specific video and caption in Automation. Linking your account alone never publishes anything.",
            ],
          ].map(([q, a]) => (
            <details key={q}>
              <summary>
                {q}
                <Icon name="down" />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <footer className="limit nb-bottom">
        <Brand />
        <a href="/Newbert-Studio-Guide.html">Studio guide</a>
        <Link href="/connect">Connect accounts</Link>
        <Link href="/automation">Automation</Link>
        <Link href="/app">
          Open studio <Icon name="upRight" size={15} />
        </Link>
      </footer>
      {film && <Player film={film} close={() => watch(null)} />}
    </div>
  );
}
