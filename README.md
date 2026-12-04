# GTA VI mod catalog

A machine-readable catalog of GTA VI mods, patches and tooling for **PS5 (jailbroken)** and **PC**, assembled from the community marketplaces and then checked against the actual upstream.

The point is not to collect links. The point is to answer, per entry: *can I install this today, what do I verify, and what is likely to bite me?*

As of the last build, the honest answer for most marketplace rows is **no**. That is the catalogue's main finding, and it is recorded instead of hidden.

```
408 entries · 184 in the launcher feed · 211 listed but not installable · 110 recorded defects
```

## Read this first

GTA VI shipped on PS5 and Xbox Series on 19 November 2026 (ModLand's game card claims 11/24/2025 — a site data error). There is **no PC build**, no official mod support, and no Script Hook. What exists:

- **PS5 jailbreak patches** (60 fps unlock, frame generation, weather fix, first-person camera, mouse-and-keyboard) — these are real and are the only mods running against retail game code.
- **PC "ports"** — recompilation/compatibility projects that run the Xbox build on Windows, plus mod SDKs and menus built on top of them.
- **A large wave of RPF9 archive tooling** — explorers, extractors, format research.
- **Marketplace entries that mostly do not have a file yet.** Several sites are running on invented demo content.

Consequences for consumers: `status` and `risk.grade` are the two fields that matter. A `verified`/`A` entry has a live upstream with published digests. A `placeholder`/`F` is a name and a picture.

## What is in here

| File | What it is | Use it |
| --- | --- | --- |
| `data/index.json` | Slim feed: `verified`, grade A–D only | Launchers, store fronts |
| `data/catalog.json` | Every record, full provenance | Search, editors, reports |
| `data/placeholders.json` | Listed but not installable | "Coming soon" shelves |
| `data/issues.json` | Every defect with evidence | Triage, re-check queues |
| `data/duplicates.json` | Merge decisions | Dedupe audits |
| `data/sources.json` | What each source actually gave | Source assessment |
| `data/manual.json` | Hand-verified evidence | Human overrides |
| `data/thumbnails.json` | A picture per repo for cards (`npm run thumbnails`) | Store fronts |
| `data/mirrors.json` | Copies of catalog repos on other git hosts (`npm run mirrors`) | Installs while GitHub does not serve a repo |
| `data/vt.json` | VirusTotal lookups by hash — currently all `unscanned`, no API key was set | Scanner results |
| `data/raw/` | Crawl output and saved HTML | Audit trail |
| `schema/` | JSON Schema for both public files | Validation |
| `docs/` | Method, scoring, feed contract, source notes | Before you trust anything |

`catalog.json` and `index.json` validate against `schema/`. CI runs that on every change.

## Consume it

```js
const feed = await fetch(
  "https://raw.githubusercontent.com/dazacode/gta6-mods-catalog/main/data/index.json",
).then((r) => r.json());

for (const mod of feed.entries.filter((e) => e.targets.includes("pc-port"))) {
  // mod.artifacts[i].sha256 is present when the upstream publishes a digest
}
```

Rules for a launcher:

1. Only ever show `status: "verified"` entries from `index.json` as installable.
2. If an artifact has `sha256`, verify after download and refuse on mismatch.
3. Treat `E`/`F` and any `vt_flagged`/`vt_malicious` as "ask the user first".
4. Artifacts without `sha256` are repo pages or unhashed files — show "unverified" rather than a checksum tick.
5. Keep the `id`. It is stable across rebuilds; names are not.

Full contract, including how to handle removal, in [docs/FEED.md](docs/FEED.md).

## How an entry is built

```
scrape listings → open every detail page → resolve to the upstream repo
→ pull repo metadata, releases, asset digests → probe every link
→ score risk → merge duplicates → validate
```

Nothing is copied or rehosted. Every artifact points at the author's own release asset or file host, and the catalog stores the digest the author published.

Top-level rules:

- A listing with no reachable file is **not** installable, whatever the marketplace says.
- A mod with no upstream is `closed_source` and cannot be re-verified here.
- Any 4xx, any HTML page where a file was promised, any empty archive is recorded in `issues.json` with the URL and the response.
- Simulated stats are detected: a source where every entry reports the identical download count gets `uniform_stats`.

Details in [docs/METHOD.md](docs/METHOD.md). Weights and thresholds in [docs/SCORING.md](docs/SCORING.md).

## Refresh

```bash
npm install
npm run refresh          # scrape → details → repo list → GitHub → link probe → build → validate
VT_API_KEY=... npm run vt && npm run build
```

Cloudflare blocks the crawler on modland.net, so that one source is a rendered-page snapshot; `tools/scrape.mjs` documents it in place. GitHub enrichment needs the `gh` CLI logged in.

## Grading in one table

| Grade | Score | Meaning |
| --- | --- | --- |
| A | 0–10 | Live upstream, licensed, hashed release, active |
| B | 11–20 | Fine; one soft signal (low stars, single author, no digest) |
| C | 21–35 | Usable with care — closed source, or unmaintained, or no checksum |
| D | 36–50 | Only path is `git clone` and build it yourself |
| E | 51–65 | Third-party file host or unsigned binary |
| F | 66–100 | Not installable today |

Grades describe **installability and verifiability**, not quality of the mod.

## Sources

Seven sites, assessed individually in [docs/SOURCES.md](docs/SOURCES.md); the concrete defects are in [docs/FINDINGS.md](docs/FINDINGS.md). Summary:

- `inxanitylabs.com` — curated, links upstream, tracks stars and push dates. Best signal by far.
- `modland.net` — old, competent site; its GTA VI section is 57 news posts and one real file.
- `gta6-mods.io` — tiny, but honest: marks downloads as unscanned and links GitHub.
- `gtamodding.net` — 115 entries, all "not yet on sale"; 87 carry prices and stated sizes.
- `gta6-mods.fr` — 16 entries, all demo, site says the archives are empty.
- `mods.vc` — 81 entries, every download is a 22-byte empty ZIP.
- `gta-6-mods.com` — two entries, the download button has no href.

## Scope and caveats

- No game files are included or linked as downloads; you need your own copy.
- PC support means community recompilation, which is legally grey and not endorsed by Rockstar.
- Entries are re-checked on the crawl cadence, not continuously. `generated_at` is the truth date.
- VirusTotal results are lookups by hash, so unknown files read as unscanned, not safe.
- A high grade is not an audit of the code. Nobody here runs the binaries.

## Contributing

Issues and PRs welcome, especially: a dead link that is still live for you, a missing project, a wrong digest, a false-positive flag. See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

Code MIT. Data CC0-1.0 — take the catalog, no attribution required, though it is appreciated. GTA, Rockstar and Take-Two marks belong to their owners; this project is unaffiliated.
