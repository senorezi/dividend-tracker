import path from "node:path";

export type Config = {
  /** The site's Postgres database. Empty: the SQLite file below. It can hold a password. */
  databaseUrl: string;
  /** The SQLite file, used while databaseUrl is empty. */
  dividendsDb: string;
  /** Massive's API key, for the daily fetch. Empty: the fetch fails, the rest of the site works. */
  massiveApiKey: string;
  /** What dividend-tracker-refresh.timer sends to start the fetch. Empty: the refresh endpoint is off. */
  dividendsRefreshSecret: string;
  /** Sign-in: the Google Cloud web client. */
  googleClientId: string;
  googleClientSecret: string;
  /** The one Google address that may sign in. */
  authAllowedEmail: string;
  /** Signs the session cookie; at least 32 characters. Changing it signs everyone out. */
  sessionSecret: string;
  /** Where the site is reached, without a trailing slash: the sign-in redirect URI and redirects use it. */
  siteUrl: string;
};

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  return {
    databaseUrl: env.DIVIDENDS_DATABASE_URL ?? "",
    // On the PC it's in the project folder, one up from web/.
    dividendsDb: env.DIVIDENDS_DB || path.join(process.cwd(), "..", "dividends.db"),
    massiveApiKey: env.MASSIVE_API_KEY ?? "",
    dividendsRefreshSecret: env.DIVIDENDS_REFRESH_SECRET ?? "",
    googleClientId: env.GOOGLE_CLIENT_ID ?? "",
    googleClientSecret: env.GOOGLE_CLIENT_SECRET ?? "",
    authAllowedEmail: env.AUTH_ALLOWED_EMAIL ?? "",
    sessionSecret: env.SESSION_SECRET ?? "",
    siteUrl: (env.SITE_URL || "http://localhost:3000").replace(/\/+$/, ""),
  };
}

/** Whether sign-in can work: all four settings, and a session secret of 32 characters or more. */
export function authReady(config: Config): boolean {
  return Boolean(
    config.googleClientId && config.googleClientSecret && config.authAllowedEmail && config.sessionSecret.length >= 32,
  );
}
