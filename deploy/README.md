# Deployment probe evidence

The post-deploy probe compares served bytes with the checksum manifest of the
built site. A persistent mismatch fails the probe; recording more detail does
not change the required paths, retry window, or rollback decision.

New receipts include `probes.mismatch_details`. Each entry records the URL,
`expected_sha256` from the manifest, `served_sha256` from the response body, and
available cache headers: `age`, `cache-control`, `date`, `etag`, `last-modified`,
`via`, `x-cache`, `x-cache-hits`, `x-served-by`, and `x-proxy-cache`. Other response
headers, including cookies, are not stored. Older receipts without this field
remain readable and retain their original digest.

Compare the served hash with the previous and candidate generations before
attributing a mismatch to stale caches or generated content. Cache headers alone
do not establish the cause. A re-probe after a later deployment cannot prove
which bytes a historical deployment served.

Run `npm run test:deploy` to check mismatch evidence, receipt serialization, and
rollback behavior. `npm run deploy -- probe` writes `deploy-work/probe.json`;
`npm run deploy -- receipt` includes that evidence in the deployment receipt.

`npm run test:deploy` also runs an isolated real-process `gh` stub smoke test
covering class transitions, unchanged creation bodies, closure and markers.

## Documentation source

Deploys build the documentation from the release pin in `release-pin/`, so a
`core-bundle` dispatch no longer changes the published documentation; the
Explorer, result summaries and deploy gates still use the newest bundle.
Reverting a pin is a revert pull request on `main`.

## Plans companion privacy

The privacy gate scans the built artifact. Besides secrets and credentials, it
parses every `*.plans.json` in the artifact, which is where the core bundle's
per-result plans companions are published under `results/data/bundles/`, and
rejects any string or object key that holds a local filesystem path: a
`~`, `/Users`, `/home`, `/root`, `/private`, `/var/folders`, `/var/run`,
`/Volumes`, `/tmp`, `/mnt` or `/opt` path, any Windows drive letter path, or a
UNC path with backslashes or forward slashes. `<redacted>` and the bare `/data`
and `/output` placeholders pass. This mirrors the detector in core's
`benchbox/validation/bundle.py` (`PRIVATE_LOCAL_PATH_RE` and the neutral
placeholders) and lives in `deploy/gates/local-paths.ts`; keep the two in step.
The check does not flag every absolute path.

The gate also compares that detector with the `path_privacy` contract in the
bundle's `doc-contracts.json` and fails on any difference. A deploy or
redeploy whose bundle has no `doc-contracts.json`, or one without
`path_privacy`, fails the gate. A rollback fetches no bundle, so it skips this
comparison and says so in the gate result; the secret, credential and
local-path scans still run on the restored artifact.

`SITE_PRIVATE_PATH_ROOTS` adds run-specific data or output directories to
reject, separated like `PATH` entries. A finding names the file and the field,
never the path, and a companion that is not valid JSON fails closed.

The gate covers only companions inside the artifact it is given. A companion
hosted elsewhere and fetched through a result's download URL, and anything
ingested after the build, is outside it. Other JSON files and the DuckDB
snapshot are not checked for local paths.

## Gates on a rollback

A rollback re-runs only the gates that read the restored bytes themselves:
privacy, Explorer compatibility and the origin check. It skips the links and
snapshot digest gates, which compare the artifact with current repository
inventory and the deployed snapshot, because a restored artifact passed them
when it was first deployed. The links allowance file is not read.

## Rolling back past the docs removal

Core no longer ships `docs` or `downloads` bundle members, and this site
verifies only bundle schemas 4, 5 and 6. To return to pages from before the
removal, dispatch a rollback with the `receipt_run_id` of a deploy from before
it: the run restores that built artifact and needs no bundle. The artifact
exists only inside the rollback window (see "Artifact retention"), so a deploy
from before the removal is out of reach once it is older than that window. A
rebuild from an older core revision does not restore them, because the site no
longer reads those members, and schema 3 bundles are rejected.

