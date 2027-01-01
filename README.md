# Know His Names

> Learn. Remember. Reflect.

A beautiful, open-source PWA for learning and remembering the 99 Names of Allah using active recall and spaced repetition (FSRS).

Know His Names is a local-first learning companion. The Names come first and their meanings second. There is no account: progress lives in the browser's IndexedDB, reviews are scheduled with FSRS, and everything works offline. Progress can be backed up to a file, or kept in step between devices with optional end-to-end encrypted sync.

> **Content status:** the religious content (version `0.4.0`) has been audited against primary sources and has one review pass by the project owner — every Name is `reviewed`, with an explanation and, where relevant, a paired-Name note and an evidence label. None is `verified`: that needs an independent qualified scholar's review, which hasn't happened yet, and there is still no pronunciation audio. Don't launch publicly until the review in [docs/content-review.md](docs/content-review.md) is complete.

## Scholar review deployment

A temporary GitHub Pages build lets qualified reviewers open the app and use
the learning experience while reviewing the Phase 10 content above — it is
**not** the public launch. See [docs/deployment.md](docs/deployment.md#scholar-review-deployment-github-pages)
for how it's deployed. Cloudflare Pages is the intended home of the public
launch, which happens only after reviewer corrections are applied and the
content review is formally complete.

### Corrections / scholarly feedback

Scholars, Arabic specialists, students of knowledge, or anyone who spots a
possible error can write to **cntc.mak@gmail.com** with the Name and a
source or reference to check (also shown in-app on the Sources page). See
[docs/content-review.md](docs/content-review.md) for how a correction gets
recorded.

## What it does

- **Learn** a few new Names a day (1, 2, 3, 5 or 7; default 3). You meet each Name, then recall it while the others are introduced. Their meanings follow.
- **Review** with active recall: see the meaning and recall the Name, or the other way round, then rate **Again, Hard, Good or Easy**. FSRS schedules the Name and its meaning separately, so hard ones come back sooner.
- **Practice** the Names in order, in nine sets of eleven: read them, put them in order by dragging or with buttons, and recite a set or all 99 from memory. Practice never changes your review schedule.
- **My list**: save Names you want to come back to.
- **Explore** all 99 Names, with search by name, meaning, Arabic or number, and filters by learning status.
- **Progress**: a mosaic of the 99 Names, status counts, recent consistency (no streaks to lose) and upcoming reviews.
- **Sync** (optional): a private code links your devices. Progress is encrypted on the device first, so the service can't read it.
- **Backup**: export and import a versioned JSON file. Imports are validated, confirmed first, and can be undone.
- **PWA**: installable, with light and dark themes. It works offline after the first visit.

## Getting started

Requires Node.js 22 or newer.

```bash
npm install
npm run dev        # http://localhost:3000
```

The service worker is only registered in production builds (`npm run build && npm start`).

## Scripts

| Command                  | What it does                                                |
| ------------------------ | ----------------------------------------------------------- |
| `npm run dev`            | Development server                                          |
| `npm run build`          | Production build (fails on invalid content)                 |
| `npm start`              | Serve the production build                                  |
| `npm run lint`           | ESLint                                                      |
| `npm run typecheck`      | TypeScript, no emit                                         |
| `npm run format`         | Prettier (write)                                            |
| `npm test`               | Unit and component tests (Vitest)                           |
| `npm run test:e2e`       | End-to-end tests (Playwright; run `npm run build:cf` first) |
| `npm run test:functions` | Sync API tests in the Cloudflare runtime                    |
| `npm run build:cf`       | Static build for Cloudflare Pages, in `out/`                |
| `npm run preview:cf`     | Serve that build locally, with a local database             |
| `npm run test:smoke`     | E2E against a deployed site (`PLAYWRIGHT_BASE_URL=…`)       |
| `npm run check`          | Lint, typecheck, formatting and unit tests                  |

## Documentation

- [docs/architecture.md](docs/architecture.md): module boundaries, data model and testing
- [docs/content-review.md](docs/content-review.md): how religious content is reviewed and versioned
- [docs/deployment.md](docs/deployment.md): environment variables, deploying (Cloudflare Pages, the temporary GitHub Pages scholar review build, and Vercel) and smoke tests

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · ts-fsrs · Zod · Motion · IndexedDB · Cloudflare Pages and D1 · Vitest · Playwright

## Branches

Work happens on feature branches that merge into `develop`, the default branch. Merging `develop` into `release` deploys to production and tags the version. See [releasing and rolling back](docs/deployment.md#releasing).

## Status

The app is ready to deploy. Before a public launch it still needs an independent qualified scholar's review of the content, and pronunciation audio.

## Privacy

No accounts, no analytics, no advertising, no tracking. Progress never leaves the device unless you export a backup or turn on sync, which uploads it encrypted with a key only your devices have.

## License

Code is open source. Religious content is provided for learning and is subject to the review process described on the in-app Sources page.
