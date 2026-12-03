# @yc/scrapers

TypeScript service that writes **JSON under `data/federal/`, `data/provincial/`, and `data/municipal/`**, exposes **`GET /health`**, **`GET /all`**, **`GET /diff`**, **`GET /federal/:slug`**, **`GET /provincial/:slug`**, **`GET /municipal/:slug`**, and **`GET /municipal/:slug/diff`** (same auth as `@yc/mq` when `API_TUNNEL_SECRET` is set), and provides **CLI commands** to run scrapers (use your platform scheduler—e.g. Dokploy—to run `scrape:all` on a cadence).

After each **successful** scrape, the service fetches the live YouCount snapshot (`currentUrl`), compares it to the scraped reps (same logic as admin-amplify rep sync), and stores **`currentSource`**, **`diff`**, and **`diffError`** on the same run JSON. **`GET /diff`** returns those embedded diffs for every registered scraper in one response (no per-slug diff routes).

Each scraper has a short **`slug`** (e.g. `senator`, `bc`) and a **`gov_level`** (`federal` or `provincial`, matching the `data/` subdirectory). Register them in `src/constants.ts` and `src/registry.ts` (registry key === slug).

## Storage layout

Under `DATA_DIR` (default `./data` next to the process cwd, or `/data` in Docker):

- `federal/<slug>.json` — e.g. `federal/senator.json`
- `provincial/<slug>.json` — e.g. `provincial/bc.json`

Each write replaces that file. On success the JSON includes `data` (reps array), optional **`diff`** (`added` / `deleted` as rep arrays, **`changed`** as `{ name, first_name, last_name, updated: { field, old, new }[] }`), **`currentSource`**, and **`diffError`** when the YouCount comparison could not run. On error, `status` is `error` and `error` has the message. Persisted records use `gov_level`, `slug`, and `id` in the form `<gov_level>/<slug>`. Older files may still contain `tier`; reads map that to `gov_level`.

The `data/` directory is **gitignored** (see repo `.gitignore`).

## Requirements

- Node 22+

## Environment

- `DATA_DIR` — JSON storage root. Defaults to `./data` under cwd locally; **Docker image defaults to `/data`** (must match your volume mount).
- `PORT` — HTTP port (default `3101`).
- `SCRAPE_ON_STARTUP` — when `true`, runs `scrape:all` in the background after HTTP starts (repopulates a fresh volume).
- `BC_REFRESH_MS` — interval for the built-in BC MLA and municipal refresh in milliseconds (default `21600000`, six hours); `0` disables it.
- `YT_PARTY_MONITOR_MS` — interval for the independent Yukon party-page monitor in milliseconds (default `21600000`, six hours); `0` disables it.
- `API_TUNNEL_SECRET` — optional; when set, protects `/all`, `/diff`, `/federal/*`, `/provincial/*`, and `/municipal/*` (not `/health`) like `@yc/mq`.

## Docker / Dokploy (persistent data)

Scrape results are **files on disk**, not in the image. If the API is empty after redeploy, the container is almost always reading/writing the **wrong path** or **no persistent volume**.

**Required for production:**

1. Mount a **persistent volume** at **`/data`** on the long-running service.
2. Set **`DATA_DIR=/data`** (default in the Docker image; do not omit in Dokploy).
3. Run **`node dist/runAll.js`** on a schedule (or set **`SCRAPE_ON_STARTUP=true`** once after first deploy).
4. Any scrape cron/job must use the **same** `/data` volume as the HTTP service.

On startup the service logs: `DATA_DIR=/data (N run files on disk)`. If `N` is 0 after redeploy, the volume is not attached or points at an empty directory.

## Docker Compose

From `apps/scrapers`:

```bash
docker compose up --build
```

- **scrapers**: HTTP on **`3101`**, JSON on named volume **`scrapers_data` → `/data`** (`DATA_DIR=/data`). Use bind mount `./data:/data` instead if you prefer a local folder.
- **Scheduled full refresh:** run **`node dist/runAll.js`** (same image, same `DATA_DIR`) from Dokploy or `docker compose run --rm scrapers node dist/runAll.js`. If external jobs or multiple service replicas share the volume, set `BC_REFRESH_MS=0` and arrange BC and full refreshes so they never overlap: the built-in lock coordinates jobs only within one service process.

### HTTP API

