# Dividend Tracker

Your stock holdings in up to 5 accounts, their value and each one's next dividend, from the previous trading day's close. Visitors see a sample; only the owner signs in, with Google. One of four portfolio projects (the portfolio, Past Discounts, this, the Job Tracker), each in its own public repository, all on one Hostinger server. The site is https://dividends.carlcastillo.dev.

**Read [docs/dividend-tracker.md](docs/dividend-tracker.md) before changing anything non-trivial.** It's the manual. Plans and results for changes are in [docs/updates/](docs/updates/), one file per change. Decisions are in [docs/adr/](docs/adr/README.md): a change that reverses one needs a new record.

## Layout

- `web/`: the Next.js 16 site, the whole application (`core/domain/`, `core/application/`, `infrastructure/`, `app/`, `lib/`, `composition.ts`). Read [web/AGENTS.md](web/AGENTS.md) before writing web code: this Next.js version differs from what you know. Links and fetches go through `web/lib/routes.ts`; the owner's name is in `web/lib/profile.ts`.
- `deploy/`, `scripts/`: systemd units, the Caddy site file, and the setup, deploy and backup scripts, with what each database account may do (`web-grants.sql`, `check-rights.sh`). The server's shared base (Caddy's main config, firewall) is in the `carl-castillo-portfolio` repository.
- The data is in Postgres, database `dividends`, on the server. A new table or column also needs its line in `scripts/web-grants.sql`.
- `dividends.db` (your holdings, on the PC) and `web/.env.local` (`MASSIVE_API_KEY`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET` and the rest) are private and gitignored; never print or commit them.

## Architecture

Clean architecture: imports point inward, use cases receive their adapters, tests use fakes instead of Massive, Google or files where they can. `web/tests/architecture.test.ts` enforces this.

The live site has used Postgres since 2026-12-28 ([plan](docs/updates/2026-12-28-postgres-plan.md)); SQLite stays in the code at least a week as the way back. Until it's gone, a schema change goes in both `web/infrastructure/sqlite/dividendSchema.ts` and a new file in `web/database/migrations/`. A rule and its write go in one `changing` (`dividendPorts.ts`).

## Tests

```powershell
cd web; npm test; npx tsc --noEmit; npm run lint   # needs Postgres (see the manual); from a path starting with capital C:
```

## Rules

- Don't start, restart or probe the `web/` dev server. The user runs it.
- Every API response is `private, no-store` (`web/tests/api/privateRoutes.test.ts`): responses can hold the owner's holdings.
- The fetch stays once a day, from the timer; a page view never calls Massive.
- For UI changes, use the Impeccable skill on the specific component (critique before, audit and polish after), if it's installed. Read `DESIGN.md`. No live mode, no dev server.
- When code changes, update the matching section of `docs/dividend-tracker.md` in the same change.
- The repository is public with no license (all rights reserved): don't add a license file.
- Commit only when asked.
