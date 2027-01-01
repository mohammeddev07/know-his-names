# Name-first learning, new interface and Cloudflare

Date: 2026-12-31. Status: building, on the owner's go-ahead.

Labels: **[Owner]** was decided by the project owner. **[Call]** is a proposal
made while writing this document, open to correction.

## Intent

Help people memorise the 99 Names of Allah. The Names come first and their
meanings second **[Owner]**. Today the app does the reverse: reviews default to
recalling the meaning, Learn only tests the meaning, and status, the mosaic and
due counts ignore Name recall. This project corrects that, gives the app one
crisp and consistent interface, adds optional sync between devices, and makes it
deployable to Cloudflare Pages on free resources.

**It succeeds when** a learner can recall each Name unprompted, recite them in
order from 1 to 99, see honestly how far along they are, and continue on a
second device.

**It fails if** animation slows a review down, progress is ever lost or silently
overwritten, the app needs an account, or religious content is altered or
presented as verified when it isn't.

## Scope

In: name-first learning, sets, ordering and recitation practice, a saved list,
the design system, 15 interactions, encrypted sync, Cloudflare deployment.

Out **[Call]**: audio (no reviewed recordings exist), AI-generated content,
analytics, accounts, leaderboards, streaks, reminders, QR pairing, and any edit
to `content/`.

## Constraints

- Next.js 16.3.5 static export. Read `node_modules/next/dist/docs/` before
  writing Next.js code.
- Works offline and without sync. IndexedDB stays the source of truth.
- Existing progress and version 1 backups keep working.
- Content is not verified by a qualified scholar. Cloudflare deployments are
  unindexed until that review is done.
- Node 22 or newer; add `.nvmrc` with `22`.
- Cloudflare free limits (checked 2026-12-31): 20,000 files of up to 25 MiB,
  500 builds a month, static requests unlimited, 100,000 Function requests a
  day, D1 500 MB per database, 100,000 rows written a day, 2 MB per row.

## Approaches

**Sync** **[Owner: A]**

- A. Optional encrypted sync with a private code (chosen). No account; the
  server can't read progress. A lost code can't be recovered.
- B. No sync. Simplest, but progress stays on one device.

**Hosting** **[Owner: Pages]**

- Pages with Pages Functions and D1 (chosen). Cloudflare now recommends Workers
  for new projects, but Pages is supported on all plans and covers this app.
- Workers static assets. Adds a rate-limiting binding and cron, neither needed.

**Motion** **[Call]**

- CSS for simple transitions; the `motion` package only for dragging, swiping,
  reordering and exits, loaded on the screens that use it (chosen).
- CSS and hand-written gestures only. No dependency, but reordering and
  interruptible gestures are easy to get wrong.
- `motion` everywhere. Uniform, but costs every page load.

## 1. Name-first learning

**Learn.** Introducing a Name creates its `name` and `meaning` cards in one
atomic write. Each new Name is then recalled twice: first meaning → Name, then
Name → meaning. For Names A, B, C:

    meet A, meet B, Name A, meet C, Name B, Name C, meaning A, meaning B, meaning C

This is the starting queue. Only an Again or Hard answer repeats a card within
Learn, so three Names take nine steps when answered well; Good cards return in
a later review **[Call]**.

Answer style gains `auto`, the new default **[Call]**: choose from a few Names
while the `name` card is still being learned, then recall it unaided once it
reaches the review phase, so Strong reflects recall and not recognition. Choose
and Reveal remain as fixed options, and stored choices are kept. It falls back
to reveal when there are too few met Names. Review events record the answer
style in an optional field.

**Review.** The default mode becomes `mixed`, with due `name` cards before due
`meaning` cards, most overdue first within each type, limit 20. Modes are
listed Name, Meaning, Mixed.