- `GET /health` — no auth
- When `API_TUNNEL_SECRET` is set, use `Authorization: Bearer <secret>` or `x-cloudflare-worker-secret: <secret>` (same as mq) for the routes below.
- `GET /all` — list `{ gov_level, slug, enabled }` for each registered scraper (JSON body still uses the `scrapers` array key)
- `GET /diff` — `{ generatedAt, scrapers }` where each row has `gov_level`, `slug`, `status` (`success` | `error` | `missing`), `finishedAt`, `currentSource`, and the embedded `diff` / `diffError` from disk (same fields as on each run file when present)
- `GET /federal/:slug` — stored run JSON as `{ run }` (`404` if unknown slug or no file yet)
- `GET /provincial/:slug` — same for provincial scrapers
- `GET /municipal/:slug` — stored scrape run JSON as `{ run }` (`404` if unknown slug or no file yet)
- `GET /municipal/:slug/diff` — per-council diff vs YouCount (`added` / `deleted` / `changed` with matching `counts`; not the national `combined` aggregate)
- `GET /municipal/:slug/source-review` — BC-only, on-demand review of an independently readable municipal council page against CivicInfo's latest general-election results, when both sources are available; this is not a YouCount diff.

Example:

```bash
curl -s http://127.0.0.1:3101/health
curl -s http://127.0.0.1:3101/all
curl -s http://127.0.0.1:3101/diff
curl -s http://127.0.0.1:3101/federal/senator
curl -s http://127.0.0.1:3101/provincial/bc
curl -s http://127.0.0.1:3101/municipal/calgary-city-council
curl -s http://127.0.0.1:3101/municipal/kelowna-city-council/diff
```

## Monorepo scripts

From repo root:

```bash
pnpm install
pnpm --filter @yc/scrapers dev
pnpm --filter @yc/scrapers scrape senator
pnpm --filter @yc/scrapers scrape bc
pnpm --filter @yc/scrapers scrape:all
pnpm --filter @yc/scrapers build
pnpm --filter @yc/scrapers start
```

After `build`, production one-off / scheduled runs: **`node dist/runAll.js`** (all scrapers) or **`node dist/runOnce.js <slug>`** (single scraper); set `DATA_DIR` / `cwd` the same as the HTTP container if they share JSON on disk.

## Verify a run

```bash
ls -la apps/scrapers/data/federal/
ls -la apps/scrapers/data/provincial/
```

## Yukon MLAs

Run `pnpm scrape yt` (or `node dist/runOnce.js yt` after building). Until
automated access to the Assembly is available, Yukon uses the manually
reviewed [static roster](src/provincial/ytSnapshot.json). Names, districts,
parties and profile links were reviewed against the Assembly's current member
page on December 3, 2026; phone numbers were checked against its indexed
contact table, whose latest publication time could not be established. Emails
and photos could not be verified and are omitted or blank. The run record and
`/diff` expose `dataSource` with the snapshot review date and source URLs; a
new run time does not mean the roster was checked again.

The comparison includes a manual-review notice: verify all proposed additions,
deletions, and changes against current official records before applying them.
Review and update the snapshot and its `reviewedAt` date when membership
changes. The one-off command exits nonzero if the YouCount comparison fails.
The original live Assembly scraper remains in `src/provincial/yt.ts` for a
future restoration after its official endpoints can be reached and verified.

