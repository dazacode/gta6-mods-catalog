#!/usr/bin/env node
/**
 * Enrich GitHub repositories with metadata, release assets, digests and
 * freshness signals. Uses the authenticated `gh` CLI (api) so no token is
 * needed in the environment.
 *
 * Output: data/raw/github.jsonl (one object per repo) and /tmp failures.
 * Usage: node tools/enrich-github.mjs
 */
import { execFileSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const repos = [...new Set((await readFile(path.join(ROOT, "data", "raw", "repos.txt"), "utf8")).trim().split("\n").filter(Boolean))];
const out = path.join(ROOT, "data", "raw", "github.jsonl");

function gh(pathname) {
  try {
    return JSON.parse(
      execFileSync("gh", ["api", "-H", "Accept: application/vnd.github+json", pathname], {
        encoding: "utf8",
        maxBuffer: 32 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    );
  } catch (err) {
    const msg = String(err.stderr ?? err.message);
    return { __error: msg.split("\n")[0] };
  }
}

await writeFile(out, "");
const lines = [];
for (const repo of repos) {
  const meta = gh(`repos/${repo}`);
  if (meta.__error) {
    lines.push(JSON.stringify({ repo, error: meta.__error }));
    console.error(repo, meta.__error);
    continue;
  }
  const [release, commits, contributors, readme, tree] = [
    gh(`repos/${repo}/releases/latest`),
    gh(`repos/${repo}/commits?per_page=1`),
    gh(`repos/${repo}/contributors?per_page=5&anon=1`),
    gh(`repos/${repo}/readme`),
    gh(`repos/${repo}/git/trees/${meta.default_branch}?recursive=0`),
  ];

  const assets = (release.assets ?? []).map((a) => ({
    name: a.name,
    size: a.size,
    download_count: a.download_count,
    digest: a.digest ?? null,
    content_type: a.content_type,
    updated_at: a.updated_at,
  }));

  lines.push(
    JSON.stringify({
      repo,
      full_name: meta.full_name,
      description: meta.description,
      homepage: meta.homepage,
      stars: meta.stargazers_count,
      forks: meta.forks_count,
      watchers: meta.subscribers_count,
      open_issues: meta.open_issues_count,
      size_kb: meta.size,
      language: meta.language,
      topics: meta.topics ?? [],
      license: meta.license?.spdx_id ?? null,
      archived: meta.archived,
      disabled: meta.disabled,
      fork: meta.fork,
      created_at: meta.created_at,
      pushed_at: meta.pushed_at,
      default_branch: meta.default_branch,
      has_releases: (release.tag_name ?? null) !== null,
      latest_release: release.tag_name
        ? {
            tag: release.tag_name,
            name: release.name,
            published_at: release.published_at,
            prerelease: release.prerelease,
            assets,
            asset_digests: assets.filter((a) => a.digest).length,
          }
        : null,
      last_commit_at: Array.isArray(commits) ? commits[0]?.commit?.committer?.date ?? null : null,
      commit_count_sample: Array.isArray(commits) ? commits.length : 0,
      contributors: Array.isArray(contributors)
        ? contributors.filter((c) => c.type !== "Anonymous").map((c) => c.login)
        : [],
      anonymous_contributors: Array.isArray(contributors)
        ? contributors.filter((c) => c.type === "Anonymous").length
        : 0,
      has_readme: !readme.__error,
      has_ci: Array.isArray(tree.tree)
        ? tree.tree.some((t) => t.path === ".github")
        : null,
    }),
  );
  process.stdout.write(".");
}
await writeFile(out, lines.join("\n") + "\n");
console.log(`\nrepos: ${lines.length}`);