## Holding a rollback

A rollback restores an older generation but does not stop later runs. A
`core-bundle` dispatch or a push to `main` that resolves, builds and passes
every gate deploys a newer generation over it. The hold is to unset the
repository variable `SITE_DEPLOY_TARGET`. Only the owner changes repository
variables.

1. Dispatch the rollback while the variable still matches the target of the
   receipt: `gh workflow run deploy.yml -R BenchBox-dev/benchbox-site --ref
   main -f mode=rollback -f receipt_run_id=<receipt run>`. The run looks the
   receipt up among those recorded for the current `SITE_DEPLOY_TARGET`, so a
   receipt recorded for another target is refused, and only the `deploy`
   job, which needs `rehearsal` or `production`, publishes it. The lookup
   loads that run's receipt and reads only the deployment named by its
   `deployment_id`, which must be a github-pages deployment with a success
   status recording the run and the receipt hash.
2. Wait for the rollback run to finish and its probes to pass.
3. Unset `SITE_DEPLOY_TARGET`. Later runs, including `core-bundle`
   dispatches, still resolve, build and gate, then stop before the `deploy`
   job and write a summary saying nothing was deployed.
4. To resume, set the variable back to the recorded target and dispatch
   `mode=deploy` or wait for the next bundle. A candidate bundle must not be
   older than or diverged from the deployed core commit; see "Bundles behind
   the deployed one".

Unsetting the variable before step 2 completes leaves the rollback run
without a `deploy` job, so nothing is restored.

## Artifact retention

The rollback window is 14 days: a rollback can restore any deploy whose run is
at most 14 days old. Each deploy run uploads three artifacts, with these
retentions and readers:

| Artifact | Retention | Readers |
| --- | --- | --- |
| `site-artifact-<run>` (about 126 MB) | 14 days | `build` job, step "Restore the receipt's artifact": a rollback downloads the artifact of `receipt_run_id` with `gh run download`. `deploy` job: downloads its own run's artifact moments later. `visual.yml`, step "Download the deployed artifact": downloads the live generation's artifact on each pull request run. `rollback-decision` (the "Dispatch the rollback" step): the automatic rollback targets the previous live generation, whose artifact the rollback run then restores. |
| `deploy-work-<run>` (about 2 KB) | 14 days | `deploy` job: downloads its own run's work files. A re-run of a failed `deploy` job reads it again, and that re-run also needs `site-artifact-<run>`, so a longer retention than the artifact's would serve no reader. Nothing else reads it; the files are also kept for triage of a failed run. |
| `site-deploy-receipt-<run>` (under 1 KB) | 90 days | `downloadReceipt` in `deploy/lib/github.ts`, through `resolve`, `recheck`, `deployed` and the rollback lookup, in every `deploy.yml` and `visual.yml` run. Each run reads the receipt of the live generation, which is as old as the last successful deploy, so no run bounds how late it is read. It is kept at 90 days and is too small to matter for storage. |

The live generation's artifact is read by `visual.yml` and by an automatic
rollback, so both need a successful deploy within the last 14 days. Deploys in
the 40 days before this window was set were never more than two days apart.
The `build` job's and the `deploy` job's `npm ci` both run npm and both import
`parse5` through `deploy/cli.ts`, so both keep the `setup-node` npm cache; the
other jobs in `deploy.yml` do not restore it.

## Deployed-generation lookup

`resolve`, `recheck` and the visual workflow find the deployed generation by
reading deployments newest first and stopping at the newest success status
recorded for the current `SITE_DEPLOY_TARGET`. A status without a target is
resolved by loading its receipt, only when it is reached before a match. The
scan stops after three pages of 100 deployments; a miss inside that bound
fails with `ReceiptLookupBoundError` instead of reporting nothing deployed.
Each lookup logs `deploy lookup: <n> REST calls, <n> receipt loads`. API
failures log the route, status, rate-limit headers and the first 200 characters
of the message, and GET requests retry network errors twice.

