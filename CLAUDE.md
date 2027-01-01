@AGENTS.md

## Ask a human first

- Pushing or merging to `release` deploys to production, and so does the Rollback workflow. Never do either, otherwise deploy, create Cloudflare resources, run remote D1 migrations, or set `PUBLIC_LAUNCH=true` without the owner's explicit go-ahead. Public launch waits for a qualified scholar's review (`docs/content-review.md`).
- Never edit `content/` (Arabic, transliteration, meanings, explanations, sources) or mark anything `verified` without a recorded human review. Never generate religious content.
- Never commit secrets, `.dev.vars`, or learner backup files.

## Invariants nothing enforces

- Name ids are permanent: they are part of saved progress and backups. Never rename one.
- Names come first, meanings second, in learning order, defaults and progress.
- Existing IndexedDB data and older backup files must keep working. Any change to `lib/storage/records.ts` needs a default or a migration, plus a test.
- Review events are append-only and saved in the same transaction as their card. Practice and recitation never change the review schedule.
- Only `lib/srs/fsrs-adapter.ts` imports `ts-fsrs`; components reach progress only through hooks, never IndexedDB.
- The app must work offline, as a static export, and under a sub-path: prefix hand-written absolute URLs with `BASE_PATH`.
- Never scramble, split or letter-space Arabic text or a Name for effect. Every gesture needs a button or keyboard equivalent, and all motion respects reduced motion.
- Colours and durations come from tokens in `app/globals.css`.

## Working here

- Use Node 22 or newer (`.nvmrc`); on Node 20, every Vitest file fails with `markAsUncloneable`.
- `npm run check` does not cover the build or end-to-end tests; run those too when routes, the service worker or config change.
- Keep implementation plans in `docs/superpowers/plans/` (git-ignored). Branch from `develop` as `feature/<name>` and open pull requests against it.
