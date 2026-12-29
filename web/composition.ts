// Composition root: the one place that knows which adapter implements which port.
// Server only: it opens the database, which must never reach the browser bundle.
import "server-only";

import { makeAuth, type Auth } from "./core/application/auth";
import { makeDividendUseCases, type DividendUseCases } from "./core/application/dividendUseCases";
import { DEMO_ACCOUNTS } from "./core/domain/demoPortfolio";
import { GoogleIdentity } from "./infrastructure/auth/GoogleIdentity";
import { HmacSigner } from "./infrastructure/auth/HmacSigner";
import { authReady, loadConfig } from "./infrastructure/config";
import { MassiveMarketData } from "./infrastructure/market/MassiveMarketData";
import { PgDividendStore } from "./infrastructure/postgres/PgDividendStore";
import { openPool } from "./infrastructure/postgres/pool";
import { SqliteDividendStore } from "./infrastructure/sqlite/SqliteDividendStore";
import { GOOGLE_CALLBACK } from "./lib/routes";

let dividends: DividendUseCases | null = null;
let auth: Auth | null | undefined;

/** The use cases, wired to the database (Postgres, or dividends.db without its address) and Massive. Built on first use, then shared. */
export function dividendServices(): DividendUseCases {
  if (!dividends) {
    const config = loadConfig();
    const store = config.databaseUrl
      ? new PgDividendStore(openPool(config.databaseUrl))
      : new SqliteDividendStore(config.dividendsDb);
    dividends = makeDividendUseCases({
      store,
      source: new MassiveMarketData({ apiKey: config.massiveApiKey }),
      clock: { now: () => new Date() },
      demo: DEMO_ACCOUNTS,
    });
  }
  return dividends;
}

/** The secret dividend-tracker-refresh.timer sends; empty turns the refresh endpoint off. */
export function dividendRefreshSecret(): string {
  return loadConfig().dividendsRefreshSecret;
}

/** Sign-in with Google, or null when its settings aren't all there. */
export function authServices(): Auth | null {
  if (auth === undefined) {
    const config = loadConfig();
    auth = authReady(config)
      ? makeAuth({
          identity: new GoogleIdentity({
            clientId: config.googleClientId,
            clientSecret: config.googleClientSecret,
            redirectUri: `${config.siteUrl}${GOOGLE_CALLBACK}`,
          }),
          signer: new HmacSigner(config.sessionSecret),
          clock: { now: () => new Date() },
          allowedEmail: config.authAllowedEmail,
        })
      : null;
  }
  return auth;
}

/** SITE_URL: where the site is reached, for redirects after sign-in and sign-out. */
export function siteUrl(): string {
  return loadConfig().siteUrl;
}
