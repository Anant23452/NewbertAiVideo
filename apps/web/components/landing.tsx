"use client";
import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Brand, Icon } from "./brand";
import { artwork, rememberIdea, templates } from "../lib/templates";
import { Motion } from "./motion";
import { useSessionStatus } from "../lib/use-session-status";

const movies = [{
  title: "Why sunsets turn red", file: "/studio/Sunset-English.mp4", cover: "orbit",
  time: "0:15", desc: "English · Silent film", offset: 0,
}];

function ReplyDemo(){
  const [word,type]=useState("GUIDE");
  const [attempt,tryWord]=useState<{text:string}|null>(null);
  return <section id="replies" className="limit nb-block reveal">
    <div className="bird-demo">
      <div>
        <span className="demo-eyebrow"><Icon name="send" size={16}/> Instagram automation</span>
        <h2>One comment.<br/><em>One private link.</em></h2>
        <p>Match a keyword or choose any new top-level comment on one Reel. Add your link and tell viewers to expect a private reply. Delivery depends on Instagram access.</p>
        <Link href="/app/replies" className="button">Set up replies <Icon name="arrow" size={17}/></Link>
      </div>
      <div className="try-dm">
        <div className="demo-title"><strong>Try a comment</strong><small>Preview only</small></div>
        <form onSubmit={e=>{e.preventDefault();tryWord({text:word.trim()})}}>
          <input aria-label="Test comment" maxLength={80} placeholder="Type GUIDE" value={word} onChange={e=>{type(e.target.value);tryWord(null)}}/>
          <button disabled={!word.trim()}>Try it <Icon name="send" size={17}/></button>
        </form>
        <div aria-live="polite" className="demo-result">
          {attempt && attempt.text.toUpperCase()!=="GUIDE" ? <p>No match. Try just the word GUIDE.</p> :
          <div key={attempt?"sent":"sample"} className={attempt?"dm-sent":""}>
            <small>{attempt?"Matched GUIDE · DM preview":"Example reply"}</small>
            <p>Here’s the guide you asked for!</p>
            <a href="/Newbert-Social-Setup.pdf" target="_blank" rel="noopener"><Icon name="layers" size={16}/> Open setup guide <Icon name="upRight" size={15}/></a>
          </div>}
        </div>
        <small>This demo never posts or sends a message.</small>
      </div>
    </div>
    <ReplyCapacity />
  </section>
}

const privateReplyLimit = 750;
function ReplyCapacity() {
  const [count, setCount] = useState("1000");
  const [used, setUsed] = useState("0");
  const valid = /^\d{1,7}$/.test(count) && /^\d{1,3}$/.test(used) && Number(used) <= privateReplyLimit;
  const remaining = privateReplyLimit - Number(used);
  const fits = Math.min(remaining, Number(count));
  const excess = Number(count) - fits;
  return (
    <section className="reply-capacity" aria-labelledby="capacity-title">
      <div>
        <h3 id="capacity-title">What if comments come in all at once?</h3>
        <p>Meta allows up to <strong>750 private reply requests per hour</strong> per Instagram professional account, shared across posts and Reels.</p>
        <p>Spread evenly, that’s <strong>12.5 per minute</strong> or about <strong>0.21 per second</strong> (one every 4.8 seconds). Actual speed varies. A burst can use the allowance sooner.</p>
        <a href="https://developers.facebook.com/docs/graph-api/overview/rate-limiting/" target="_blank" rel="noopener noreferrer">Meta’s rate limits <Icon name="upRight" size={14}/></a>
      </div>
      <div className="budget-demo">
        <strong>Hourly capacity estimate</strong>
        <div className="budget-fields">
          <label>Matching comments
            <input inputMode="numeric" maxLength={7} value={count} onChange={e=>setCount(e.target.value)} />
          </label>
          <label>Requests already used
            <input inputMode="numeric" maxLength={3} value={used} onChange={e=>setUsed(e.target.value)} />
          </label>
        </div>
        <div className="budget-meter" aria-hidden="true">
          {valid && <><i style={{width: Number(used)/privateReplyLimit*100+"%"}}/><b style={{width: fits/privateReplyLimit*100+"%"}}/></>}
        </div>
        <div aria-live="polite" aria-atomic="true">
          {valid ? <><strong>{fits.toLocaleString("en-US")}</strong> fit the remaining allowance · <strong>{excess.toLocaleString("en-US")}</strong> over the limit</> :
            "Enter whole numbers. Requests used must be between 0 and 750."}
        </div>
        <small>Example only. Each eligible comment can trigger one request. Delivery depends on Instagram. Newbird doesn’t automatically retry excess requests.</small>
      </div>
    </section>
  );
}