Each deploy writes a receipt, uploads it with the artifact, and records its
digest on the GitHub Pages deployment. `npm run deploy -- deployed` prints the
current one.

## Choosing the core bundle

Core's site-inputs runs are created in the order Trunk finishes, not in commit
order, so run creation time does not say which bundle is newest. `bundle:fetch`
looks at the ten most recent successful `develop` site-inputs runs and takes the
unexpired bundle whose `core_sha` is newest by commit order, found with the core
compare API (at most nine compares, 20 API calls in all). A run also succeeds
without a bundle when core skips the build because a newer commit is queued. If
none of the ten has an unexpired bundle, the lookup continues through the 100
most recent runs (one API page) and takes the first one it finds. If there is
none, the run fails, unless a dispatch named a run, whose own bundle is then
kept. If two candidates have diverged, or a compare fails or returns an
unknown status, the run fails; divergence is class `diverged-bundle`.

A `core-bundle` dispatch names a run. If a recent bundle is a descendant of the
dispatched `core_sha`, the run deploys the newest descendant instead, which
also covers a newer dispatch that the `pages-deploy` concurrency group
replaced. The notice names both core commits. The dispatch's digest belongs to
the replaced bundle, so it is not compared; the replacement still passes the
bundle schema, digest and certification verification. Descendants that have
diverged from each other fail the run.

When a dispatch or a pinned core commit names a producing run, `bundle:fetch`
waits, up to ten minutes, only for that run's `build bundle` job and never for
the run's other jobs. It proceeds once that job has succeeded and the run lists
an unexpired bundle artifact, and fails if the job failed or was cancelled, is
absent from a completed run, or the artifact is missing.

The wait uses monotonic elapsed time and covers the API calls; an unfinished
success conclusion does not bypass completion. Each poll request uses the
remaining deadline as its fetch timeout.

## Bundles behind the deployed one

Core's site-inputs runs finish in the order Trunk finishes, not in commit
order, so a `deploy` run can resolve a bundle whose core commit is an ancestor
of the deployed one. `resolve` compares the deployed receipt's `core_sha` with
the candidate's and acts on the result:

- `ahead` or `identical`: the candidate deploys.
- `behind` and the deployed receipt's `site_sha` equals this run's commit:
  the run is superseded. It logs a notice naming both core commits, sets the
  build output `superseded=true`, skips the docs check, build, gates, artifact
  uploads and the `deploy` job, and concludes success. It opens no
  site-deploy-failed comment, closes no site-deploy-failed issue, and neither
  opens nor closes a core site-bundle-undeployed issue.
- `behind` and this run's commit is not the deployed one: the run deploys
  this site commit with the deployed core bundle. It fetches the bundle by the
  receipt's `core_sha` and fails closed unless its digest equals the
  receipt's `bundle_digest`. The notice names both core commits.
- `diverged`, an unknown status or a failed compare: the run fails and is
  reported. A diverged candidate has its own failure class, `diverged-bundle`.

A `rollback` run does not compare and behaves as before.

## Validator parity chain

When the corpus differs from the deployed one, the bundle's `validator_parity`
attestation must cover the change since the deployed core commit. `resolve`
accepts a parity `base` equal to the deployed `core_sha`, and also a `base`
that is a strict ancestor of it, provided the bundle's core commit is the
deployed one or a descendant of it. The parity range `base..core` then contains
`deployed..core`, so every bundle changed since the deployed commit was
validated. A producer that read an older deployed commit because the previous
site deploy had not started yet therefore no longer blocks the chain.

Both ancestry facts come from the core compare API with the run's token
(`base...deployed` must be `ahead`; `deployed...core` must be `ahead` or
`identical`). A base that is not an ancestor, a bundle core that is not a
descendant, a failed compare or an unreadable status refuses the run, and the
message names the recovery: dispatch core `site-inputs.yml` with
`parent_core_sha` set to the deployed `core_sha`.

