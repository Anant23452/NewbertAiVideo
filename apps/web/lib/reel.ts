import { artwork, findTemplate, templates } from "./templates";
export type Reel = {
  design: string;
  hook: string;
  story: string;
  action: string;
};
export const SECONDS = 12;
export function plan(topic: string, lang: string, design: string): Reel {
  const hi = lang === "Hindi",
    template = findTemplate(design);
  const input = topic.trim() || template.topic;
  const words = input.split(/(?<=[.!?।])\s+|\n+/u);
  const fromTemplate = templates.find(
    (x) => x.topic.toLowerCase() === input.toLowerCase(),
  );
  const translations: Record<string, [string, string]> = {
    orbit: [
      "सूर्यास्त लाल क्यों दिखता है?",
      "शाम को रोशनी ज़्यादा हवा से गुज़रती है। नीली रोशनी ज़्यादा बिखर जाती है।",
    ],
    chip: [
      "कंप्यूटर की भाषा",
      "एक बिट की दो मान्य अवस्थाएँ होती हैं, शून्य और एक।",
    ],
    mind: [
      "सब मुझे देख रहे हैं?",
      "जिस पल को आप बार-बार याद करते हैं, हो सकता है दूसरों को वह याद भी न हो।",
    ],
    lake: [
      "पहाड़ों में एक सुबह",
      "शहर की भीड़ से दूर, झील और चप्पू की धीमी आवाज़।",
    ],
    run: [
      "सुबह की दौड़",
      "पहले कदम से आखिरी चक्कर तक। अपने लिए सही जूते चुनें।",
    ],
    wild: [
      "बाघ के जंगल में",
      "पत्तों के बीच ध्यान से देखिए। क्या आपको धारियाँ नज़र आईं?",
    ],
    tokyo: [
      "टोक्यो की गलियों में",
      "ढलती धूप में शहर की बत्तियाँ एक-एक कर जल उठीं।",
    ],
  };
  const hinglish: Record<string, [string, string]> = {
    orbit: [
      "Sunset mein laal rang kyun?",
      "Shaam ko sunlight zyada hawa se guzarti hai. Blue light zyada bikhar jaati hai.",
    ],
    chip: [
      "Computer ki language kya hai?",
      "Ek bit ki do values hoti hain, zero ya one. Bits ko mila kar bade numbers bante hain.",
    ],
    run: [
      "Subah ki pehli run",
      "Pehle kadam se last lap tak. Apni running style ke liye sahi shoes chuno.",
    ],
    mind: [
      "Kya sab mujhe dekh rahe hain?",
      "Woh awkward moment jo aap baar baar sochte ho, shayad doosron ko yaad bhi na ho.",
    ],
    wild: [
      "Tiger ke jungle mein",
      "Dhoop aur patton ke beech dekho. Kya tumhe stripes dikh rahi hain?",
    ],
    lake: [
      "Pahaadon ki ek subah",
      "Traffic ki jagah ek shaant jheel. Bas aap, ek boat aur paani ki awaaz.",
    ],
    tokyo: [
      "Tokyo ki galiyon mein",
      "Dhalti dhoop mein dekho, shehar ki lights ek ek karke jal rahi hain.",
    ],
  };
  const copy = fromTemplate && lang !== "English"
    ? (hi ? translations : hinglish)[fromTemplate.id]
    : null;
  const lead = words[0].trim();
  const hook = copy?.[0] ?? (lead.length > 82 ? lead.slice(0, 79) + "…" : lead);
  const detail =
    words.slice(1).join(" ") || (lead.length > 82 ? lead.slice(79) : "");
  const story =
    copy?.[1] ??
    fromTemplate?.detail ??
    (detail
      ? detail.slice(0, 160)
      : hi
        ? "इस बारे में आपका पहला सवाल क्या है?"
        : lang === "English" ? "What would you like to know about this?" : "Aap iske baare mein kya jaanna chahte hain?");
  return {
    design,
    hook,
    story,
    action: hi
      ? "और जानकारी के लिए मैसेज करें।"
      : lang === "English" ? "Save this for later." : "DM “INFO” to find out more.",
  };
}
export function captionFor(reel: Reel, channel: string, link: string) {
  const template = findTemplate(reel.design);
  const cta = link
    ? channel === "Instagram"
      ? "Use the link in my bio to sign up."
      : "Sign up here " + link
    : reel.action;
  return [
    reel.hook,
    reel.story,
    cta,
    "#" +
      template.type +
      " " +
      (channel === "Instagram"
        ? "#Reels"
        : channel === "YouTube"
          ? "#Shorts"
          : "#Video"),
  ].join("\n\n");
}
function fit(ctx: CanvasRenderingContext2D, value: string) {
  const tokens = value.trim().split(/\s+/);
  for (let size = 76; size >= 24; size -= 2) {
    const rows: string[] = [];
    let next = "";
    ctx.font =
      "750 " + size + "px " + getComputedStyle(document.body).fontFamily;
    for (const token of tokens) {
      if (ctx.measureText(next + (next ? " " : "") + token).width > 584) {
        if (next) rows.push(next);
        next = "";
      }
      for (const ch of Array.from((next ? " " : "") + token)) {
        if (ctx.measureText(next + ch).width > 584) {
          rows.push(next);
          next = "";
        }
        next += ch;
      }
    }
    if (next) rows.push(next);
    if (rows.length * size < 350) return { rows, size };
  }
  throw Error("Please shorten the text on this scene.");
}
export async function loadArt(design: string) {
  const img = new Image();
  img.src = artwork(design);
  await Promise.all([img.decode(), document.fonts.ready]);
  return img;
}
export function composition(
  canvas: HTMLCanvasElement,
  reel: Reel,
  art: HTMLImageElement,
) {
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const t = findTemplate(reel.design);
  const scenes = [reel.hook, reel.story, reel.action].map((text) =>
    fit(ctx, text),
  );
  const font = getComputedStyle(document.body).fontFamily;
  const shade = ctx.createLinearGradient(0, 0, 0, 1280);
  shade.addColorStop(0, "#0d102f66");
  shade.addColorStop(0.33, "#00000005");
  shade.addColorStop(0.72, "#0d0b22df");
  shade.addColorStop(1, "#0d0b22");
  return (seconds: number) => {
    const i = Math.min(2, Math.floor(seconds / 4)),
      p = (seconds - 4 * i) / 4;
    const scale = Math.max(720 / art.width, 1280 / art.height);
    const w = art.width * scale,
      h = art.height * scale;
    ctx.drawImage(art, (720 - w) / 2, (1280 - h) / 2, w, h);
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 720, 1280);
    ctx.fillStyle = "#ffffff55";
    ctx.fillRect(60, 85, 600, 5);
    ctx.fillStyle = t.tone;
    ctx.fillRect(60, 85, (600 * seconds) / SECONDS, 5);
    ctx.fillStyle = "white";
    ctx.font = "650 25px " + font;
    ctx.fillText(t.type.toUpperCase(), 60, 148);
    ctx.fillText("0" + (i + 1) + " / 03", 552, 148);
    const { rows, size } = scenes[i];
    const y = 1058 - rows.length * size * 1.12;
    ctx.lineCap = "round";
    ctx.strokeStyle = t.tone;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(63, y - 16);
    ctx.lineTo(63 + Math.min(p * 6, 1) * 80, y - 16);
    ctx.stroke();
    rows.forEach((line, j) => {
      const ease =
        1 -
        (1 -
          Math.min(
            1,
            Math.max(0, (p - 0.035 * j + (i === 0 ? 0.16 : 0)) * 6),
          )) **
          3;
      ctx.globalAlpha = ease;
      ctx.font = "750 " + size + "px " + font;
      ctx.fillStyle =
        (j === rows.length - 1 && rows.length > 1) || i === 2 ? t.tone : "#fff";
      ctx.fillText(line, 60, y + size * (j + 1) * 1.12 + 40 * (1 - ease), 590);
    });
    ctx.globalAlpha = 1;
    if (p > 0.91 && i !== 2) {
      ctx.fillStyle = t.tone;
      ctx.fillRect(0, 0, (720 * (p - 0.91)) / 0.09, 1280);
    }
    if (p < 0.07 && i !== 0) {
      ctx.fillStyle = t.tone;
      ctx.fillRect((720 * p) / 0.07, 0, 720, 1280);
    }
  };
}
export async function recordReel(
  canvas: HTMLCanvasElement,
  draw: (seconds: number) => void,
  progress: (n: number) => void,
  signal: AbortSignal,
) {
  if (typeof MediaRecorder === "undefined" || !canvas.captureStream)
    throw Error(
      "This browser cannot record canvas video. Open the studio in current Chrome or Edge.",
    );
  const type = [
    "video/mp4;codecs=avc1.42001f",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm",
  ].find((v) => MediaRecorder.isTypeSupported(v));
  if (!type) throw Error("There is no supported recorder on this device.");
  const stream = canvas.captureStream(24);
  try {
    const recorder = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond: 1350000,
    });
    const parts: Blob[] = [];
    return await new Promise<File>((resolve, reject) => {
      let frame = 0,
        start = 0,
        stopped = false;
      const cleanup = () => {
        cancelAnimationFrame(frame);
        signal.removeEventListener("abort", abort);
        document.removeEventListener("visibilitychange", visibility);
      };
      const abort = () => {
        stopped = true;
        cleanup();
        if (recorder.state !== "inactive") recorder.stop();
        reject(
          Error("Render stopped. Keep this tab visible until it finishes."),
        );
      };
      const visibility = () => {
        if (document.hidden) abort();
      };
      recorder.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data);
      };
      recorder.onerror = abort;
      recorder.onstop = () => {
        cleanup();
        if (stopped) return;
        const mp4 = type.startsWith("video/mp4");
        const file = new File(
          parts,
          mp4 ? "Newbird-Reel.mp4" : "Newbird-Reel.webm",
          { type: mp4 ? "video/mp4" : "video/webm" },
        );
        if (file.size < 1000)
          return reject(Error("The browser returned an empty export."));
        resolve(file);
      };
      const loop = (now: number) => {
        if (!start) start = now;
        const elapsed = (now - start) / 1000;
        draw(Math.min(elapsed, SECONDS - 0.001));
        progress(Math.min(100, Math.round((100 * elapsed) / SECONDS)));
        if (elapsed >= SECONDS) recorder.stop();
        else frame = requestAnimationFrame(loop);
      };
      draw(0);
      recorder.start();
      signal.addEventListener("abort", abort, { once: true });
      document.addEventListener("visibilitychange", visibility);
      if (signal.aborted || document.hidden) return abort();
      frame = requestAnimationFrame(loop);
    });
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}
