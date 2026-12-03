# Method

The catalog is a crawl plus a verification pass, not a curated list with a JSON export.

## Stages

1. **Scrape** (`tools/scrape.mjs`)
   Listing pages only. Raw HTML is kept under `data/raw/<source>/` so a claim can be re-read later. `data/raw/listings.jsonl` is the index of everything found.

2. **Details** (`tools/fetch-details.mjs`)
   Every listing page is opened and parsed for author, version, size, price, download targets, and any "download" control. Where a control exists but has no target — a `<button>` with no `href`, a JS handler with no server-rendered URL — that is recorded as a finding, not silently treated as present.

3. **Repo resolution** (`tools/repo-list.mjs`)
   Every `github.com/owner/repo` reference in any field becomes a candidate upstream. Case is normalised; GitHub is case-insensitive on repo names and the scene does produce case-variant links to one repo.

4. **Upstream enrichment** (`tools/enrich-github.mjs`)
   Via the authenticated `gh` CLI: stars, licence, archive state, push date, contributor count, CI presence, latest release, and the **digest GitHub stores for every release asset**. A 404 here is `dead_upstream`.

5. **Link probe** (`tools/check-links.mjs`)
   Every page and every download target, first kilobyte only, 429/503 retried with backoff. Classifies dead, HTML-where-a-file-should-be, zero-byte, cross-domain redirect, oversized.

6. **Build** (`tools/build-catalog.mjs`)
   Merges rows by upstream, scores, detects duplicates, emits.

7. **Validate** (`tools/validate.mjs`)
   Schema plus invariants: no verified-without-upstream, no F in the feed, no release-asset URL that is not a release asset, no duplicate ids.

## Merge rules

- Same repo, case-insensitively, merges. All source rows become `provenance`.
- A listing is merged into a repo entry when the listing's page names that repo, or `data/manual.json` maps it.
- Marketplace-only rows never merge on name alone at ≥0.75 token similarity unless the category also matches. Rationale: "Natural Vision Redux" and "NaturalVision VI" are siblings, not duplicates. Siblings go in `related`.

## Deduplication

Two rows are the same artefact when they resolve to the same repo, or when titles match at ≥0.75 weighted token similarity in the same category. Token canonicalisation maps `gun/firearm→weapon`, `sound→audio`, `car/auto→vehicle`, `atmosphere→weather`, and drops `redux/edition/remastered/overhaul/vol` plus version numbers. `keep` is the higher-graded record. Losers get `duplicate_of` and `status: duplicate`.

A dead marketplace copy of a live project still merges into the live one, so stale links do not resurface.

## Stats analysis

Per source, if more than 80% of entries share one exact download count, every row from that source is flagged `uniform_stats`. A marketplace where all 81 entries have exactly 3 downloads and 3 votes is seeded, not measured.

## What is checked by hand

- The ModLand file: unzipped, listed, SHA-256 taken, PE security directory read. The archive is two unsigned x64 files.
- Archive emptiness: six `mods.vc` downloads were fetched and byte-compared; all 22 bytes, all `PK\x05\x06` end-of-central-directory records.
- Source self-disclaimers, quoted in `docs/SOURCES.md` where they exist.

## What is not checked

- Code is never run.
- Binaries are not disassembled.
- VirusTotal is a lookup by hash only; unscanned files stay unscanned.
- Game-build compatibility beyond what a source states in words.
- Whether a paid marketplace file actually delivers what its page describes.

## Determinism

`CATALOG_NOW` pins the timestamp; sorting is by grade, stars then name. Rebuilding from identical raw input produces identical output.

## Rate and etiquette

1.2 s between listing pages, 350 ms between detail pages, 1.6 s between `mods.vc` download probes, 4 s backoff on 429. First kilobyte only. A run pulls roughly 450 pages and 90 partial files.

## Known obstacles

- `modland.net` sits behind a Cloudflare challenge for the crawler UA. It is a rendered-page snapshot; the two real rows are transcribed with their URLs and re-checked by hand.
- `gta6-mods.fr` paginates its mods through JetEngine; URLs are collected then read individually rather than scraping cards.
- `gtamodding.net` serves the same rows twice per page (image and title anchors); rows dedupe by URL.
- GitHub API rate limits bind at ~5 000/hour with a token. A full run is ~800 calls.
