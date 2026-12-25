import Link from "next/link";
const paths = {
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7-7-7 7 7 7",
  down: "m6 9 6 6 6-6",
  upRight: "M5 19 19 5M6 5h13v13",
  wand: "m5 20 11-11-2-2L3 18l2 2Zm12-17v3m-1.5-1.5h3M6 3v6M3 6h6m9 7v6m-3-3h6",
  spark:
    "M10 3C9 10 8 11 2 12c6 1 7 2 8 9 1-7 2-8 8-9-6-1-7-2-8-9ZM19 1v6m-3-3h6m-3 12v5m-2.5-2.5h5",
  language: "M2 5h11M7 2v3M4 9q2 5 7 7M11 5Q10 13 3 17m9 4 5-12 5 12m-8-4h6",
  phone: "M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2Zm3 17h2",
  play: "M7 4.5v15l12.5-7.5z",
  pause: "M6 5h3v14H6zm9 0h3v14h-3z",
  close: "m6 6 12 12M6 18 18 6",
  menu: "M3 6h18M3 12h18M3 18h18",
  home: "M3 10l9-8 9 8v11h-7v-7h-4v7H3z",
  projects: "M2 6q0-2 2-2h5l2 3h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6Z",
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  send: "M3 10 21 3l-7 18-3-8-8-3Zm8 3L21 3",
  settings:
    "M3 6h4m4 0h10M3 18h10m4 0h4M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm6 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  bolt: "m14 2-11 12h8l-1 8 11-13h-8z",
  copy: "M8 8h13v13H8zM16 5V3H3v13h2",
  download: "M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l4 2",
  voice: "M9 5a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4",
  check: "m4 12 5 5L20 6",
  layers: "m12 2 10 5-10 5L2 7zm-10 10 10 5 10-5M2 17l10 5 10-5",
  film: "M3 4h18v16H3zM3 8h18M8 4 6 8m8-4-2 4m8-4-2 4M10 12v5l4-2.5Z",
};
export type IconName = keyof typeof paths;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      className={"ico ico-" + name}
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === "play" || name === "pause" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <Link className="brand" href="/" aria-label="Newbird Social Automation home">
      <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 48" width="52" height="48">
        <path fill="#5c38ed" d="M1 9c10 0 20 3 26 11C28 7 42 4 47 14l5 2-6 3c-2 15-12 23-26 23H3l12-9C7 28 3 19 1 9Z"/>
        <path className="nb-wing" fill="#ff724a" d="M6 1c18 0 26 10 24 24C17 24 9 16 6 1Z"/>
        <path fill="white" d="M20 19v15l13-7.5Z"/>
        <circle cx="39" cy="14" r="2" fill="white"/>
      </svg>
      <span className="birdname">Newbird<small>Social Automation</small></span>
    </Link>
  );
}
export function Arrow() {
  return <Icon name="arrow" size={18} />;
}
