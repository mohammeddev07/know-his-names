# Architecture

Know His Names is a local-first modular monolith. Everything runs in the
browser, and there is no account. The only backend is optional: one function
that stores encrypted progress for people who turn on sync.

```text
UI (app/, components/)
 │  reads and changes progress only through useProgress()
 ▼
ProgressProvider (components/providers/progress-provider.tsx)
 │
 ├── Learning engine (lib/learning/)   pure: sessions, limits, status, progress
 ├── ReviewScheduler (lib/srs/)        FSRS behind an app-owned interface
 └── ProgressRepository (lib/storage/) IndexedDB behind an app-owned interface
       ▲
SyncProvider ── lib/sync/ ── /api/vault/<id> (functions/) ── D1   optional
Content (content/, lib/content/)       validated JSON, never hard-coded in UI
```

## Modules

| Path            | Responsibility                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `content/`      | Names and sources as JSON. The only place religious content lives.                                                                    |
| `lib/content/`  | Zod schema, build-time validation (`assertValidContent`), accessors, and search normalisation.                                        |
| `lib/learning/` | Domain types, card factory, daily limits, session queues, status (`not-started`/`learning`/`reviewing`/`strong`), metrics.            |
| `lib/srs/`      | `ReviewScheduler` contract, `fsrs-adapter.ts` (the only `ts-fsrs` import), and `FsrsReviewScheduler`.                                 |
| `lib/storage/`  | `ProgressRepository` contract, IndexedDB implementation, record schemas, and backup files.                                            |
| `components/`   | UI: `ui/` primitives, `learning/` session screens, `practice/`, `home/`, `explore/`, `progress/`, `navigation/`, `pwa/`, `settings/`. |
| `app/`          | Routes. `(main)` has the header and navigation. `(focus)` is distraction-free Learn, Review and recitation.                           |
| `lib/sync/`     | Sync code, key derivation, encryption, the vault client, and the download, merge, upload cycle.                                       |
| `functions/`    | The vault API (Cloudflare Pages Function). `migrations/` holds its D1 tables.                                                         |
| `public/sw.js`  | Hand-written service worker for the offline shell and saved Name pages.                                                               |

## Rules that keep the boundaries

- Components never import `ts-fsrs`, `indexedDB` or the content JSON
  schema. They use `useProgress()` and `lib/content/names.ts`.
- Scheduling is computed in `lib/srs`, never in components.
- Review events are append-only (`add`, never `put`) and are written in the
  same IndexedDB transaction as the card state they produce.
- Everything read from storage or a backup file is validated
  (`lib/storage/records.ts`). Bad records are skipped and never trusted.
- Name ids, card ids (`<nameId>:<cardType>`) and review event ids never
  change: backups and sync merge by them.
- Each Name has two independently scheduled cards: `name` (meaning → Name) and
  `meaning` (Name → meaning). Learn creates both. The Name comes first in
  sessions, and status and the mosaic follow it. Older progress may have only a
  `meaning` card; its `name` card is added as the learner catches up.
- Practice and recitation are stored separately and never change a schedule.
- The review mode (`meaning`, `name` or `mixed`) and the Name answer style
  (`choice` or `reveal`) are preferences. Multiple-choice distractors come
  from a Name's `pairings`, then the nearest Names by order, and only from
  Names the learner has met (`lib/learning/choices.ts`).

## Data

| Store (IndexedDB `know-his-names`, v2) | Key      | Contents                                             |
| -------------------------------------- | -------- | ---------------------------------------------------- |
| `cards`                                | `id`     | `CardState`: Name, introduction time, FSRS schedule  |
| `reviews`                              | `id`     | `ReviewEvent`: rating, previous and resulting state  |
| `recitations`                          | `id`     | Finished recitations and their results               |
| `saved`                                | `nameId` | My list. Removals are kept so that they sync.        |
| `meta`                                 | `key`    | Preferences, and the rollback copy kept by an import |

The theme choice is also mirrored in `localStorage` so it can be applied
before first paint.

## Sync

IndexedDB stays the source of truth, and learning never waits for the network.

- The sync code is random and made on the device. The vault address, the write
  token and the AES-256-GCM key are derived from it with HKDF. The service sees
  only the address, the token and the encrypted data.
- A sync downloads the vault, merges it in one transaction
  (`lib/storage/merge.ts`), and uploads the result with the version it read. If
  another device wrote first, the upload is refused and the cycle repeats.
- Merging doesn't depend on order: events are united by id, and for other
  records a fixed rule picks the winner.

The design is in
[superpowers/specs](superpowers/specs/2026-12-31-name-first-cloudflare-design.md).

## Testing

| Command                  | Covers                                                                                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`               | Content validation, FSRS adapter, scheduler, repository, backup, learning logic, components                                                               |
| `npm run test:functions` | The vault API, in the Cloudflare runtime                                                                                                                  |
| `npm run test:e2e`       | Whole journeys on the Cloudflare build: learning, practice, backup, two-device sync, offline, and accessibility in both themes (needs `npm run build:cf`) |
