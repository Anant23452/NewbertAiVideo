// Render the silent, vertical explainer with generated artwork and animated SVG diagrams.
import sharp from "sharp";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import ffmpeg from "ffmpeg-static";

const root = resolve("apps/web/public/studio");
await mkdir(".local", { recursive: true });
const dir = await mkdtemp(resolve(".local/showcase-"));
const W = 720,
  H = 1280,
  fps = 24;
const scenes = [
  [
    "orbit",
    "01   /   GOLDEN HOUR",
    "Sunset mein",
    "laal rang kyun?",
    "Where does the blue go?",
    "#ffc578",
  ],
  [
    "lake",
    "02   /   THE LONG WAY",
    "Shaam ko roshni",
    "zyada hawa se",
    "guzarti hai.",
    "#8bf6e1",
  ],
  [
    "tokyo",
    "03   /   SCATTERING",
    "Blue zyada",
    "bikhar jaata hai.",
    "Red aur orange nazar aate hain.",
    "#ffb499",
  ],
];
const ease = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 4);
const text = (v, x, y, size, weight, color, spacing = 0) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" fill="' +
  color +
  '" font-family="Segoe UI,DejaVu Sans,sans-serif" font-weight="' +
  weight +
  '" font-size="' +
  size +
  '" letter-spacing="' +
  spacing +
  '">' +
  v +
  "</text>";
function overlay(i, t) {
  const [, k, a, b, c, tint] = scenes[i];
  const frame = t / 5;
  let parts =
    '<svg width="720" height="1280" viewBox="0 0 720 1280" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="shade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#0f0c25" stop-opacity=".35"/><stop offset=".42" stop-color="#09041b" stop-opacity="0"/><stop offset=".6" stop-color="#0c1023" stop-opacity=".29"/><stop offset=".84" stop-color="#100d20" stop-opacity=".87"/><stop offset="1" stop-color="#100d20" stop-opacity=".97"/></linearGradient></defs><rect width="720" height="1280" fill="url(#shade)"/>';
  for (let j = 0; j < 3; j++)
    parts +=
      '<rect x="' +
      (52 + 208 * j) +
      '" y="57" width="199" height="4" rx="2" fill="white" opacity=".38"/><rect x="' +
      (52 + 208 * j) +
      '" y="57" width="' +
      199 * (j < i ? 1 : j > i ? 0 : frame) +
      '" height="4" rx="2" fill="white"/>';
  parts +=
    text("NEWBERT", 51, 111, 21, 700, "white", 4) +
    text("SCIENCE   /   01", 481, 111, 19, 600, "white", 2);
  // Three animated light paths, projected onto a diagram in the lower third.
  let d = ease((t - 0.25) / 1.6);
  parts += '<g transform="translate(54,751)" stroke-linecap="round">';
  for (let j = 0; j < 3; j++) {
    const blue = j === 0;
    let path =
      i === 0
        ? "M 0 " + j * 10 + " Q 152 -100 290 -21"
        : i === 1
          ? "M 0 " + j * 10 + " L 415 -41"
          : "M 0 " +
            j * 10 +
            " L 179 4 " +
            (blue ? "L 275 -99" : "L 365 " + (j === 1 ? -3 : 29));
    let color = ["#62ccff", "#ffb454", "#ff6d61"][j];
    parts +=
      '<path d="' +
      path +
      '" stroke="' +
      color +
      '" stroke-width="5" stroke-dasharray="' +
      d * 440 +
      ' 900" fill="none"/><path d="' +
      path +
      '" stroke="white" stroke-opacity="' +
      d +
      '" stroke-dasharray="1 100" stroke-dashoffset="' +
      -t * 107 +
      '" stroke-width="6" fill="none"/>';
  }
  parts +=
    '<circle cy="10" r="' +
    (11 + 2 * Math.cos(t * 4)) +
    '" fill="#fff7c1"/></g>';
  [k, a, b, c].forEach((v, j) => {
    const reveal = ease((t - 0.1 - j * 0.12) / 0.65);
    const size = [21, 69, 69, i === 1 ? 60 : 32][j];
    parts +=
      '<g opacity="' +
      reveal +
      '">' +
      text(
        v,
        51,
        [836, 924, 1005, 1080][j] + 42 * (1 - reveal),
        size,
        j === 3 ? 500 : 700,
        j === 2 || j === 0 ? tint : "#fff",
        j === 0 ? 3 : j === 3 ? 0 : -2,
      ) +
      "</g>";
  });
  parts +=
    '<path d="M52 1149h616" stroke="white" opacity=".4"/>' +
    text("CHASING LIGHT", 52, 1200, 18, 600, "white", 4) +
    text("0" + (i + 1) + "   /   03", 572, 1200, 19, 600, tint);
  for (let j = 0; j < 29; j++) {
    const p = (t * 0.12 + j * 0.135) % 1;
    parts +=
      '<circle cx="' +
      (360 + 367 * Math.sin(6.28 * p + 12 * j)) +
      '" cy="' +
      (610 + 325 * Math.cos(6.28 * p + 4 * j)) +
      '" r="' +
      ((j % 4) + 1) * 0.73 +
      '" fill="#fff5b0" opacity="' +
      0.55 * Math.pow(Math.sin(p * 3.14), 2) +
      '"/>';
  }
  const alpha = i < 2 ? Math.max(0, (t - 4.73) / 0.27) : 0;
  if (alpha > 0)
    parts +=
      '<rect width="720" height="1280" opacity="' +
      alpha * 0.83 +
      '" fill="#ffd6ab"/>';
  if (i === 2 && t > 4.5)
    parts +=
      '<rect width="720" height="1280" opacity="' +
      (t - 4.5) * 2 +
      '" fill="#100d20"/>';
  return Buffer.from(parts + "</svg>");
}
try {
  for (const [i, [name]] of scenes.entries()) {
    const bg = await sharp(join(root, name + ".webp"))
      .resize(W, H, { fit: "cover" })
      .png()
      .toBuffer();
    for (let f = 0; f < fps * 5; f += 4)
      await Promise.all(
        Array.from({ length: 4 }, (_, j) =>
          sharp(bg)
            .composite([{ input: overlay(i, (f + j) / fps) }])
            .jpeg({ quality: 93, chromaSubsampling: "4:4:4" })
            .toFile(
              join(dir, String(i * 120 + f + j).padStart(4, "0") + ".jpg"),
            ),
        ),
      );
    console.log("Completed scene", i + 1);
  }
  const run = spawnSync(
    process.env.FFMPEG_PATH || ffmpeg,
    [
      "-v",
      "error",
      "-y",
      "-framerate",
      "24",
      "-i",
      join(dir, "%04d.jpg"),
      "-an",
      "-c:v",
      "libx264",
      "-threads",
      "3",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      join(root, "Chasing-Light.mp4"),
    ],
    { windowsHide: true, stdio: "inherit" },
  );
  if (run.status !== 0) throw Error("Showcase render failed");
} finally {
  await rm(dir, { recursive: true, force: true });
}
