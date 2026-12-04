# Feed contract

How to consume `data/index.json` without lying to users.

Schema: `schema/index.schema.json`. Breaking changes bump `schema_version`; additive fields do not.

## Guarantees

`index.json` only contains entries that are:

- `status: "verified"` — an upstream exists and answered during the crawl (GitHub, or the entry's `mirror` when GitHub no longer serves it);
- grade `A`–`D` — no E/F left in;
- not duplicates.

It does **not** guarantee that the mod works, is safe, or suits a given game build. See `game_build` semantics below.

## Entry shape

```json
{
  "id": "mod-nullbrik-rageforge",
  "name": "RageForge",
  "summary": "Explore and analyse RPF9 / TTPF archives.",
  "kind": "tool",
  "category": "tools",
  "targets": ["pc"],
  "status": "verified",
  "license": "LGPL-3.0",
  "version": "v0.4.1",
  "repo": "https://github.com/nullbrik/RageForge",
  "mirror": null,
  "thumbnail": "https://repository-images.githubusercontent.com/…",
  "trust": "A",
  "risk": 0,
  "install": "download-asset",
  "artifacts": [
    {
      "url": "https://github.com/.../rageforge-0.4.1-x64.zip",
      "name": "rageforge-0.4.1-x64.zip",
      "kind": "archive",
      "size": 8123456,
      "sha256": "…"
    }
  ],
  "updated": "2026-11-27T15:33:58Z"
}
```

### Fields

| Field | Notes |
| --- | --- |
| `id` | Stable. Survives renames while the upstream does. Never key on `name`. |
| `trust` | Grade letter. Drives sorting. |
| `risk` | 0–100, same scale as `trust`. Render as a meter, not a percentage of safety. |
| `install` | `download-asset`, `download-direct`, `git-build`, `git-clone`, `purchase`, `manual`. |
| `artifacts[].sha256` | Present on 229 of 310 artifacts. Absent means unhashed, not unverified-safe. |
| `targets` | `pc`, `pc-port`, `ps5-jailbreak`, `xbox`. A mod can carry several. |
| `thumbnail` | A picture for the card, or `null`: the repo's social preview when its author set one, else the first real image in its README (no badges or SVGs), checked to load. Always on `raw.githubusercontent.com`, `repository-images.githubusercontent.com` or `user-images.githubusercontent.com`, so a launcher can allow-list those three hosts. |
| `mirror` | A clone link on another git host. Set only while GitHub does not serve `repo` (DMCA 451, 404); `null` otherwise. Clone and update from it, keep `repo` as the identity. Such entries carry the `mirror_only` flag in `catalog.json` and lose GitHub's release artifacts. |
| `updated` | Upstream push date, not catalog edit date. |

## Behaviour rules

1. **Gate on status, not presence.** Everything in this file is installable *if* its target matches the machine; check `targets` before offering it.
2. **Verify digests.** Hash the download; on mismatch delete the file and surface the two hashes. Never offer "install anyway" on the first pass.
3. **Unhashed means unticked.** Do not show a green checksum badge for a null `sha256`.
4. **Grade E/F from `catalog.json`** may still be shown, in a separate "experimental" shelf, with the reason from `risk.flags`.
5. **Flagged virus results.** `vt_flagged` is 1–3 detections (often heuristics); `vt_malicious` is 4+. Show the VirusTotal permalink.
6. **`closed_source`** — no upstream code. Say so before install.
7. **`mirror`.** When set, `repo` is gone from GitHub. Fetch from `mirror`, and say the code comes from a copy: nothing ties the mirror's commits to the original author.
8. **`license`.** GPL/AGPL entries can be redistributed only with source and notice. Mods with `null` license are all-rights-reserved: link, do not bundle.

## Freshness

Use `generated_at`; if it is older than 72 hours, surface "catalog stale" and re-check the specific artifact before install. Weekly refreshes are the design cadence.

## Removal

An entry disappears from `index.json` when it drops below D, dies, or gets archived properly. Keep a local tombstone list from `data/issues.json` so installed mods still resolve after removal. Removed `id`s are not reused.

## Versioning

- `schema_version` increments on breaking shape changes.
- Fields are only ever added within a version.
- Consumers should ignore unknown fields.

## What the catalog will not do

- Host files. Everything is a URL the author controls.
- Guarantee a build compatibility matrix. `targets` is coarse; game builds are in `catalog.json` as free text where a source stated one.
- Call anything "safe". Grade is verifiability, not an audit.
