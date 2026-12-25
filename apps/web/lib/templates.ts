export const templates = [
  {
    id: "orbit",
    title: "Science explained",
    topic: "Why sunsets turn red",
    detail:
      "At sunset, sunlight travels through more air. More blue light scatters away.",
    type: "Science",
    tone: "#fd855d",
  },
  {
    id: "run",
    title: "Product launch",
    topic: "Meet the sunrise collection",
    detail:
      "From the first stretch to the final lap. Find your next running shoe.",
    type: "Product",
    tone: "#ff9556",
  },
  {
    id: "mind",
    title: "Inside the mind",
    topic: "The spotlight effect",
    detail:
      "That awkward moment you keep replaying? Other people may barely remember it.",
    type: "Psychology",
    tone: "#ec9cd3",
  },
  {
    id: "wild",
    title: "Wild encounters",
    topic: "Into the tiger's forest",
    detail: "Look between the sunlit leaves. Can you spot the stripes?",
    type: "Nature",
    tone: "#c3e273",
  },
  {
    id: "chip",
    title: "Tech in seconds",
    topic: "How computers use binary",
    detail:
      "A bit has two values, zero or one. Combine bits to represent more numbers.",
    type: "Technology",
    tone: "#61dfd8",
  },
  {
    id: "lake",
    title: "Off the grid",
    topic: "Your next mountain escape",
    detail:
      "Swap the morning commute for a quiet paddle across a mountain lake.",
    type: "Travel",
    tone: "#81efdb",
  },
  {
    id: "tokyo",
    title: "Anime cityscapes",
    topic: "A walk through Tokyo",
    detail:
      "Follow the power lines down the hill. The city lights are waking up.",
    type: "Story",
    tone: "#ffab98",
  },
];
export type Template = (typeof templates)[number];
export function findTemplate(id: string) {
  return templates.find((item) => item.id === id) ?? templates[0];
}
export function artwork(id: string) {
  return "/studio/" + findTemplate(id).id + ".webp";
}
export function rememberIdea(topic: string, language: string, design: string) {
  sessionStorage.setItem(
    "newbert-topic",
    JSON.stringify({ topic: topic.trim(), language, design }),
  );
}
