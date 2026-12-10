# Get started with MemeDiff

1. Paste a public GitHub URL or `owner/repo` in the first screen and select **Analyze GitHub**. **Live GitHub Demo** queries MemeDiff. **Try Sample Report** opens recorded reports with their observation times and coverage. Select **Use this repository** on a sample to fill the input, then select **Analyze GitHub** to run the query.
2. Inspect original GitHub evidence. Check whether the collection is complete before comparing counts.
3. Download PNG or JSON, save a browser baseline, or open **Saved Reports** to review a previous comparison.

[Open MemeDiff](https://dnfl1999.github.io/memediff/) · [Try a recorded sample](https://dnfl1999.github.io/memediff/#samples)

## Analyze a Solana token

Open **Solana Token Analyzer**, paste a full Solana CA, and select **Analyze Token**. **Look up the MEMEDIFF CA** runs the same workflow with the official address. Analysis is free and requires no wallet, login or API key.

## Read the two kinds of evidence separately

**Token information** shows public market observations matched to Solana and the exact base-token CA. FDV and market cap are separate; liquidity and volume refer to one selected pool, not a sum. Missing fields say Unknown. Failed APIs say Unavailable with the cause. Each observation has a time and original source.

**GitHub development** starts automatically if a fresh official Forks association is available. The app verifies an exact mint, `coin.kind=forks` and explicit repository in its dated API index. A repository association does not prove endorsement, safety or returns. If no fresh verified mapping is available, token information remains visible and the app says **No verified GitHub repository found.** It does not invent a repository from the token name.

## Compare and share development observations

Under **Report display period**, choose **7 days** or **30 days** to view the collected report over that UTC window. Check collection warnings and follow the original evidence links. A count marked **+** is a lower bound. **Unknown** means an incomplete collection could not confirm a count. Select **Save baseline**, then analyze the same CA, repository, and branch later to compare observed SHA values across the two 30-day snapshots. **Clear this project baseline** removes that local baseline.

Open **Original API evidence and collection scope** to see how many commit and release pages were collected and whether their last pages showed a next-page link. Fresh JSON reports include the same details under `methodology`.

Select **PNG Receipt** and **JSON** after GitHub analysis succeeds. JSON retains schema 1 and all collected development evidence; it does not include the separate market panel. PNG links are printed text, not clickable. No repository match means no development receipt, not zero development. [Historical real example](examples/README.md) remains unchanged and is not current market data.

The daily commit rate divides observed commits by the elapsed UTC duration. **Compare Two Periods** shows both durations and the change in daily rate, including selections that overlap or have different lengths. Incomplete collection or a zero-length observation makes the rate unknown. The chart marks days with unknown activity when no records were collected in an incomplete window.

Open **Activity by UTC date** below the chart for commit and public release counts and example source links from the selected window. The table uses the analysis already on screen. Its first and last dates may cover only part of the UTC day.

## Analyze a repository directly

Enter a repository in the homepage form or choose **Search by name** to open the repository search. Select a match to fill the repository field, then select **Analyze GitHub**. **Advanced GitHub tools** also accepts an optional token address for the report. Review any independently verified connection in **Index health**. Export a JSON before switching devices if you want to import that observation later.

After a successful analysis, the report stays available while you edit the input or recover from a failed query. The **Previous result** heading identifies the repository the report describes. Choose **Share repository link** in that report to share its repository, or open **Share the repository in the input** to use the form value. The recipient selects **Analyze GitHub** to make a fresh query. Use **Export this report** to keep the observation as PNG or JSON.

**My Watchlist** keeps up to 12 public repositories in this browser. Use the homepage shortcut or bookmark the page with `#watchlist` to reopen your saved list. Select **Analyze** or **Analyze again** to collect a fresh report. Select **Compare** to fill repository A. Enter repository B or choose it from **Repository B from Watchlist**, then select **Compare projects** to query GitHub. The last successful observation and activity dated after the preceding observation are shown using the available UTC collection window. Select **Remove** to remove a repository from the list.

Select **Export watchlist** to back up the saved repository names. **Import watchlist** merges the names into the current list and keeps the last saved observations of existing entries. A successful reanalysis updates a renamed repository when GitHub confirms its identity.

After an analysis, the report offers shortcuts to save the repository, start a comparison, or share its link. The Watchlist weekly summary counts projects with activity, confirmed zero activity, unknown activity, or no saved week using each project's saved UTC window. Each entry shows the observed counts, daily rate, and available evidence, including the latest public release found in its saved observation. A rate change is shown when both weekly observations are complete for the same repository and branch.

Use **Compare GitHub Projects** to query two different public repositories against one shared UTC cutoff. **Project comparison period** controls that pair's counts, daily rates and collection coverage. Set it to 7 or 30 days independently of the report display period. **Open report and exports** opens that project's collected report for PNG or JSON download without a second query.

Open **Share comparison link** to copy or share the selected repositories and period. A recipient can open it, review the filled fields, and choose **Compare projects** for a fresh observation. Keep the PNG or JSON if you need the original observation and cutoff.

## Limits and help

The Forks index is limited and dated. Scheduled refresh is attempted every six hours; GitHub may delay or disable scheduled runs. Associations older than 48 hours are not automatically used. A missing entry does not prove no relationship exists. Source errors, throttling and timeout are shown without automatic retries. Browser JavaScript cannot reliably distinguish a CORS denial from a general network failure; that ambiguity is stated.

MemeDiff can reuse public repository metadata for up to 60 seconds in the current tab. Each new observation queries activity. A confirmed exhausted GitHub quota stops the remaining collection, and the retry time is shown when GitHub provides it. Recorded samples are available while live collection is incomplete.

Read [FAQ](FAQ.md) and [data sources](DISCOVERY.md). Share feedback on what helped, where analysis was hard, or any error you saw. Redact secrets and personal data before submitting. [Feedback form](https://github.com/dnfl1999/memediff/issues/new?template=feedback.md)

## Compare a downloaded JSON report

After the current live analysis completes, select **Import Previous Report**. Choose a schema 1 JSON export up to 2 MiB from the same repository, branch and exact CA. Review both observation times, then select **Compare without saving**. The existing browser baseline stays untouched. **Save imported baseline** is the explicit replacement action. **Use saved browser baseline** returns to the stored baseline without writing anything. Imported files are editable, unverified observations, not signed certificates; comparison always uses the 30-day dataset. Files never leave your browser.
