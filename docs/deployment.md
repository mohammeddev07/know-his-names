# Deployment

Know His Names is a Next.js app with static pages. Learning happens entirely in
the browser, so any host works. Three are supported:

| Host                         | Use                                | Sync between devices |
| ---------------------------- | ---------------------------------- | -------------------- |
| [Cloudflare Pages][cf]       | Intended production home           | Yes                  |
| [GitHub Pages][gh]           | Temporary site for scholar reviews | No                   |
| [Vercel or any Node.js][ver] | Supported alternative              | No                   |

[cf]: #cloudflare-pages
[gh]: #scholar-review-deployment-github-pages
[ver]: #vercel

> **Before a public launch**, complete the religious content review in
> [content-review.md](content-review.md). The build succeeds with draft
> content, but unverified content must not be publicly launched.

## Cloudflare Pages

The app is exported as static files. One small function,
`functions/api/vault/[id].ts`, stores encrypted progress in a D1 database for
people who turn on sync. Everything fits the free plan.

### First-time setup

Everything here is done in the browser. It creates resources in your Cloudflare
account, so do it yourself. Dashboard labels were checked against Cloudflare's
documentation on 2026-12-31.

**In the [Cloudflare dashboard](https://dash.cloudflare.com)**

1. **Create the project.** Cloudflare needs a first upload, so make a folder on
   your computer holding one file, `index.html`, with any text in it.
   1. Open **Workers & Pages → Create application → Get started → Drag and drop
      your files**. Don't choose to import a Git repository: that kind of
      project builds by itself, and can't be changed to this kind later.
   2. Name it `know-his-names`, drop the folder in, and select **Deploy site**.
   3. Note the address it gives you. If you chose another name, change `name` in
      `wrangler.jsonc` too.
2. **Create two databases.** Open **D1 SQL database → Create Database** and
   create `know-his-names-preview`, then `know-his-names-production`. Copy each
   one's **Database ID**. Leave them empty: the workflows create the tables.
3. **Copy your account ID** from **Workers & Pages**, under **Account Details**.
4. **Create a token.** Open your profile icon **→ Settings → Account settings →
   Access management → Account API tokens → Create token**. Start from scratch
   with an account policy, and allow only **Cloudflare Pages: Edit** and
   **D1: Edit**. Copy the token: it is shown once.
5. **Make sync fail clearly.** In the project, open **Settings → Runtime → Fail
   open / closed** and choose closed. Otherwise, once the daily function limit
   is reached, sync requests are answered by the static site instead of an error.

**In the GitHub repository**

6. **Add the database ids.** Open `wrangler.jsonc`, select the pencil, and replace
   `REPLACE_WITH_PREVIEW_DATABASE_ID` and `REPLACE_WITH_PRODUCTION_DATABASE_ID`.
   Commit to a new branch and merge it into `develop`. The ids are not secret.
7. **Add the credentials.** Under **Settings → Secrets and variables → Actions**:

   | Tab       | Name                    | Value                                             |
   | --------- | ----------------------- | ------------------------------------------------- |
   | Secrets   | `CLOUDFLARE_API_TOKEN`  | The token from step 4                             |
   | Secrets   | `CLOUDFLARE_ACCOUNT_ID` | The account ID from step 3                        |
   | Variables | `CLOUDFLARE_SITE_URL`   | The address from step 1, starting with `https://` |

8. **Limit production.** Under **Settings → Environments**, create
   `cloudflare-production`. Under **Deployment branches and tags**, choose
   **Selected branches and tags** and add `release` and `develop` (rollbacks are
   started from `develop`). Add yourself as a required reviewer only if you want
   to approve each deployment by hand.
9. **Create the release branch.** In the branch menu on the **Code** page, type
   `release` and create it from `develop`. **This is the first release**: it
   deploys to production and creates the first tag.
10. **Protect the branches.** See below.

### Branch rules

Without these, GitHub shows failed checks but still allows the merge. Under
**Settings → Rules → Rulesets**, have one active ruleset for each branch:

| Setting                                    | `develop`         | `release`         |
| ------------------------------------------ | ----------------- | ----------------- |
| Require a pull request before merging      | On                | On                |
| Required approvals                         | 0 if you're alone | 0 if you're alone |
| Allowed merge methods                      | Any               | **Merge** only    |
| Require status checks to pass              | `Ready to merge`  | `Ready to merge`  |
| Require branches to be up to date          | On                | **Off**           |
| Restrict deletions, and block force pushes | On                | On                |

GitHub doesn't let you approve your own pull request, so requiring an approval
would lock out someone working alone. `Ready to merge` can be picked once it has
run on a pull request. `release` gets a merge commit each time that `develop`
doesn't have, so there "up to date" would ask for a needless merge back.

### Running it locally

```bash
npm run build:cf
npm run preview:cf   # http://localhost:8788, with a local database in .wrangler/
```

No Cloudflare account is needed. `preview:cf` applies migrations to the local
database first. `npm run test:functions` tests the vault API in the same runtime.

### Releasing

```text
feature branch ──pull request──▶ develop ──pull request──▶ release ──▶ production + tag
                 checks, preview           checks, preview             checks again
```

1. **Pull request into `develop`.** `pull-request.yml` runs lint, types, format,
   unit, API and end-to-end tests and the Cloudflare build on the merged result.
   `Ready to merge` passes only if all of them do. It also deploys a preview at
   `pr-<number>.<project>.pages.dev`. Forks are checked but get no preview.
2. **Pull request from `develop` into `release`**, merged with a merge commit.
   `release.yml` runs the checks again, applies pending migrations, deploys to
   production, then creates a tag and a GitHub release with notes.

The tag comes last, so each one is a version that went live. The first is the
version in `package.json`, and each later release adds one to the last number
(`v1.0.0`, `v1.0.1`). For a bigger step, raise `version` in `package.json`, for
example to `1.1.0`, in a pull request before releasing.

If something from the setup is missing, a release fails and says what. A preview
is skipped with a notice.

To deploy from your computer instead, which makes no tag, sign in with
`npx wrangler login`, then:

```bash
npm run deploy:cf:preview
NEXT_PUBLIC_SITE_URL=https://example.org npm run deploy:cf:production
```

That assumes the project's production branch in Cloudflare is called `main`. The
workflows look the name up.

### Rolling back

1. Find the version under **Releases** on GitHub.
2. Open **Actions → Rollback → Run workflow**, leave the branch as `develop`,
   enter the tag, for example `v1.0.3`, and run it.

It builds that version again with the current repository variables and deploys it.
The `release` branch doesn't change, so **the next merge into it deploys the newer
code again**: fix or revert the problem in `develop` first.

For something faster, open the project's **Deployments** in Cloudflare and choose
**Rollback to this deployment** on an earlier production deployment.

Neither changes the database. D1 Time Travel can restore it to any minute of the
last 7 days on the free plan, but it discards every sync made since, so use it
only for real data loss. Devices keep their own progress either way.

### Migrations

SQL files in `migrations/` are applied in order, once each, just before a
deployment: to the preview database from pull requests, and to production from a
release. All pull requests share the preview database, so once a migration has
been in one, add a new file rather than editing it. A rollback doesn't undo
migrations, so write them so that the previous version of the code keeps working.

### Search engines and private access

Every page is sent with `noindex` unless the build has `PUBLIC_LAUNCH=true`
(for GitHub, a repository variable with that name). Set it only after the
content review. Previews stay hidden even then. `robots.txt` still allows
crawling, because a crawler that is kept out never sees `noindex`.

`noindex` hides the site from search results, **not from people who have the
link**. To restrict who can open it, use Cloudflare Access:

- For previews, choose **Enable access policy** under the Pages project's
  **Settings → General**.
- The production address needs its own Access application. See Cloudflare's
  [known issues](https://developers.cloudflare.com/pages/platform/known-issues/#enable-access-on-your-pagesdev-domain)
  for the steps.

Access covers the sync API too, and sync pauses when a visitor's sign-in
expires. Installing the app may not work behind Access, because browsers request
the manifest without cookies.

### Limits

Free plan, checked 2026-12-31:

| Limit                               | What it means here                                   |
| ----------------------------------- | ---------------------------------------------------- |
| 20,000 files of up to 25 MiB        | The export has under 1,000                           |
| Static requests: unlimited          | Opening and using the app                            |
| 100,000 function requests a day     | Sync requests only                                   |
| 10 ms of processing per request     | The function avoids slow conversions of large vaults |
| 500 MB per database                 | At least 300 vaults of the largest size (1.5 MB)     |
| 100,000 database rows written a day | A sync upload writes one or two, a new vault several |

When a daily limit is reached, sync pauses until it resets at 00:00 UTC and
learning continues.

The API allows 10 new vaults a day for each network. It counts them with a keyed
hash of the address. The key and counts are deleted by the first sync activity
on a later day. Vaults unused for 12 months are removed, 20 at a time, whenever
a new one is created. Deleting synced data leaves an empty marker. The encrypted
copy can still be recovered by the account owner through Time Travel for 7 days.

## Moving progress to another address

Progress belongs to the address it was made on. Someone who used the GitHub
Pages or Vercel copy won't see it on Cloudflare until they move it:

1. At the old address, open **Settings** and export a backup.
2. At the new address, open **Settings** and import that file.

Keep the old address online until people have moved. The same applies when a
custom domain replaces the `pages.dev` address.

## Scholar review deployment (GitHub Pages)

This is a **temporary** deployment so qualified reviewers can use the app and
review the religious content directly, before the public launch. It is not the
production release, is not announced publicly, and does not mark the content
review or the launch complete.

### What's different from production

- `next build` runs with `output: "export"` (a static export, no server) and
  `basePath` set to `/<repo>`, since a GitHub Pages project site is served at
  `https://<owner>.github.io/<repo>/`. This is wired through
  `next.config.ts`, gated on `GITHUB_PAGES=true` so it never affects the
  other builds.
- The app's local-first IndexedDB/FSRS behavior, the PWA manifest and the
  offline service worker are unchanged and still work, now resolving every
  in-app URL under the `/<repo>` sub-path (`lib/site.ts`'s `BASE_PATH`, the
  service worker's own `self.location`-derived base path).
- Next's `headers()` security headers and default `next/image` optimization
  are unsupported by a static export and are skipped for this build only;
  they still apply to the Vercel deployment.
- Sync is not available, and the site is not hidden from search engines.
- Content status: reviewers should assume **every** Name is still `pending`
  — see [content-review.md](content-review.md) for the current audit and the
  25 open questions that need a qualified decision. Nothing on this
  deployment should be treated as finally verified.

### Deploying

1. In the repository's **Settings → Pages**, set **Source** to
   **GitHub Actions** (one-time setup).
2. Run the **Scholar review deployment (GitHub Pages)** workflow from the
   **Actions** tab (`workflow_dispatch`, so it never deploys automatically on
   a push). It runs `npm run check`, builds the static export with
   `NEXT_PUBLIC_BASE_PATH` and `NEXT_PUBLIC_SITE_URL` set for the repository,
   and publishes `out/` via `actions/deploy-pages`.
3. The review URL is `https://<owner>.github.io/<repo>/` (printed as the
   workflow's deployment URL).
4. Re-run the workflow after any content or code change reviewers should see;
   it is not automatic.

To build the same export locally first:

```bash
GITHUB_PAGES=true \
NEXT_PUBLIC_BASE_PATH=/know-his-names \
NEXT_PUBLIC_SITE_URL=https://<owner>.github.io/know-his-names/ \
npm run build:gh-pages
# serve out/ with any static file server to check it before pushing
```

### Reporting corrections

Reviewers should report corrections to **cntc.mak@gmail.com** with the Name
and a source or reference to check (also shown in-app on the Sources page's
Corrections section), or through the project's public repository. See
[content-review.md](content-review.md) for how a review gets recorded. Do
not edit `content/names/names.json` or `content/sources/sources.json`
directly from feedback without going through that review process.

### Known limitation

The offline app shell precaches the same route list either way, but under a
GitHub Pages sub-path a route not yet visited may fall back to the "you're
offline" page instead of a cached copy if opened while offline. This only
affects the temporary review build's offline mode, not the online experience,
and not the Cloudflare or Vercel deployments.

## Environment variables

All are read when building.

| Variable                     | Required         | Purpose                                                                                              |
| ---------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`       | Yes (production) | Public origin, e.g. `https://knowhisnames.app`. Used for canonical URLs, the sitemap and Open Graph. |
| `NEXT_PUBLIC_REPOSITORY_URL` | No               | Public repository. Shown on the Sources page for corrections.                                        |
| `PUBLIC_LAUNCH`              | No               | Cloudflare only. `true` lets search engines list the site.                                           |
| `STATIC_EXPORT`              | Set by scripts   | `build:cf` sets it to export static files.                                                           |
| `NEXT_PUBLIC_SYNC_ENABLED`   | Set by scripts   | `build:cf` sets it to offer sync. Don't set it for hosts without the vault API.                      |
| `GITHUB_PAGES`               | Set by scripts   | `build:gh-pages` sets it to export for GitHub Pages.                                                 |

## Vercel

1. Import the repository in Vercel. The framework is detected as Next.js.
2. Set `NEXT_PUBLIC_SITE_URL` (and optionally `NEXT_PUBLIC_REPOSITORY_URL`)
   for Production.
3. Deploy. HTTPS is automatic, and it is required for the service worker and
   for installing the PWA.
4. Add the custom domain under **Settings → Domains** when it's available,
   then update `NEXT_PUBLIC_SITE_URL` and redeploy.

Each deploy gets a new service worker version (keyed on the commit), so
returning visitors switch to the new build and old offline caches are
removed.

## Any Node.js host

```bash
npm ci
NEXT_PUBLIC_SITE_URL=https://example.org npm run build
npm start            # serves on port 3000; put it behind HTTPS
```

## Smoke test the public URL

After each production deploy, run the critical journey against the live site:

```bash
PLAYWRIGHT_BASE_URL=https://example.org npm run test:smoke
```

This checks that a new visitor can learn, review with every rating, reload,
export a backup, clear their data, import the backup and get their progress
back, and that the app works offline.

## Monitoring

The app deliberately ships no analytics or error-tracking scripts. Errors are caught by calm in-app error screens and logged only to the
browser console. If monitoring is added later, collect only what is needed to
understand product quality, and update the Privacy section on the Sources
page.
