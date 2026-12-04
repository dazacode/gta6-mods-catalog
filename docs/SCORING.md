# Scoring

`risk.score` is 0–100 and additive. Every weight is listed below so a score can be argued with. Grades are cut from the score:

| Score | Grade |
| --- | --- |
| 0–10 | A |
| 11–20 | B |
| 21–35 | C |
| 36–50 | D |
| 51–65 | E |
| 66–100 | F |

The scale measures **can this be installed and checked**, not **is this good**.

## Weights

| Weight | Flag | Why |
| --- | --- | --- |
| 40 | `dead_upstream` | Repo 404s. The entry is a memory. |
| 35 | `dead_download` | Link check returned 4xx/5xx/DNS failure. |
| 30 | `empty_archive` | A 22-byte ZIP is a valid archive with nothing in it. |
| 30 | `no_download_target` | Listing promises a file it never links. |
| 20 | `placeholder` | Source itself says coming soon. |
| 15 | `listing_only` | Only exists as a marketplace row. |
| 15 | `demo_content` | Source calls it demo/filler. |
| 15 | `closed_source` | No repository; nothing to inspect. |
| 12 | `repo_page_not_artifact` | Download is a repo page, not a file. |
| 12 | `no_license` | All rights reserved by default. |
| 12 | `archived` | Upstream shut it down. |
| 15 | `mirror_only` | GitHub no longer serves the repo; the code comes from a copy on another host (`data/mirrors.json`), without GitHub's releases or digests. |
| 10 | `license_unclear` | A licence file exists that GitHub cannot identify. |
| 10 | `stale_90d` | No push in 90 days. |
| 10 | `html_wall` | A page served where a file was expected. |
| 10 | `download_gated` | Login required. |
| 10 | `thirdparty_filehost` | File lives on a random-domain mirror. |
| 8 | `unsigned_binary` | PE has no Authenticode certificate. |
| 8 | `no_checksum` | No published digest. |
| 6 | `stale_180d` | No push in 180 days. |
| 6 | `uniform_stats` | Source shows identical counts on every entry. |
| 5 | `single_contributor` | Bus factor 1. |
| 5 | `low_stars` | Under 5 stars. |
| 5 | `duplicate` | Merged into a better record. |
| 3 | `paid` | Costs money; no free trial path. |

Unknown flags add 0 so new signals can ship before the weight table is agreed.

## What the score is not

- **Not security.** A perfect A can still contain malware. Nothing in the pipeline executes code.
- **Not popularity.** Stars are one 5-point term among twenty-five.
- **Not stability.** A 0-star repo pushed yesterday scores well because it is checkable, not because it is good.
- **Not a verdict on the author.** `uniform_stats` accuses a site, not a person.

## Deliberate false positives

Read these before filing a scoring bug.

1. **`unsigned_binary` on every small tool.** Modding tools are unsigned by default; a code-signing certificate costs money and the scene has no convention. It is 8 points, not a block.
2. **`no_checksum` on source-only projects.** A project that ships no releases cannot publish release digests. It carries 8 points and an `install: git-build`, which is honest.
3. **`single_contributor` on new work.** Everything is single-contributor at first. Not evidence of abandonment.
4. **`stale_90d` right after a release.** Some projects are finished, not dead. 90 days is a flag, 400 days is `archived`/`stale` status.
5. **`low_stars` on niche tooling.** A working RPF9 decoder with 3 stars is still the only decoder.
6. **`closed_source` on PS5 payloads.** Payloads are distributed as source-less binaries by nature of the platform.
7. **`thirdparty_filehost` on `.cfd`, `.xyz`, `.top`.** These are cheap TLDs, not malware signals. It is 10 points.
8. **`html_wall` on sites that use a download page.** Counted because a page is not a file, but it is not a fault of the mod.
9. **`uniform_stats`.** Sometimes real — a brand-new site can legitimately have zeros everywhere. It fires only when >80% of a source's entries share one exact number.
10. **`demo_content`.** Says the entry is filler today, not that the author is dishonest.

## Disputing a score

Open an issue with the `id` and the flag. Bring one of:

- a live capture of the URL that failed for us,
- the upstream repo for a `closed_source` entry,
- a licence file for `no_license`/`license_unclear`,
- evidence of a second contributor for `single_contributor`.

Hard rules, in order:

1. Never lower a score on judgement alone.
2. A flag is removed only when the condition is gone **and** a re-check passes.
3. If a source fixes a defect only for us (UA sniffing), record it and keep the flag.
4. A removed flag is logged in the PR body with the evidence URL.

## Overrides

`data/manual.json` may pin a digest, mark contents audited, or attach a verified mirror. Overrides do not change the risk table; they remove the specific flags they resolve (`no_checksum`, `html_wall`).
