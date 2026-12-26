"use client";

import { useSearchParams } from "next/navigation";
import { signInError } from "@/lib/dividendText";
import styles from "../_components/dividends.module.css";

/** Why the last sign-in didn't work (?error=), announced to screen readers; nothing otherwise. */
export default function SignInMessage() {
  const message = signInError(useSearchParams().get("error"));
  if (!message) return null;
  return (
    <p role="alert" className={styles.signInError}>
      {message}
    </p>
  );
}
