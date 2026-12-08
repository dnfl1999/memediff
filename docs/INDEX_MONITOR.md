# Index Health Monitor

When enabled, the monitor runs hourly at minute 47 UTC on `main`. Both scheduled and manual runs read the current index, Pages jobs and operations issue. GitHub can delay or drop scheduled runs during peak loads.

The observe job uses GitHub's job token with read-only Actions, contents and issues permissions. It runs only in `dnfl1999/memediff` on `main`, with one workflow run active at a time. The prior workflow is paused. Before enabling it, confirm account safety and owner approval, then verify the read-only workflow on `main`. [Rollout requirements](../ROADMAP.md#staged-pages-rollout)

| Signal | Evidence and behavior |
| --- | --- |
| Consecutive refresh failures | Two or more scheduled attempts failed since the last successful refresh. A failed preparation or an upstream failure reported by the Forks health job counts. Skipped checks and unrelated Pages failures are excluded. |
| Expiring soon | The official record is in the final six hours of its 48-hour verification window. The 48-hour instant is still in this interval. |
| Expired | The official record is beyond the 48-hour instant. |
| Recovery | A newer official verification is published with a matching Pages run, successful index preparation and successful deploy. Old published timestamps and deployment success alone cannot satisfy recovery. |

The job summary links confirmed source runs and distinguishes the published fallback's diagnosis from the scheduled failure's evidence. Unreadable evidence is shown as unavailable. A GitHub access or rate-limit response stops further GitHub requests in that run.

The summary shows suggested actions for maintainer review, including recovery and any conflict with an existing locked or unmanaged issue. The maintainer handles issue updates manually. [GitHub schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

## Pages operation diagnostics

Scheduled Pages runs validate the public index and check the recent Forks listing before building. They skip deployment if the listing's candidate set is unchanged and all verification windows are current, or if refresh fails. New candidates and records near or past expiry still trigger exact verification. An index-only deployment requires a matching published source revision and checks the public index against the run and attempt after deployment. Code pushes and manual deployments use the full QA path and initialize the source revision marker.

The Pages workflow records `index-diagnostic.json` in `pages-index-diagnostic-attempt-N` after the verify, deploy and public QA jobs settle. The recording job also runs on failure when Actions permits it. GitHub retains the artifact for 14 days, separately from browser QA and the deployable site. The diagnostics job summary reports recording and upload outcomes. Cancellation, runner failure or uploader failure can leave an artifact unavailable.

Schema versions 1 and 2 record the run ID, attempt, workflow, event, UTC recording time and fixed Actions URL. `stages` records verify, deploy and public QA independently. `forks` records `refreshed`, `retained`, `unchanged`, `failed`, `not-run`, or `unavailable`, plus the observation time, new and retained counts, last verified times and an allowlisted failure stage, category, codes and HTTP status. Unknown values are null. Retained and unchanged snapshots keep their original verification times. An unchanged check does not count as a successful re-verification in the failure streak.

Schema version 2 adds `qa` with `unit`, `preDeploy`, `publicMock` and `publicLive`. Each check gives its status, actual passed, failed and skipped counts, available UTC times, allowlisted reporter source, execution identity and a bounded failure category. An executed suite with skipped cases and no failure is shown as **skipped** alongside its actual counts. **Not run** has a skipped status with null evidence and counts. **Unavailable** indicates missing, invalid or mismatched evidence. A runner-level failure can coexist with passing test cases.

Browser evidence comes from Playwright's observed page responses and captured real API responses. Each HTTP bin contains pairs of status code and count. `ok` covers observed 2xx, `expected` covers explicitly expected HTTP errors, and `unexpected` covers other observed HTTP errors. `recovered` counts confirmed live GitHub commit-list processing timeouts (HTTP 422) followed by HTTP 200 for the same request. Both statuses retain their counts. Mock suites can include both test-controlled API responses and real Pages asset responses. The small artifact stores aggregates and allowlisted categories. Raw reports remain in the separate browser QA artifacts.

Monitor checks the attempt, event, timestamps, named job results, QA test-step conclusions and known refresh step against GitHub. The JSON limit is 8 KiB and the single-file ZIP limit is 16 KiB. The reader checks the archive digest when GitHub supplies it, the file checksum, and the allowlisted schema. It downloads the small diagnostic through the repository’s GitHub artifact endpoint. Diagnostic values do not provide request destinations. Monitor shows QA in the Actions summary. Ordinary QA failures use GitHub Actions notifications, and QA count changes do not update Issue #1.

If a diagnostic for the failed attempt is missing, expired or inconsistent, Monitor uses the refresh log to recover the cause when available. Monitor confirms recovery against both a newer official verification and its publishing run. [GitHub Actions artifact API](https://docs.github.com/en/rest/actions/artifacts)