**Existing learners.** A stored review mode is kept. If it is `meaning`, Home
shows one dismissible suggestion to switch to Mixed. Names with a meaning card
but no name card enter reviews through their own daily allowance, equal to the
new-Names setting and separate from Names met in Learn, so learning never blocks
the backlog. A backlog card is one whose name card is newer than its meaning
card. Up to that many places in a session are reserved for them **[Call]**.
In Meaning mode, waiting Name reviews are not counted as due, but Home shows a
quiet "N Name reviews waiting" line with a one-tap switch.

**Status.** A Name's main status comes from its `name` card. With only a
`meaning` card it shows as Learning. Meaning has its own status by the same
thresholds. The mosaic and counts switch between **Names** (default) and
**Meanings**. Home says both, for example "24 Names · 18 meanings strong".
Due counts equal what a review session would actually contain before its limit.

### Practice

New main route `/practice`, in the navigation between Learn and Explore.
Practice never changes the review schedule, because massed repetition would
make the schedule overconfident.

- **Sets.** Nine fixed sets of 11 in list order (1–11, 12–22, ... 89–99). Every
  set is open from the start. `/practice/[set]` shows a carousel of the set.
- **Put in order.** Five or six consecutive Names from the set, shuffled, to
  arrange by dragging or with Move up / Move down buttons. Check marks each
  position right or wrong; the learner can fix it or see the answer.
- **Recite.** For one set or all 99. The screen shows the position number; the
  learner says the Name, reveals it, then marks Knew it or Missed it. Meaning
  appears below the Name on reveal. An unfinished recitation can be resumed or
  discarded. The result shows the count, the longest unbroken run, and the
  missed Names with Save all to My list and Recite again.
- **My list.** Names saved from Explore, a Name page or a recitation. Removing
  one offers Undo.

  +--------------------------------+
  | Set 2 Names 12-22 |
  | ( sharp centre card ) |
  | (dim) الْغَفَّارُ (dim) |
  | Al-Ghaffar |
  | . . o . . . . . . . . |
  | [ Recite this set ] |
  | [ Put in order ] |
  +--------------------------------+

## 2. Design system

Keep the emerald, parchment and gold identity and current type families
**[Call]**. The owner's reference sites could not be read by automated tools:
Behance refused the request, and Dribbble and Material 3 returned no content.
The rules below apply established principles those references represent and do
not claim to copy specific pages.

- **One primary action per screen**; secondary actions are visibly quieter.
- **Layout:** under 600 px one column and bottom navigation; 600–1023 px
  two-column lists where they fit; from 1024 px header navigation and two-pane
  Home. Spacing uses a 4 px scale; touch targets are at least 44 px.
- **Colour roles:** all colour comes from `app/globals.css` tokens. Add
  `success`, and `progress` (blue) with its ink and soft pairs. Blue is used
  only for a running or finished button progress **[Owner: blue]**.
- **Motion tokens:** 120 ms feedback, 200 ms state change, 320 ms entrance or
  layout, 480 ms theme ink; one standard easing and one spring.
- **States:** every control defines default, hover, focus-visible, pressed,
  disabled and, where relevant, loading and error.
- **Forgiveness:** removals offer Undo. Only replacing all progress or deleting
  synced data asks for confirmation.
- **Components** live in `components/ui/`, each with typed variants. No raw
  colours or one-off durations outside the tokens.

## 3. The 15 interactions

Motion never delays input. With `prefers-reduced-motion`, each becomes an
instant change or short fade. Every gesture has a visible button or keyboard
equivalent. Arabic text and the Names themselves are never scrambled.

