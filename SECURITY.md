# Security policy

The catalog is a link and metadata set. It hosts nothing, so there is no server to breach — but there are three ways it can hurt someone.

## In scope

**Malicious artifact accepted.** A listed file with a payload, or a digest that no longer matches the upstream.

**Poisoned entry.** A contribution that adds a typosquat domain, a lookalike repo, or a redirect to someone else's file.

**Bad provenance.** An entry attributed to the wrong author, or a listing reused as if it were an independent confirmation.

## Reporting

Open a normal issue for a suspicious entry. For anything that needs to stay private — a live push, an active takeover, a tampered digest — use GitHub's *Report a vulnerability* form on the Security tab.

Include: entry `id`, the URL you fetched, the SHA-256 you got, and what you expected. A VirusTotal link helps but is not a substitute for a hash.

Target response: 72 hours to triage, matching the freshness window. A confirmed bad artifact is pulled from all files and the entry drops to `quarantined` until re-verified.

## What the catalog does not promise

- A high grade is not a code audit. Nothing here is executed.
- `sha256` proves the file matches what the author published, not that the author is honest.
- VirusTotal is a lookup by hash. Files it has never seen read as unscanned — which is not a pass.
- Game files are never included. A mod that needs the game still needs the game.

## Hardening for consumers

1. Verify `sha256` after download and refuse on mismatch.
2. Only auto-install grade A/B. Ask on C. Show warnings verbatim on E/F.
3. Check `vt_flagged`/`vt_malicious` before an unattended run.
4. Keep the `id`, not the name, in local state.
5. Treat a catalog older than 72 hours as stale and re-check the specific artifact.

## Known structural risks

- The scene distributes unsigned x64 binaries (payloads, injectors, DLLs). Blocking on signatures removes half the useful catalog; warn instead.
- Several projects are closed-source, single-author and hosted on cheap domains. `closed_source` + `single_contributor` + `thirdparty_filehost` is the pattern to be slow about.
- PS5 payloads run before the game does, at kernel/DLL level. There is no sandbox to fall back on.
- PC ports bundle recompiled Xbox code, which sits in a legal grey area distinct from any safety question.

## Disclosure of our own mistakes

When the catalog itself was wrong — a digest that did not match, a dead link served from cache, a duplicate shipped twice — the fix lands with the reason in the commit, and the entry is re-scored. Silent corrections are avoided.