## Deploy triggers

`.github/workflows/deploy.yml` runs on a push to `main`, on a `core-bundle`
dispatch from core, and by hand with `mode` set to `deploy`, `redeploy` (this
site commit with the core bundle that is live, fetched by the deployed
receipt's `core_sha` and checked against its `bundle_digest`; it fails when no
receipt is deployed; see "Redeploy") or `rollback` (restore the artifact of
the receipt run named in `receipt_run_id`).

## Redeploy

`mode=redeploy` builds this site commit with the core bundle that is live. It
reads the deployed receipt for the current `SITE_DEPLOY_TARGET`, fetches the
bundle by the receipt's `core_sha` and fails closed unless the fetched bundle
carries that `core_sha` and its digest equals the receipt's `bundle_digest`.
It never picks the newest bundle and runs no freshness compare. With no
receipt deployed for the target it fails with "redeploy needs a deployed
receipt".

## Post-deploy probe timing

The post-deploy probe compares served bytes with the artifact and repeats
every ten seconds for at most eleven minutes of monotonic elapsed time, which
covers the ten-minute `max-age` of the served pages while Pages and its CDN
still answer with the previous generation. The final probe runs at the
deadline, and a mismatch still present then fails the run. If the probes fail
after a deploy, the run dispatches at most one rollback to the last known good
receipt.

The probe also covers `/llms.txt` and the Markdown copies of the documentation
pages under `/docs/`: `/llms.txt` joins the manifest when the artifact has it
(an older artifact restored by a rollback has none), `.md` files are among the
sampled files, and both must be served as `text/plain` or `text/markdown`.
`scripts/probe-routes.mjs`, which the nightly availability check runs, requires
`/llms.txt` and `/docs/usage/installation.md` to answer 200 with those types.

## Failure reports

A failed run opens or updates a site-local `site-deploy-failed` issue, and a
later run that actually deploys successfully comments on it with the run URL
and the deployed core and site commits, then closes every open issue bearing
that label. A superseded run, a run with `SITE_DEPLOY_TARGET` unset and an
`expected_rejection` run neither open nor close it. A rollback does not close
it; the next successful deploy does.
Core-dispatched failures also relay to core under `site-bundle-undeployed`,
classified as producer-not-concluded, contract-version-mismatch,
snapshot-digest, probe-mismatch or infrastructure (including unknown errors).
Contract mismatches require updating the Explorer for the new contract. The
relay comments only when the latest reported class changes; a successful
deploy comments and closes only issues bearing that relay label.

Set the boolean `expected_rejection` manual input, or the
`client_payload.expected_rejection` dispatch field to `true`, for deliberate
negative probes such as wrong digests or runs before certification. The
explicit marker suppresses both local and core incident writes, including
success closure. Error text cannot set it. Unmarked failures always report.
This matches the core bundle reporter's `expected_rejection` input; it does
not bypass any deploy gate.

## Retries

Bundle and receipt downloads share three attempts, with delays of 5 and 15
seconds. Only HTTP 5xx and network failures retry. Each attempt starts with an
empty temporary download directory; digest, provenance and deploy gates remain
outside the retry boundary. Retry delays add at most 20 seconds.

The `gh` calls behind the failure reports and success closures above retry
with the same delays. In `deploy/relay-cli.ts` only a GitHub GraphQL "Something
went wrong" error, HTTP 5xx or a network failure in `gh`'s error output
retries. The inline `site-deploy-failed` report retries any failure of its
`gh issue list`, `gh issue comment` and `gh label create` calls, but creates
the issue in a single attempt, so a retry cannot open a duplicate issue.

