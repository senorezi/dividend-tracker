// Where each page and API route lives. Pages and the browser's fetches build their
// links from here; tests/lib/links.test.ts fails on a path written by hand.

/** The tracker itself: the sample portfolio, or your holdings when signed in. */
export const HOME = "/";

/** The tracker, open on one account or on all of them: only the account's number, never its name. */
export function accountPath(tab: number | "all"): string {
  return tab === "all" ? HOME : `${HOME}?account=${tab}`;
}

/** The sign-in page: one button to Google. */
export const SIGN_IN_PAGE = "/sign-in";

/** The portfolio site this project belongs to; the slim line at the top links to it. */
export const PORTFOLIO_URL = "https://carlcastillo.dev";

/** GET: the portfolio (yours or the sample), each account with rows, totals and the chart's months. */
export const PORTFOLIO_API = "/api/portfolio";

/** POST adds an account, PUT renames one, DELETE ?id= removes one and its holdings. */
export const ACCOUNTS_API = "/api/accounts";

/** PUT adds or changes a holding in an account; DELETE ?account=&ticker= removes one. */
export const HOLDINGS_API = "/api/holdings";

/** POST, from dividend-tracker-refresh.timer on the server only: the daily fetch. */
export const REFRESH_API = "/api/refresh";

/** Sign-in with Google (an API route): sends the browser to Google. */
export const SIGN_IN_WITH_GOOGLE = "/api/auth/google";

/** Where Google sends the browser back; under SIGN_IN_WITH_GOOGLE, so the sign-in cookie reaches it. */
export const GOOGLE_CALLBACK = `${SIGN_IN_WITH_GOOGLE}/callback`;

/** Signing out: a form POSTs here. */
export const SIGN_OUT = "/api/auth/sign-out";
