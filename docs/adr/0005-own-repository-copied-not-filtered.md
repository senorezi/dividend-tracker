# 0005. Its own repository, copied rather than history-filtered

Status: accepted, 2026-12-25

## Context

The site was built inside Past Discounts' repository and website, sharing its header, design tokens and helpers. The portfolio became four projects with four repositories and four sites on one server.

## Decision

Copy the site's files into this repository, with the shared pieces trimmed to what it uses, instead of rewriting history with `git filter-repo`. The first commit names the source commit. Pages move to the root (`/`, `/sign-in`), the API to `/api/…`, and the portfolio's header becomes one line linking back to the portfolio.

## Consequences

- The history before 2026-12-25 stays in Past Discounts' repository, where its commits mix both projects.
- Code shared with the other sites (design tokens, the response helper, sign-in) is a copy and can drift; the portfolio's design is the reference.
