# Legal

## Our own material

- Code (`tools/`, `schema/`, workflows): MIT, see [LICENSE](LICENSE).
- Data (`data/` excluding `data/raw/` snapshots of other sites): CC0-1.0. Take it, no attribution needed.
- `data/raw/` contains HTML captured from the sources for audit. Copyright in that markup stays with each source.

## The game

No game files are included, mirrored or rehosted. Grand Theft Auto, GTA, Rockstar Games and Take-Two Interactive are trademarks of their owners. This project is unaffiliated and unendorsed.

## The mods

Each entry belongs to its author. The catalog records the licence the upstream publishes and nothing more.

- **GPL / AGPL / LGPL entries** can be redistributed only with source and notices. Check before bundling one into a launcher image.
- **`license: null`** means no licence was found: all rights reserved. Linking is safe; redistributing the archive is not automatically safe.
- **`NOASSERTION`** means a licence file exists that GitHub could not classify. Read it before relying on it.

## PC ports

Running the Xbox Series build on PC is community recompilation or a compatibility layer. Whether that is licensed at all is unsettled and not something this catalog resolves. It is why `pc-port` targets exist as a separate value — a port is a different legal object from a native mod.

## Marketplace content

Prices in `price_usd` are as displayed by the source on the crawl date. Nothing here is a price guarantee, and the catalog is not a party to any sale.

## Takedown

Rights-holder takedowns are honoured by removing the entry, not just the link. Open an issue with the entry `id` and the basis. Removal lands in the same commit as the tombstone, so consumers get a clear drop rather than a silent 404.

## Scraping

Crawls are rate-limited and polite (see [docs/METHOD.md](docs/METHOD.md#rate-and-etiquette)), keep only the first kilobyte of files, and retain source attribution per row. Robots rules were not bypassed; where Cloudflare blocks the crawler, the page was read manually instead.
