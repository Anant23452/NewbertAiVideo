import type { Metadata } from "next";
import localFont from "next/font/local";
import "./styles.css";
import "./studio.css";
import "./automation.css";
import "./responsive.css";
import "./connections.css";
import "./simple.css";
import "./newbird.css";
const geist = localFont({
  src: "../../../node_modules/next/dist/next-devtools/server/font/geist-latin.woff2",
  weight: "100 900",
  variable: "--geist",
  display: "swap",
});
export const metadata: Metadata = {
  title: "Newbird Social Automation | Videos and Instagram DMs",
  description:
    "Create English videos, publish Reels and automatically send a link by Instagram DM when someone comments your keyword.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className={geist.variable}>{children}</body>
    </html>
  );
}