`actions/deploy-pages` runs twice at most. Right after the upload, the Actions
runtime's artifact list can still lack the new `github-pages` artifact, and
the action then fails with `No artifacts named "github-pages"` before it
creates a Pages deployment. When the first attempt fails, the job waits 10
seconds and runs the action again; the job fails only when the retry fails
too.

## Other workflows

`.github/workflows/nightly-browser.yml` runs the Explorer `@smoke` suite on
Firefox and WebKit daily and on dispatch. A failure opens or updates the one
open issue labelled `t3:browser`.

`.github/workflows/next-bundle-compatibility.yml` checks `next` daily and on
dispatch against the newest certified core bundle. It checks the unreleased
docs and runs the Explorer browser suite, including a geometry check against
the actual results snapshot. The run summary names the `next` commit and core
bundle. Failures open or update an issue labelled `next-bundle-compatibility`.
This check does not deploy the site.

The Visual comparison workflow screenshots a PR's build and the deployed
artifact and reports the differences. It is advisory: it is not part of `ci`
and never fails on a difference.

## Link checks

The Nightly workflow's `links` job checks external links in `blog/`, `docs/`
and the site pages, including their `#fragment` anchors, with `.lychee.toml`,
which carries the scoped ignore policy for flaky and login-gated hosts and the
fragment allowlist for anchors that JavaScript builds. It then checks the
published documentation: every `/docs/` page in the `SITE_ORIGIN` sitemap,
with fragments, for links to that origin (the scoped policy's own-origin
exclusion yields to the check's include pattern). A 5xx answer is never
cached, so a passing server error counts once against the page it was found
on, not again for every page that links to the same target.
`scripts/check-published-links.mjs` accepts the failures whose target is in
`inventory/known-broken-links.json` and fails on any other. Either failure
opens or updates the `broken-links` issue.

## Retrying a Pages-side failure

A Pages-side failure is one where the artifact was fine and GitHub Pages did
not publish it. Recognise it by all of these:

- The `resolve, build and gate` job passed and the artifact has the same size
  and file count as the last good deploy.
- The `deploy, probe and record` job failed inside the `Retry the deploy to
  GitHub Pages` step after the first `Deploy to GitHub Pages` attempt also
  failed. Typical logs are `Current status: syncing_files` until `Timeout
  reached, aborting!` after the 10-minute `actions/deploy-pages` timeout, or
  `Deployment cancelled.` a few seconds after the deployment was created.
- The probe, receipt and rollback steps were skipped. No probe ran, so no
  rollback applies and nothing was deployed by that run.

Retry with a fresh dispatch, not a job rerun:

```sh
gh workflow run deploy.yml -R BenchBox-dev/benchbox-site --ref main -f mode=deploy
```

`gh run rerun --failed` cannot succeed. The first attempt's `github-pages`
artifact stays with the run and the rerun uploads another, so
`actions/deploy-pages` fails with `Multiple artifacts named "github-pages" were
unexpectedly found for this workflow run`. A new run starts with a single
artifact.

A `mode=deploy` dispatch on `main` builds the current `main` commit with the
bundle the run resolves: the newest certified bundle, or the live one when the
newest is older than the live one (see "Choosing the core bundle"). That is the
commit and bundle the failed run would have deployed unless `main` or core
moved since. If the failed run was a `core-bundle` dispatch, the fresh run
deploys the newest bundle rather than the dispatched one. Use `mode=redeploy`
instead when the bundle must stay the one that is live; see "Redeploy".

## Snapshot digest

While the corpus is unchanged, the deploy compares the candidate
`results.duckdb` with the deployed one by a canonical digest
(`deploy/lib/canonical-digest.ts`), because two builds of the same data differ
byte for byte. The invariant: the digest changes if and only if what a reader
of the snapshot sees changes.

Covered:

- every table and view in the `main` schema, by name
- every column's name and type, in declared order, so a schema change changes
  the digest
- every row of every column, including a column named `generated_at` if one
  ever appears; nothing is excluded
- view and index definitions (the SQL text)

Ignored:

- row order: rows are sorted by every column before hashing, because storage
  order is a build accident
- floating-point digits beyond the ninth significant digit: `DOUBLE`, `FLOAT`
  and `REAL` values are rounded to nine significant digits, which absorbs
  build-to-build noise without hiding a real change
- file layout, block sizes, statistics and anything else that is not content

Changing what the digest covers changes the digest of an unchanged corpus. The
next deploy after such a change fails the snapshot gate once, printing the
`old->new` pair. The owner reviews it and sets `SITE_SNAPSHOT_APPROVED_CHANGE`
to that pair and `SITE_SNAPSHOT_APPROVAL_REASON` to the reason.

## Artifact download 503s

Two deploy runs on 2026-10-30 failed with `HTTP 503: 503 Egress is over the
account limit.` while downloading `site-deploy-receipt-*` artifacts of about 830
bytes each: run 41061585379 (five responses, 13:29 to 13:30 UTC) and run
41087113431 (four responses, 17:59 to 18:00 UTC). Both exhausted the
`scripts/github-download.mjs` retries.

### Which limit it is

GitHub does not publish a per-organization, per-user or per-token artifact
egress limit, window or size. Checked and found silent on it: the Actions limits
reference on docs.github.com, the community threads below and the REST responses for this repository (`gh api -i` returns
only the `X-RateLimit-*` API limits, 5000 per hour for the token's user, which
never produce this message).

What the evidence says instead:

- The failing download URLs are `*.blob.core.windows.net/actions-results/...`,
  Azure Blob Storage accounts that GitHub owns and that serve artifacts for
  every customer.
- `Egress is over the account limit.` is the `ServerBusy` message of Azure
  Storage. Azure documents the quantity as a per-storage-account bandwidth
  target, not a quota with a billing window: a default maximum egress of 200
  gigabits per second for general-purpose v2 and Blob Storage accounts in the
  listed regions (including US regions) and 50 gigabits per second elsewhere
  (<https://learn.microsoft.com/en-us/azure/storage/common/scalability-targets-standard-account>).
- GitHub Support answered the same message on release downloads in December
  2021 by citing that Azure page, calling the error "pretty uncommon and usually
  transient" and later reporting the underlying issue resolved on its side
  (<https://github.com/lovell/sharp-libvips/issues/121>,
  <https://github.com/orgs/community/discussions/8535>).
- Both failures hit 830-byte receipts, and run 41061585379 was making roughly
  160 receipt downloads in a burst, so the failures cannot come from this
  repository's bytes. The 17:59 UTC failures fall inside the GitHub incident
  "Incident with Actions, Pages, and Webhooks" (17:50 to 19:23 UTC on
  2026-10-30, <https://www.githubstatus.com/>). The 13:29 UTC failures precede
  the 14:21 to 14:30 UTC burst of errors in the incident "Disruption with
  GitHub services" and match no posted incident.

So the "account" is GitHub's Azure storage account, shared with other
customers, and the limit is a shared bandwidth ceiling that this repository
cannot see or budget. The conclusion that it is not a quota on this
organization is an inference from the sources above; GitHub has not stated it
for artifacts.

### Download volume after the bounded resolver

Measured from PR #95's merge (2026-10-31T19:33Z) to 2026-11-02T01:50Z, a
little over 30 hours. Artifact sizes come from the run's artifacts API, and the
downloads per run from the workflows: a deploy run downloads the previous
receipt, the core bundle (about 1.7 MB), then its own site artifact (about
114 MB) and `deploy-work` in the `deploy` job; a visual run downloads the
receipt, the core bundle and the deployed run's site artifact (about 114 MB); a
CI run downloads the core bundle and two copies of the `site-inputs` artifact
(about 4 MB each). The `actions/deploy-pages` fetch of the Pages artifact
happens inside GitHub and is not measured.

| UTC day | deploy.yml runs and downloaded bytes | visual.yml runs and downloaded bytes | ci.yml | all |
| --- | --- | --- | --- | --- |
| 2026-10-31 (from 19:33) | 7 runs, 578.6 MB | 3 runs, 347.2 MB | 7 runs, 61.0 MB | 986.8 MB |
| 2026-11-01 | 15 runs, 1736.0 MB | 5 runs, 462.9 MB | 7 runs, 59.3 MB | 2258.3 MB |
| 2026-11-02 (to 01:50) | 1 run, 115.7 MB | none | 4 runs, 39.5 MB | 155.3 MB |
| Total | 2430.3 MB | 810.1 MB | 159.9 MB | 3400.4 MB |

Each deploy run that reached the `deploy` job and each visual run that finished
its download cost about 115.7 MB. Of the 3.4 GB, 3.19 GB (94%) is the site
artifact, downloaded 21 times by deploys and 7 times by visual runs. Runs, by
id:

- deploy.yml, 2026-10-31: 41234796636, 41234985080, 41236451245, 41241858304,
  41246532522 (115.7 MB each); 41236234670 was cancelled and 41250152375 failed
  waiting for a queued core run, before any download.
- deploy.yml, 2026-11-01: 41255737038, 41260766942, 41266033325, 41267558177,
  41268048597, 41268718722, 41269493289, 41273369086, 41308974234,
  41323370065, 41327620999, 41329424874, 41330361106, 41340742871,
  41356213545 (115.7 MB each).
- deploy.yml, 2026-11-02: 41364826047 (115.7 MB).
- visual.yml, 2026-10-31: 41234921529, 41236302717, 41239648221.
- visual.yml, 2026-11-01: 41266924328, 41268204879, 41269286687, 41307878521
  (115.7 MB each); 41269261702 was cancelled in its download step and is
  counted as zero, up to 114 MB.

No run in the window logged `Egress is over`, any `HTTP 5xx` or a download
retry: the logs of every deploy.yml, visual.yml and ci.yml run in the window
were searched. The only failed deploy run, 41250152375, failed in
`bundle:fetch` waiting for a producing core run that was still queued.

### Comparison and decision

The limit has no published size, so no usage fraction can be computed. Against
the Azure target, the busiest day (2.26 GB) is 0.09 seconds of a 200
gigabit-per-second account, and the 30 hours of the window would project to about 19 GB over seven
days, so this repository's downloads are not a plausible driver of a shared
ceiling. With no 503 in the window, no download-reducing change was made. If
503s recur, the first reduction is visual.yml: it downloads the 114 MB site
artifact on every pull request push, and comparing against the deployed
generation needs only the pages it captures.

### Seven days after the bounded resolver

From 2026-10-31T19:33Z to 2026-11-07T19:33Z, 238 deploy.yml, visual.yml and
ci.yml runs downloaded about 18.6 GB of artifacts: 14.5 GB through
`actions/download-artifact` (summed from the `Size:` each download logs) and
4.1 GB in 36 visual runs that fetched the deployed site artifact with
`gh run download` (summed from that artifact's size in the artifacts API).
Core bundle and receipt downloads, about 2 MB per run, are not included.

No run logged `Egress is over`, `ServerBusy` or an HTTP 5xx response. GitHub
returned no log for 20 runs, all cancelled: 17 before any job started and 3
after starting jobs, so their downloads are not counted. The 503s of
2026-10-30 did not recur, so the downloads stay as they are, and the
visual.yml reduction above remains the first change to make if they do.

To measure another window, list the runs of deploy.yml, visual.yml and ci.yml
with `gh run list -w <workflow> --json databaseId,createdAt,conclusion`, sum
the artifact sizes each run downloaded from
`gh api repos/BenchBox-dev/benchbox-site/actions/runs/<id>/artifacts`, and
search each run's `gh run view <id> --log` for `Egress is over`.
