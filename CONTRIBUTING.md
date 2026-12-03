# Contributing

Most useful contributions, in order:

1. A link in `issues.json` that is alive for you.
2. A project that is missing.
3. A wrong or missing SHA-256.
4. A flag you think is a false positive.

## Before you open a PR

```bash
npm install
npm run validate        # must pass
```

If you changed anything under `data/raw/`, also run `npm run build && npm run validate`.

## Adding a project by hand

Prefer the upstream repo over the listing. A hand-added entry belongs in the crawl inputs only if the crawler cannot reach it — otherwise fix the crawler.

Minimum for a mergeable entry:

- a public repo or a direct file URL that answers;
- for a repo: a licence, or an explicit note that there is none;
- the game build it targets;
- for a binary: a SHA-256 you computed yourself, and the exact URL you hashed.

## Editing rules

- Never edit `data/catalog.json`, `index.json`, `placeholders.json`, `issues.json` or `duplicates.json` by hand. They are build output.
- Never write `data/raw/` by hand either; it is crawl output.
- `data/manual.json` is the one hand-editable data file. It holds verified digests, mirrors and repo mappings, keyed by entry id.
- Keep entries one artefact each. A repo that ships five builds is one entry, not five.

## Flag disputes

Bring evidence, not opinion. See [docs/SCORING.md](docs/SCORING.md#disputing-a-score) — the accepted evidence is listed there, and the hard rules apply. A removed flag goes in the PR body with its evidence URL.

## House style in data

- Summaries: one sentence, no marketing adjectives, no "the best".
- Names: as the author writes them, including odd casing.
- `targets`: only what the source states or the repo shows.
- Notes: say what was checked and what was not. "Not run" is a valid note.

## Commit messages

`area: what changed`, e.g. `scoring: lower unsigned_binary for payloads`. One purpose per commit.

## Schema changes

Adding a field is a patch. Renaming or removing is a breaking change and bumps `schema_version` in both schema files and the build.