| Interaction        | Where                                            | Behaviour                                                                                                       |
| ------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Ink theme toggle   | Header, Settings                                 | New theme spreads in a circle from the control (View Transitions); instant where unsupported                    |
| Skeleton handoff   | Home, Progress, Explore                          | Skeleton matches the final layout; shimmer wipes into content, no hard swap. Never shown artificially           |
| Button to progress | Backup export, import, sync now                  | The button becomes its own bar, turns blue, then shows done. Real progress where known, otherwise indeterminate |
| Origin-aware menu  | Name row and Name page "More"                    | Grows from the button that opened it, flipping at screen edges                                                  |
| Search expand      | Explore                                          | Icon unrolls into the field while the filters slide aside; collapses only when empty                            |
| Velocity tilt      | Review flashcard                                 | After reveal, the card tilts with drag speed. Right is Good, left is Again; rating buttons remain               |
| Number odometer    | Home and Progress counts, results                | Each changed digit rolls; screen readers get the final value once                                               |
| Text decode        | Latin headlines: Home greeting, Session complete | Letters settle within 500 ms, once per visit. Accessible text is correct from the start                         |
| Drag lift          | Put in order                                     | Row lifts, shadow grows, the list parts                                                                         |
| Fan-out stack      | Home: today's Names                              | In place of avatars, stacked Name tiles spread on hover, focus or tap                                           |
| Toast stack        | App-wide                                         | Toasts pile up, expand on hover or focus; at most 3 visible; Undo lasts 8 s and pauses while hovered or focused |
| Swipe actions      | Explore rows (save), My list (remove)            | Row slides and the action stretches behind it; the menu has the same action                                     |
| Checkmark draw     | Correct answer, finished session, sync done      | Circle closes, then the tick draws                                                                              |
| Carousel depth     | Practice set                                     | Side cards shrink and blur; centre stays sharp; arrow keys and buttons work                                     |
| Delete collapse    | My list                                          | Row folds and the gap closes; Undo restores its position                                                        |

"Velocity tilt" was asked for as a button; using the flashcard instead is a
**[Call]**, because that is the thing a learner drags.

## 4. Sync

**For the learner.** Settings gains Sync, off by default. Turn on creates a
code, shown once to copy and viewable later on that device; the learner
confirms they saved it. On another device, Use a code joins and merges. The
section shows last synced time, Sync now, Turn off on this device, and Delete
synced data. Learning never waits for sync.

**Code and keys.** The code is 128 random bits plus a checksum in Crockford
base32, grouped for reading. HKDF-SHA-256 derives a vault id, an access token
and an AES-256-GCM key. Only the id and token are sent; the server stores the
token's SHA-256. Progress is validated, compressed, then encrypted with a fresh
nonce per upload, with the vault id and format version as authenticated data.
The code is stored in IndexedDB, and never appears in a URL, log or backup.

**What syncs:** cards, review events, recitation results, My list, and learning
preferences. Theme, unfinished recitations and the sync code stay on the device.

**Merge.** Deterministic and order-independent:

- Review events and recitation results: union by id.
- Cards: union by id. For the same card, the latest `lastReview` wins, then
  higher `reps`, then larger serialised schedule; `introducedAt` is the earliest.
  If both devices reviewed one card offline, both events are kept and the later
  schedule is used.
- My list entries: `{ nameId, saved, updatedAt }`, latest wins, so removals sync.
- Preferences: latest `updatedAt` wins as a group.

Merging re-reads local data inside the same IndexedDB transaction that writes,
so an answer given during sync is not lost.

**When.** On open, on return to the app, 10 seconds after the last change, and
on Sync now. Failures retry with backoff and show a quiet status, not a toast.

**API** (`functions/api/vault/[id].ts`, same origin, bearer token):

