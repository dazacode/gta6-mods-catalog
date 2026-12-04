#!/usr/bin/env node
/**
 * Find a copy of each catalog repo on another git host, for when GitHub stops serving it
 * (a DMCA 451, a 404 after a takedown or a deletion).
 *
 * For every GitHub repo in data/catalog.json, asks each host in HOSTS for the repo's HEAD
 * with `git ls-remote` (no download). A host that answers with a commit is recorded.
 * GitHub's own answer is read from the GitHub API, so a mirror is only *used* while GitHub
 * does not serve the repo; it is recorded either way.
 *
 * Output: data/mirrors.json, read by tools/build-catalog.mjs. Hand edits are kept:
 * an entry with "manual": true is never overwritten or dropped.
 *
 * Usage: node tools/find-mirrors.mjs [--only owner/name] [--concurrency 8]
 * Env:   GITHUB_TOKEN or GH_TOKEN raises the GitHub API limit (optional).
 */
import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "data", "mirrors.json");

/* Hosts that keep copies of GitHub repos, tried in order. {owner} and {name} are the GitHub ones. */
const HOSTS = [
  { id: "gtahub", template: "https://git.gtahub.st/github/{owner}--{name}" },
];

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]?.toLowerCase() : null;
const concurrency = Number(args.includes("--concurrency") ? args[args.indexOf("--concurrency") + 1] : 8) || 8;
const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");

const lsRemote = (url) =>
  new Promise((resolve) => {
    execFile(
      "git",
      ["ls-remote", "--", url, "HEAD"],
      { timeout: 20_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } },
      (error, stdout) => {
        const head = !error && stdout.split(/\s+/)[0];
        resolve(head && /^[0-9a-f]{40,64}$/.test(head) ? head : null);
      },
    );
  });

async function githubStatus(repo) {
  const headers = { "User-Agent": "gta6-mods-catalog", Accept: "application/vnd.github+json" };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const r = await fetch(`https://api.github.com/repos/${repo}`, { headers });
    return r.status;
  } catch {
    return null;
  }
}

const catalog = JSON.parse(await readFile(path.join(ROOT, "data", "catalog.json"), "utf8"));
const previous = await readFile(OUT, "utf8").then((t) => JSON.parse(t)).catch(() => ({ mirrors: {} }));

const repos = [
  ...new Set(
    catalog.entries
      .map((e) => e.repo?.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)$/)?.[1])
      .filter(Boolean),
  ),
]
  .filter((r) => !only || r.toLowerCase() === only)
  .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

const found = {};
let next = 0;
async function worker() {
  while (next < repos.length) {
    const repo = repos[next++];
    const key = repo.toLowerCase();
    if (previous.mirrors?.[key]?.manual) {
      found[key] = previous.mirrors[key];
      continue;
    }
    const [owner, name] = repo.split("/");
    for (const host of HOSTS) {
      const url = host.template.replace("{owner}", owner).replace("{name}", name);
      const head = await lsRemote(url);
      if (!head) continue;
      found[key] = { repo, host: host.id, url, head, github_status: await githubStatus(repo), checked_at: now };
      break;
    }
  }
}
await Promise.all(Array.from({ length: concurrency }, worker));

/* Kept: hand entries, and with --only every other repo's earlier result. */
const mirrors = {};
for (const [key, value] of Object.entries(previous.mirrors ?? {})) {
  if (value.manual || (only && key !== only)) mirrors[key] = value;
}
Object.assign(mirrors, found);
const sorted = Object.fromEntries(Object.entries(mirrors).sort(([a], [b]) => a.localeCompare(b)));

await writeFile(
  OUT,
  JSON.stringify(
    {
      schema_version: 1,
      note: "Copies of catalog repos on other git hosts. Used only while GitHub does not serve the repo. Written by tools/find-mirrors.mjs; entries with manual: true are hand-kept.",
      mirrors: sorted,
    },
    null,
    2,
  ) + "\n",
);
const gone = Object.values(found).filter((m) => m.github_status && m.github_status !== 200).length;
console.log(`repos ${repos.length} mirrored ${Object.keys(found).length} gone-from-github-with-mirror ${gone}`);
