import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./privacy-info.module.css";

const contact = (
  <a href="https://www.instagram.com/rejex534/">@rejex534 on Instagram</a>
);

export function PrivacyInfo({
  deletion = false,
  children,
}: {
  deletion?: boolean;
  children: ReactNode;
}) {
  return (
    <main className={styles.page}>
      <header>
        <Link href="/" className={styles.brand}>
          <svg width="40" height="38" viewBox="0 0 52 48" aria-hidden="true">
            <path
              fill="#5c38ed"
              d="M1 9c10 0 20 3 26 11C28 7 42 4 47 14l5 2-6 3c-2 15-12 23-26 23H3l12-9C7 28 3 19 1 9Z"
            />
            <path fill="#ff724a" d="M6 1c18 0 26 10 24 24C17 24 9 16 6 1Z" />
            <path fill="white" d="M20 19v15l13-7.5Z" />
            <circle cx="39" cy="14" r="2" fill="white" />
          </svg>
          Newbird Social Automation
        </Link>
        <nav aria-label="Privacy">
          <Link href="/privacy" aria-current={!deletion ? "page" : undefined}>
            Privacy policy
          </Link>
          <Link
            href="/data-deletion"
            aria-current={deletion ? "page" : undefined}
          >
            Data deletion
          </Link>
        </nav>
      </header>
      <article>
        <small>Newbert Social on Meta · Updated 25 December 2026</small>
        <h1>{deletion ? "Delete your data" : "Privacy policy"}</h1>
        {children}
        <aside>
          <h2>Contact the operator</h2>
          <p>
            Newbird Social Automation uses the Meta app named Newbert Social,
            managed through the Anana business portfolio. For privacy questions,
            access, corrections or deletion, send a private message to {contact}
            . Start with “Newbird privacy” and describe your request. You can
            also contact the creator who shared a Newbird form with you.
          </p>
          <p>
            Keep personal details out of public comments. Never send passwords,
            login codes, access tokens or identity documents in a DM.
          </p>
        </aside>
      </article>
      <footer>
        <Link href="/">Back to Newbird</Link>
        <Link href={deletion ? "/privacy" : "/data-deletion"}>
          {deletion ? "Read the privacy policy" : "Request data deletion"} →
        </Link>
      </footer>
    </main>
  );
}