| Call                         | Result                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET`                        | Ciphertext and revision; 404 unknown, 410 deleted                                                   |
| `PUT` with expected revision | New revision, or 409 when stale; revision 0 creates                                                 |
| `DELETE`                     | Removes the data and leaves an empty marker, so other devices turn sync off instead of re-uploading |

On 409 the client pulls, merges and retries up to three times. On 404 for a
previously synced vault, it re-creates it from local data. On 410 it turns sync
off locally and keeps all local progress. A wrong token gets 404. Updates use
one conditional SQL statement so two writers can't both succeed.

**Limits and abuse.** Ciphertext is capped at 1.5 MB. Above that the client
omits the oldest review events from the upload; cards and local history are
unaffected. Creating a vault is limited to 10 a day per network, using a
daily-keyed hash of the IP address that is deleted when sync is next used on a later day. Vaults unused
for 12 months are removed in small batches when new ones are created. If D1's
daily quota runs out, sync pauses and learning continues.

**Turning off** keeps the code on the device and offers Resume or Use a new code.
Delete synced data stays available while a code is stored **[Call]**.

**Importing a backup** while sync is on first turns sync off on that device and
says so, because merging would bring back the replaced progress. Turning it on
again then defaults to a new code. Undoing the import leaves sync off.

**Privacy text** in the app and README changes to: progress stays on the device
unless the learner turns on sync, in which case an encrypted copy the service
can't read is stored at Cloudflare. It also names the temporary IP hash and the
12-month removal. Cloudflare still sees ordinary connection data.

## 5. Data changes

- IndexedDB version 2 adds `recitations` and `saved` stores and needs no rewrite
  of existing records. Sync settings and an unfinished recitation live in `meta`.
- Backup schema version 2 adds recitations and saved Names. Version 1 files
  still import, with those empty.
- `ProgressRepository` gains atomic multi-card save, recitation and saved-list
  methods, and `mergeSnapshot`. Sync lives in `lib/sync/`; UI uses a hook.

## 6. Cloudflare

- Cloudflare becomes the intended production home; GitHub Pages stays the
  temporary review site and Vercel a supported alternative **[Call]**. Browser
  storage belongs to one address, so anyone already using another copy moves
  their progress with backup export and import; the docs say so.
- Generalise the GitHub Pages switch into a static export flag shared by both
  hosts. Vercel and GitHub Pages builds keep working; Sync is hidden there.
- `wrangler.jsonc`: output `out`, D1 binding `DB`, separate preview and
  production databases, SQL migrations in `migrations/`.
- `_headers` carries the security headers, service worker no-cache, a content
  security policy limited to this origin, and `noindex` unless
  `PUBLIC_LAUNCH=true`. Next.js inline scripts require `'unsafe-inline'` for
  scripts. Functions set their own headers, since `_headers` skips them.
- The service worker must ignore `/api/`; today it would cache those responses.
  Add the practice routes to offline saving.
- A GitHub workflow runs checks, then deploys: previews for pull requests from
  this repository, production only when started manually. It needs the owner's
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
- `docs/deployment.md` covers first setup, local running, rollback, and optional
  Cloudflare Access. `noindex` hides the site from search, not from people with
  the link.

Creating Cloudflare resources and the first deployment need the owner's login
and happen only with their go-ahead.

## 7. Testing

- Unit: session order, status, due counts, set boundaries, ordering, recitation
  scoring, merge (commutative, idempotent, associative), key derivation,
  encryption round trip and tamper rejection, migration, backups v1 and v2.
- API against local D1: create, update, stale revision, concurrent writers,
  wrong token, deletion, size cap, creation limit.
- Components: each interaction's keyboard path, reduced motion, and final state.
- End to end at phone and desktop sizes: learn, review, practise, recite,
  offline, backup, and two browser profiles syncing through `wrangler pages dev`.
- Automated accessibility checks on every route in both themes, and visual
  review of screenshots at 375, 768 and 1280 px.

## Build order

1. Foundation: data version 2, name-first engine, tokens and base components.
2. In parallel: practice screens; main screens and interactions; sync client and
   API; Cloudflare build and workflow.
3. Integration, accessibility and visual review, independent code review, docs.

Agents in step 2 own separate files. Shared files change only in steps 1 and 3.

## Left to the builder

Exact spring values, icons, wording within the existing voice, internal module
names, skeleton shapes, and how tests are split.
