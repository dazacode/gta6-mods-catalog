# Findings

Everything below was observed during the 2026-12-03 crawl and is reproducible from `data/raw/` and `data/issues.json`. It is the short list of *why* entries carry the flags they do.

## Download integrity

**81 of 81 `mods.vc` downloads are empty.** Every one is a 22-byte file starting `50 4b 05 06` — a ZIP end-of-central-directory record and nothing else. Six were pulled at random and byte-compared; all identical length, all identical structure. A launcher that unpacks one gets an empty folder.

**`gta-6-mods.com` has no download path at all.** The `Go to Download Page` control is a `<button>` with no `href`, no `onclick` and no URL in the Next.js payload. Two entries affected, carrying 3,965 and 351 claimed downloads between them. The higher number also belongs to the vaguer entry.

**`gta6-mods.fr` says its own archives are empty.** Verbatim from the front page: *"The archives available for download are empty."* No `<a href>` on any of the 16 entries; the download control only ticks a counter.

**`gtamodding.net` has 115 entries and zero purchasable ones.** All are "Coming soon" / "Not yet on sale". 87 display a price and a package size. Sizes run from 5.4 KB to 204 MB.

**`mods.vc` is uniformly seeded.** All 81 entries show exactly 3 downloads and 3 votes, and one timestamp family ("3w ago"). Flagged `uniform_stats`; a real marketplace does not land on the same number 81 times.

## Unsigned and closed binaries

The one genuinely downloadable marketplace file, ModLand's `Mod Menu Travers 0.1.4`:

```
sha256  4a6a00c536573832b6c08dabac8ec22623eb0d85a74b443eb6d7ef43c9b2f5e6
size    1,749,973 bytes
files   GTA6Injector.exe (129,536)  GTA6.dll (3,923,968)
PE      x64, security directory size 0 on both — unsigned
host    v2.seolink.cfd (author mirror; ModLand's own /download returns HTML)
```

It is an injected DX12 overlay: DLL into a live process, no sandbox, no signature, no source. Grade E.

## Malware in the launcher layer

The gate everyone passes through first is a launcher, and the most-shared one is the "Cyberleek Launcher" that appeared with the leaked Xbox build. It is a separate artefact from any mod in this catalog and is not benign by default.

`Justyyin/Cyberleek-Gta6-Malware` (7 stars, pushed 2026-11-29) is a bilingual EN/DE analysis of it, shipping IOCs, Sigma rules and YARA. Its own summary: *"How Cyberleek hacks you."* That repo is an entry (`mod-justyyin-cyberleek-gta6-malware`, grade B) so it surfaces in the feed, but the launcher it describes is not itself catalogued here.

Practical consequence: a mod being clean says nothing about the launcher that loaded it. Trust the launcher chain first.

## Deleted upstreams

Three repositories 404'd between being listed and being verified:

- `walkthestars/GTA6-Asset-Info` — still shown with a star count on inxanitylabs.
- `TrinitronClient/GTA6-Asset-Info` — a second repo for the same format notes.
- `Belobug/VIctory-Belobug-AMD` — a VIctory fork.

Entries stay with `dead_upstream`, `status: dead`, grade F, so the 404 is visible rather than the name silently vanishing.

## Provenance traps

- **Four operators, three near-identical names:** `gta6-mods.fr`, `gta6-mods.io`, `gta-6-mods.com`, plus the `gta6mods.io` app. Nothing is shared between them.
- **"Malware-scanned" claims.** `gtamodding.net` prints it in a banner; `gta6-mods.io` prints "Not scanned" per entry. Neither exposes a scanner, date or hash. Only the second is honest about it.
- **Download counters that exceed the plumbing.** 3,965 downloads on a page whose download control does nothing.
- **Reused thumbnails** across unrelated categories on `gtamodding.net` (e.g. one image behind engine-sound packs and a HUD mod).
- **Invented authorship.** All 16 `gta6-mods.fr` entries are by the site's own designer. `mods.vc` uses studio names with no other footprint.

## What was clean

- Every `inxanitylabs.com` row resolved to something real, except the five noted in [SOURCES.md](SOURCES.md).
- 227 of 308 artifacts in the catalog carry a SHA-256 that the author published themselves via GitHub release digests — the strongest integrity signal available without hosting anything.
- No pagination traps, no redirect chains, no drive-by popups on any source.

## Not established

- Whether the `mods.vc` archives become non-empty once out of "preview".
- Whether `gtamodding.net` files exist behind the paywall.
- Cleanliness of any binary. VirusTotal runs by hash only; 238 hashes are queued and unscanned in `data/vt.json`.