export function TopBar({sessionHint}: {sessionHint: boolean}) {
  const session = useSessionStatus(sessionHint);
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
        <Link href="/#replies">
          Comment replies
          <Icon name="bolt" size={15} />
        </Link>
        <Link href="/connect">Connect accounts</Link>
      </nav>
      <div className="user-nav">
        {session === "guest" ? <>
          <Link href="/sign-in">Sign in</Link>
          <Link href="/create-account" className="button">
            Get started <Icon name="upRight" size={16} />
          </Link>
        </> : (
          <Link href="/app" className="button">
            Open studio <Icon name="upRight" size={16} />
          </Link>
        )}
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

export function Landing({sessionHint = false}: {sessionHint?: boolean}) {
  const [film, watch] = useState<(typeof movies)[number] | null>(null);
  const [topic, setTopic] = useState(""),
    [language, setLang] = useState("English");
  const [expandedArt,fan]=useState(false);
  const [cards,arrange]=useState([...templates.slice(1),templates[0]]);
  const [selected, select] = useState("orbit");
  const rail = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();
  function start(design: string, idea: string) {
    rememberIdea(idea, language, design);
    router.push("/app/create");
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
        <TopBar sessionHint={sessionHint} />
        <main className="nb-hero limit">
          <div className="nb-intro">
            <div className="nb-kicker">
              <Icon name="spark" size={17} /> AI video &amp; Instagram automation
            </div>
            <h1>
              Create a Reel.
              <br />
              <em>Send the link.</em>
            </h1>
            <p>
              Turn an idea into a video and post it to Instagram. When someone comments <strong>GUIDE</strong>, automatically send them your link in a DM.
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
                    <option>English</option><option>Hinglish</option>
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
          <div className={"nb-stage"+(expandedArt?" art-open":"")} aria-label="Featured film">
            <div className="bird-fan" aria-hidden="true">
              {["wild","run","mind","chip"].map(id=><img key={id} src={artwork(id)} alt=""/>)}
            </div>
            <Motion />
            <div className="nb-deck">
              {["lake", "tokyo", "orbit"].map((cover, i) => (
                <div key={cover} className={"sleeve sleeve-" + cover}>
                  <button
                    aria-label={
                      [
                        "Watch the mountain lake scene",
                        "Watch the Tokyo sunset scene",
                        "Play Why sunsets turn red, 15 seconds",
                      ][i]
                    }
                    className="nb-poster"
                    onPointerMove={e=>{
                      const b=e.currentTarget.getBoundingClientRect();
                      e.currentTarget.style.setProperty("--spot-x",100*(e.clientX-b.left)/b.width+"%");
                      e.currentTarget.style.setProperty("--spot-y",100*(e.clientY-b.top)/b.height+"%");
                    }}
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
                    <img className="hidden-scene" alt="" src={artwork(["tokyo","orbit","lake"][i])}/>
                    {i === 2 && (
                      <>
                        <span className="film-stamp">
                          <span /> English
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
            <button type="button" className="fan-switch" aria-pressed={expandedArt} onClick={()=>fan(!expandedArt)}>
              <Icon name="layers" size={16}/>{expandedArt?"Fold gallery":"Fan out images"}
            </button>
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
      <ReplyDemo />
      <section id="templates" className="limit nb-block reveal">
        <div className="nb-line">
          <div>
            <h2>Start with a template</h2>
          </div>
          <div className="rail-nav">
            <button className="shuffle" onClick={()=>{
              const next=cards.slice();
              for(let i=next.length-1;i>0;i--){
                const j=Math.floor(Math.random()*(i+1));
                [next[i],next[j]]=[next[j],next[i]];
              }
              if(next[0]===cards[0])next.push(next.shift()!);
              arrange(next);rail.current?.scrollTo({left:0,behavior:"instant"});
            }}><Icon name="spark" size={16}/> Shuffle</button>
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
          {cards.map((t,i) => (
            <button
              key={t.id}
              className="template"
              onClick={() => start(t.id, t.topic)}
            >
              <span className="template-img">
                <img src={artwork(t.id)} alt="" />
                <img className="next-art" src={artwork(cards[(i+1)%cards.length].id)} alt=""/>
                <img className="last-art" src={artwork(cards[(i+2)%cards.length].id)} alt=""/>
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
          <h2>From idea to inbox</h2>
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
                  "Publish and reply",
                  "Choose Instagram before rendering. Turn on a keyword reply to send your guide to people who ask for it.",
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
          <Link href="/app/replies" className="button">
            Set up comment replies <Icon name="arrow" size={18} />
          </Link>
        </div>
      </section>
      <section className="limit nb-block nb-faq">
        <h2>Before you create</h2>
        <div>
          {[
            [
              "Can I make a video without signing in?",
              "Sign in first to make videos, export reels or set up comment replies. Visitors can watch the examples and open shared signup forms.",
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
              "Sign in and open Connect accounts. Choose your Instagram professional account or LinkedIn profile. In Create a video, approve the video and its caption for automatic posting where available. Linking your account alone never publishes anything.",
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
      <footer className="limit nb-bottom" style={{ flexWrap: "wrap" }}>
        <Brand />
        <a href="/Newbert-Social-Setup.pdf">Studio guide</a>
        <Link href="/connect">Connect accounts</Link>
        <Link href="/app/replies">Comment replies</Link>
        <Link href="/privacy">Privacy policy</Link>
        <Link href="/data-deletion">Data deletion</Link>
        <Link href="/app">
          Open studio <Icon name="upRight" size={15} />
        </Link>
      </footer>
      {film && <Player film={film} close={() => watch(null)} />}
    </div>
  );
}
