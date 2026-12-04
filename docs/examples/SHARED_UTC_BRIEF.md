# Public GitHub Activity Brief

This sample compares three archived public GitHub observations on the same UTC range. The scope is each repository’s default branch and public releases in the archived reports. The input reports were collected on November 26, 2026 UTC.

**Shared observation window**

`2026-10-27T06:38:28.639Z` through `2026-11-26T06:38:20.845Z`, inclusive. Elapsed time was 29 days, 23 hours, 59 minutes and 52.206 seconds.

| Repository | Branch | Observed commits | Commits per day | Observed public releases | Coverage |
| --- | --- | ---: | ---: | ---: | --- |
| Vite | `main` | 127 | 4.23 | 14+ | Complete commits. The release scan reached its 500-record cap. |
| Hello-World | `master` | 0 | 0.00 | 0 | Both collections completed for the documented scope. |
| MemeDiff | `main` | 55 | 1.83 | 0 | Both collections completed for the documented scope. |

The original observation cutoffs differ by up to 7.794 seconds. The shared range starts at the latest recorded start and ends at the earliest cutoff. The counts above were recalculated from the individual records inside that range. The daily rate divides observed commits by the exact elapsed days and rounds to two decimals. Commits use committer timestamps. Releases use publication timestamps and include prereleases.

**Interpretation.** Vite had 14 observed public releases in the shared range. The capped response makes 14 a lower bound. Hello-World provides a complete zero for the documented window. The counts represent observed activity within this scope. Coding effort, project quality and market outcomes require other evidence.

| Source | SHA-256 of the original JSON | Check the evidence |
| --- | --- | --- |
| [Vite JSON](../../assets/examples/vitejs-vite.json) | `b00bbbc13329cbee304077a32dd6230c38418c11d11cf450ed80854e742fa230` | [Commit](https://github.com/vitejs/vite/commit/86bf3067e8fcaea2ad6226bb77adc72fbb2ab95a) · [Prerelease](https://github.com/vitejs/vite/releases/tag/v8.4.0-beta.2) |
| [Hello-World JSON](../../assets/examples/octocat-hello-world.json) | `585284e436c541b12128c69683c505acdfc1b680cf46d43074639b6779e209c9` | [Collection details](../../cases/hello-world.html) |
| [MemeDiff JSON](../../assets/examples/dnfl1999-memediff.json) | `f5ef2c3feace173cc7a5111449f931d946fb167721c2813b912084eb96b50fc2` | [Commit](https://github.com/dnfl1999/memediff/commit/7d196bf6f514ab4f583e16d64af8ee0c848799da) |

The source files are the archived [homepage samples](README.md#recorded-samples-on-the-homepage). This brief was assembled from those files in the local workspace.
