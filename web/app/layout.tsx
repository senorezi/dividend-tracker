import type { Metadata } from "next";
import { OWNER } from "@/lib/profile";
import { PORTFOLIO_URL } from "@/lib/routes";
import styles from "./site.module.css";
import "./globals.css";

// Every page: a slim line back to the portfolio, the page, and the footer.
// Designed in docs/updates/2026-12-21-dividend-calculator-plan.md (as the Dividend
// Calculator, a project inside the portfolio site until 2026-12-25).
export const metadata: Metadata = {
  title: { default: "Dividend Tracker", template: "%s · Dividend Tracker" },
  description: "Each holding's value, gain or loss, and next dividend, from the previous trading day's close.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <a href="#content" className={styles.skip}>
          Skip to content
        </a>
        <p className={styles.byline}>
          A project by {OWNER.name} ·{" "}
          <a href={PORTFOLIO_URL} className={styles.bylineLink}>
            Portfolio <span aria-hidden="true">↗</span>
          </a>
        </p>
        <main id="content" tabIndex={-1} className={styles.main}>
          {children}
        </main>
        <footer className={styles.footer}>
          <p>
            Prices are the previous trading day&rsquo;s close, from Massive. A dividend that isn&rsquo;t announced yet is
            estimated from the last one. Not financial advice.
          </p>
        </footer>
      </body>
    </html>
  );
}
