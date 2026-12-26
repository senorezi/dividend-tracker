import DividendView from "./_components/DividendView";
import styles from "./_components/dividends.module.css";

// /: a static header, then the client view, which loads the portfolio from
// /api/portfolio (only API routes reach the data).
export default function HomePage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Dividend Tracker</h1>
        <p className={styles.subtitle}>
          Each holding&rsquo;s value, gain or loss, and next dividend, from the previous trading day&rsquo;s close.
        </p>
      </header>
      <DividendView />
    </div>
  );
}
