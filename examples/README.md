# Drop-in example

`client.ts` is a reference consumer: fetch, filter by target, gate on grade, hash after download and refuse on mismatch. Copy it, or take the rules from [../docs/FEED.md](../docs/FEED.md) into your own path.

```ts
import { createCatalog } from "./client.ts";

const catalog = createCatalog();
const pc = await catalog.pcProjects();

const { verified } = await catalog.install(pc[0], pc[0].artifacts[0], {
  dest: "/tmp/mod.zip",
  download: myDownloader,
  onProgress: setProgress,
  confirmRisk: async (entry, reasons) => confirm(`Install ${entry.name}?\n${reasons.join("\n")}`),
});
```

## What the example encodes

- Only `verified` entries are returned, even if the file changes.
- A/B install unattended; C and worse call `confirmRisk`.
- No digest → `verified: false`, never a green tick.
- Mismatch throws with both hashes and keeps the temp file so it can be reported.

## What it leaves to you

- Extraction and where files go. Layout depends on the mod kind, and guessing is worse than asking.
- Dependency checks (`install.requires` is free text today).
- Uninstall and rollback. Keep the `id`, keep the bytes you replaced.
- UI copy for E/F entries. `risk_reasons` is a floor, not finished prose.
