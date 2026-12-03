# Docs

| File | Read it when |
| --- | --- |
| [METHOD.md](METHOD.md) | You want to know how a row got here, or to extend the crawler |
| [SCORING.md](SCORING.md) | A grade looks wrong, or you are changing weights |
| [FEED.md](FEED.md) | You are writing a consumer |
| [SOURCES.md](SOURCES.md) | You want the per-site audit behind the verdicts |
| [FINDINGS.md](FINDINGS.md) | You want the concrete defects, short |

## The one-paragraph version

Listings are scraped, every detail page is opened, and each row is resolved to an upstream repo. Repos are enriched through the GitHub API for licence, activity, contributors and release digests. Every link is probed; dead targets, HTML pages posing as files and empty archives are recorded as issues. Risk is scored from those facts with a published weight table, duplicates are merged, and the result is validated against a schema before it ships.

## The two rules that matter

1. A marketplace claim is not evidence. Only an upstream that answers counts.
2. Missing data is reported, never inferred. No digest is not a pass.

## Reading a grade

`A`–`B` install unattended. `C` needs a prompt. `D` means build it yourself. `E`–`F` is experimental or not installable. The letter describes verifiability, not how good the mod is — [SCORING.md](SCORING.md) says so at length because it is the most misread field in the file.
