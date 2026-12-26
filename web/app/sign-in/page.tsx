import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HOME, SIGN_IN_WITH_GOOGLE } from "@/lib/routes";
import styles from "../_components/dividends.module.css";
import SignInMessage from "./SignInMessage";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false },
};

// /sign-in: one button to Google. Only the owner's account gets in
// (AUTH_ALLOWED_EMAIL); the API sends anyone else back here with ?error=not-allowed.
export default function SignInPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Sign in</h1>
        <p className={styles.subtitle}>Signed in, the Dividend Tracker shows the owner&rsquo;s holdings.</p>
      </header>
      <div className={styles.signIn}>
        <div className={styles.signInCard}>
          {/* The message reads ?error= in the browser, so the page itself stays static. */}
          <Suspense fallback={null}>
            <SignInMessage />
          </Suspense>
          {/* A full page load, not <Link>: the API route redirects to Google. */}
          <a className={styles.googleButton} href={SIGN_IN_WITH_GOOGLE}>
            Sign in with Google
          </a>
          <p className={styles.signInNote}>
            Only the owner&rsquo;s Google account can sign in. Signing in sets one cookie that keeps you signed in for
            30 days.
          </p>
        </div>
        <p className={styles.signInBack}>
          <Link href={HOME}>See the sample portfolio</Link>
        </p>
      </div>
    </div>
  );
}
