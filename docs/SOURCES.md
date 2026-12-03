# Source assessment

Seven sites were crawled on 2026-12-03. This file records what each one is, what it actually yields, and the tells that shaped its handling. Numbers are from that crawl and will age.

Verdicts are about **catalog utility**, not traffic or design.

---

## inxanitylabs.com — the only source that behaves like a tracker

`/games/gta-6/mods` · 36 rows · 0 download targets (it links off-site by design)

- Publishes a `Last updated` stamp, a count of "downloadable / reaching gameplay" projects, GitHub repo links, star counts and push dates.
- Covers the three real categories: PS5 jailbreak patches, PC ports, RPF9 tooling.
- Also carries `PortWatch VI` attribution for its tool list.
- Weakness: two rows point at X posts with no repo (`First GTA VI mod menu`, `Americas vehicle menu`, `C++ rewrite`, `Ultrawide`), and five of its GitHub links 404.
- Handling: treated as the curated layer. Every row is resolved to its repo and then re-verified independently; no inxanity claim is taken as proof.

**Dead links found in it:** `walkthestars/GTA6-Asset-Info` (404), `Belobug/VIctory-Belobug-AMD` (404). Two of the X-post rows also fail.

---

## mods.vc — 81 entries, 81 empty archives

`/categories` and 27 sub-categories · 81 rows · 81 download endpoints, all live

The presentation is the best of the marketplaces: real category tree, version chips, tags, ratings. The content is not there yet.

- Every slug is `preview-<n>-<category>`.
- Every entry: **exactly 3 downloads, exactly 3 votes** (one has 3 votes and 4.0).
- Every download is a **22-byte ZIP**. Verified on six random entries: all `50 4b 05 06` — an end-of-central-directory record with zero files.
- Authors are studio names with no profile history (`Palm Studio`, `Neon Workshop`, `Coastal Works`).
- All timestamps read "updated 3w ago".

Handling: `placeholder` + `demo_content` + `empty_archive` + `uniform_stats`. Kept in `placeholders.json`, out of the feed. If the site starts shipping real files, the flags clear on the next crawl without code changes.

---

## gtamodding.net — 115 entries, none buyable

`/marketplace`, 5 pages · 115 rows · 0 download targets

- Every single row is marked "Coming soon" / "Not yet on sale".
- 87 of 115 **do** carry a price ($1.00–$10+) and a stated package size (5 KB–204 MB), so files plausibly exist behind the paywall.
- One row lists "Size 5.4 KB" for a claimed vehicle and garage development kit — small enough to be a text bundle, not an asset pack.
- Tags "Verified creators, malware-scanned files" in its own banner, with no scan evidence surfaced per entry.
- Sold as a marketplace with a seller flow, so prices are set by sellers.

Handling: `placeholder`, `paid`, `purchase`. Only `garage-toolkit-vehicle-garage-development-kit` has any concrete metadata, and it is listed at $1 with zero sales.

**Filename check:** the site serves listing rows twice (image anchor and title anchor). Rows dedupe on URL; 115 is the real count.

---

## gta6-mods.fr — 16 entries, site admits they are demo

`/en/mods` · 16 rows · 0 download targets

Quoting the front page:

> "All mods currently present are **demo content** created solely to develop, test, and showcase the platform. **The archives available for download are empty**."

- All 16 are authored by `SCRAT`, the site's own owner/designer, across every category.
- Version numbers, download counts (3–130), likes and comments all populated.
- No `<a href>` to any archive; the download control increments a JS counter. Stats are real page interactions, not file traffic.
- Roadmap page tracks GTA VI milestones up to a PC release that has not happened.

Handling: `placeholder`, `demo_content`, `download_gated`, plus an `empty_archive_by_policy` issue per entry quoting the disclaimer.

---

## gta-6-mods.com — high counts, inert download button

`/mods` · 2 rows · 0 download targets

Two entries: `Audi R8 V10` and `ScriptHook VI NET`, by `voiicscripter3839`.

- The `Go to Download Page` control is a bare `<button>`: no `href`, no `onclick`, and no URL anywhere in the serialised payload. Confirmed by grep on the saved HTML.
- `ScriptHook VI NET` shows **3,965 downloads**. `Audi R8 V10` shows 351. Neither page offers a way to reach a file.
- Both are marked "Hosted externally" with no external URL.
- Descriptions are long and specific (V10 engine notes, install steps), which makes the missing target more surprising, not less.

Handling: `listed`, `no_download_target`, and an `inert_download_button` issue on each. Not in the feed.

---

## gta6-mods.io — one entry, honest about being unchecked

`/mods` · 1 row · 1 download target

- The only entry, `PercyStar`, is a GitHub project (`rpatty-dev/PercyStar`).
- Its own panel reads: *"Not scanned by GTA6-Mods.io… Download at your own risk."* and *"Hosted on github.com"*.
- Download resolves through `/api/v1/mods/percystar/out?v=1.0.0` to the repo page, not to a release asset.

Handling: merged into the upstream entry as provenance. The honesty is worth crediting; the missing layer is artifact-level pinning.

---

## modland.net — a real site with almost no GTA VI mods

`/gta-6-mods`, 10 pages · 63 entries, of which 57 are news posts

- Old, large, otherwise competent platform (204.7 K mods site-wide, 463 M downloads).
- Its GTA VI section: 57 news items, 5 misc, and **one** actual file.
- That file, `Mod Menu Travers 0.1.4`, is 1.67 MB, uploaded a day before the crawl, 303 downloads. Download page returns HTML; the author's own mirror (`v2.seolink.cfd`) serves a genuine 1,749,973-byte ZIP.
- Archive holds `GTA6Injector.exe` (129,536 B) and `GTA6.dll` (3,923,968 B); both x64, both **unsigned** (PE security directory size 0).
- Author has a Patreon and a YouTube; project is closed source.
- Cloudflare blocks the crawler UA, so the two rows are transcribed from the rendered page and re-probed directly.

Handling: the one file is `verified`/`E` with a pinned SHA-256 (`4a6a00c5…b2f5e6`), `closed_source`, `unsigned_binary` and `thirdparty_filehost`. The FPS page is a tutorial with no file, so `listed`.

---

## Cross-site patterns worth knowing

1. **Lookalike names.** `gta6-mods.fr`, `gta6-mods.io`, `gta-6-mods.com`, and the `gta6mods.io` app are four different operators. Nothing about one implies the other.
2. **Download counts are not evidence.** The two highest counts in the whole crawl (3,965 and 351) sit on the two pages with no working download.
3. **"Scanned" claims are decorative.** Two sites advertise malware scanning; neither exposes a scanner, a date, or a hash.
4. **Concept overlap without entry overlap.** The same ideas recur independently — "Natural Vision Redux" and "NaturalVision VI", three "gun sound" overhauls, four radio-station entries. They are siblings, not copies, and stay separate entries with `related` links.
5. **Demo scaffolding is consistent.** Invented author names, round download counts, uniform "3 weeks ago" timestamps, and generic thumbnails reused across categories.

## Sources deliberately not used

- Aggregator blogs and "best GTA 6 mods" listicles: no stable per-entry identity.
- YouTube and X as primary sources: no artifact or digest, only proof a thing exists. They remain second-class provenance in `catalog.json`.