Do not use the Python `ca_yt` endpoint as proof of a fresh Assembly roster. As
checked on December 3, 2026, the application's default [Python scraper source](https://github.com/dbiel-77/scrapers-ca/blob/master/ca_yt/people.py)
contains a fixed member list, though the deployed source version has not been
verified. The [API view](https://github.com/Glocal-Open-Source/scrapers_ca_app/blob/main/reports/views.py)
reads stored database records. A recent job report only shows that the job ran;
it does not establish that the Assembly website was consulted or that departures
were detected. An approved, tested route to the official site or a current
official data feed is still needed for an unattended Yukon comparison.

YouCount currently has only the old Yukon electoral boundaries. Yukon diffs
preserve IDs when a uniquely named MLA changes districts and include a review
notice; do not apply them without addressing the boundary mismatch. See
[Yukon electoral boundaries](docs/yukon-boundaries.md).

### Yukon party-page review monitor

The HTTP service separately checks the Yukon Party, Yukon NDP and Yukon Liberal
Party caucus pages on startup and every six hours by default. This works
independently of the Assembly scraper and its Cloudflare errors. The first
successful check of each page establishes an observation baseline; a later
name appearing or no longer being listed, or a change in a member's listed
district, creates a persistent review alert.
A failed page check records an error and retains that party's last successful
names and existing alerts. Party pages can be stale, incomplete or omit
independents: these are page changes, not confirmed appointments or departures.
The monitor does not scrape contact details, update YouCount or modify the
Yukon scraper's executable diff.

- `GET /provincial/yt/party-monitor` returns each source's latest status,
  observed names, last successful time, and unacknowledged alerts. The Yukon
  entry in `GET /diff` also includes `partyMonitor`, even if its official
  scrape failed. A log message is emitted for each detected change; this does
  not send email or push notifications.
- `POST /provincial/yt/party-monitor/check` requests an immediate check.
- `POST /provincial/yt/party-monitor/ack` with JSON `{"ids":["<alert id>"]}`
  acknowledges only the selected reviewed alerts. Alerts otherwise remain
  visible across polls and restarts.

These routes use the existing API authentication. State is stored in
`DATA_DIR/monitor/yukon-party.json`, so mount the same persistent volume used
by the service. The scheduler and manual checks serialize within one process;
run only one service scheduler against a given volume, or set
`YT_PARTY_MONITOR_MS=0` on other instances and avoid concurrent manual checks
from them. A page can return a partial or outdated roster without a detectable
error, so always verify alerts against authoritative records.

## British Columbia municipal councils

For an individual BC council, `GET /municipal/:slug/source-review` checks its
municipal page and CivicInfo's election results as separate sources. It reports
names seen only on one side, possible role changes and ambiguous matches for
human review. Each source's URL, check time and failure are returned. An
unavailable or incomplete source never produces a comparison. CivicInfo's
election results describe the election, not necessarily the present council:
vacancies, by-elections, later changes and stale webpages require separate
verification. This route does not update YouCount or the existing council
diff. It runs on demand and does not send alerts or automatically compare every
council. Councils without a separate page parser are explicitly unavailable.
As of December 3, 2026, this review has a municipal-page parser for 144 of 161
registered councils, including review-only parsers for Port Edward and Logan
Lake; actual reachability may vary. The other 17 are explicitly unavailable.
For review it reads the CivicInfo index and the individual municipality's
unofficial election results page, rather than its separate officials directory.
The review shares simultaneous requests for the same council and limits
in-flight source requests to six per process; a busy source returns an error
to retry rather than queuing unbounded work. A 30-second response timeout does
not cancel an underlying municipal request, so its slot remains occupied until
that request completes or fails.

Run `pnpm scrape:bc-municipal` (or `node dist/runBcMunicipal.js` after building) to refresh all registered BC councils and their YouCount diffs. Each council uses the existing `data/municipal/<slug>.json` format. The `bc` command is for provincial MLAs.

The HTTP service also refreshes BC MLAs and municipal councils at startup and every six hours by default. This is polling: results can only change after the official source publishes an update and a subsequent successful refresh. The interval can be configured or disabled with `BC_REFRESH_MS`. Run only one scheduler for a data volume. A failed or incomplete BC refresh keeps the last successful roster in the existing run JSON with `status: error`, records its successful timestamp in the error, and emits no diff from the failed run. Verify `status` and `diffError` when consuming results.

The council register covers the 161 mayor-and-council contests in the [CivicInfo BC municipal directory](https://localelections.ca/results/index_m.html). Where verified municipal directories are available, the scraper reads the current council page on each refresh and checks the roster for missing or duplicate seats. Other councils still use election returns, which do not reflect later by-elections or vacancies; their source URL is recorded on each run. A complete directory can itself be outdated, so a name missing from it is not by itself proof of departure. Directory and contest sources are registered in `src/municipal/index.ts`. The municipal diff also checks YouCount's older province-wide organization by census subdivision.

As of December 3, 2026, 142 councils use municipal directories and 19 use election results. The latter are refreshed on the same schedule, but cannot reflect subsequent council changes until a reliable current source is added. The [live-source review](docs/bc-live-source-review-2026-12-03.md) records the remaining municipalities, links and obstacles. Refreshing scraper JSON and diffs does not itself apply changes to YouCount.

A BC seat enters `deleted` only when the scraper can confirm the departure and validate the local roster. An election result alone leaves the old YouCount ID pending. A successful council comparison can have a review note in its existing `diffError` field. The note lists the IDs retained and any possible duplicate additions withheld for review. A failed or incomplete scrape contributes no deletions. A councillor who becomes mayor keeps the matched ID, and the role change appears in the mayor diff.

The [December 2, 2026 municipal review](docs/bc-municipal-review-2026-12-02.md) lists all 526 previously held IDs by municipality. It includes the city sources, name variants, confirmed departures and cases that still need evidence. A verified name can match a future unclaimed seat under the same ID. A departure from this audit applies to a successful scrape dated December 2 in British Columbia with the same source and full set of names and offices. A later election-only scrape requires fresh municipal evidence. If an old stored run is served on a later day, the service rechecks its timestamp before returning cached departures. IDs without current evidence stay in the existing manual-review note until a current roster is confirmed. For Sun Peaks and Lake Country, a new scrape of the municipality’s own directory can reconfirm the same complete roster. The [machine-readable decisions](src/municipal/reviews/2026-12-02.json) contain the original IDs and links to the source records.

Run the municipal regression tests with `node --import tsx --test test/*.test.ts`.
