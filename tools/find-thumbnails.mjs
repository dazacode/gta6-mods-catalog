#!/usr/bin/env node
/**
 * Pick a picture for each catalog repo, for launchers to show on its card.
 *
 * In order: the repo's own social preview (when its author set one), else the first picture
 * in its README that is a real image (badges and SVGs are skipped) on a GitHub image host.
 * A README path is resolved against the repo's default branch on raw.githubusercontent.com.
 * Each pick is fetched once to check it answers with an image.
 *
 * Output: data/thumbnails.json, read by tools/build-catalog.mjs. Entries with "manual": true
 * are kept as they are; a repo GitHub no longer serves keeps its earlier pick.
 *
 * Usage: node tools/find-thumbnails.mjs [--only owner/name]
 * Env:   GITHUB_TOKEN or GH_TOKEN (required: the GraphQL API needs a token).
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "data", "thumbnails.json");
/* Hosts a launcher can allow-list: GitHub's own image hosts. */
const HOSTS = new Set([
  "raw.githubusercontent.com",
  "repository-images.githubusercontent.com",
  "user-images.githubusercontent.com",
]);
const BATCH = 40;

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]?.toLowerCase() : null;
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");

const catalog = JSON.parse(await readFile(path.join(ROOT, "data", "catalog.json"), "utf8"));
const previous = await readFile(OUT, "utf8").then((t) => JSON.parse(t)).catch(() => ({ thumbnails: {} }));
if (!token) {
  console.error("find-thumbnails: no GITHUB_TOKEN or GH_TOKEN; data/thumbnails.json left as it is");
  process.exit(0);
}

const repos = [
  ...new Set(
    catalog.entries
      .map((e) => e.repo?.match(/^https:\/\/github\.com\/([^/]+\/[^/]+)$/)?.[1])
      .filter(Boolean),
  ),
]
  .filter((r) => !only || r.toLowerCase() === only)
  .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));

async function graphql(query) {
  const r = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "User-Agent": "gta6-mods-catalog", "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!r.ok) throw new Error(`GraphQL ${r.status}`);
  return (await r.json()).data ?? {};
}

const IMAGE = /(?:!\[[^\]]*\]\(\s*<?([^)\s>]+)|<img[^>]+src=["']([^"']+)["'])/gi;
const SKIP = /shields\.io|badgen|badge|\/workflows\/|\/actions\/|codecov|\.svg(\?|#|$)/i;

/* A README picture as a link on a GitHub image host, or null. */
function resolve(src, repo, branch) {
  const link = src.trim().replace(/^<|>$/g, "");
  if (SKIP.test(link)) return null;
  let url;
  if (/^https?:\/\//i.test(link)) {
    try {
      url = new URL(link);
    } catch {
      return null;
    }
    if (url.protocol !== "https:") return null;
    // github.com/owner/name/blob|raw/ref/path is the same file on raw.githubusercontent.com.
    const m = url.hostname === "github.com" && url.pathname.match(/^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/);
    if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`;
    if (!HOSTS.has(url.hostname)) return null;
    url.search = url.hostname === "raw.githubusercontent.com" ? "" : url.search;
    url.hash = "";
    return url.toString();
  }
  if (link.startsWith("//") || link.includes("..") || /^[a-z]+:/i.test(link)) return null;
  const file = link.split(/[?#]/)[0].replace(/^\.?\//, "");
  if (!file) return null;
  return `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${file.split("/").map(encodeURIComponent).join("/")}`;
}

async function isImage(url) {
  try {
    const r = await fetch(url, { method: "GET", headers: { "User-Agent": "gta6-mods-catalog", Range: "bytes=0-0" } });
    const type = r.headers.get("content-type") ?? "";
    await r.body?.cancel();
    if (!(r.ok || r.status === 206)) return false;
    // raw.githubusercontent.com serves pictures as image/* (and some as octet-stream).
    return type.startsWith("image/") || (type === "application/octet-stream" && /\.(png|jpe?g|gif|webp)$/i.test(new URL(url).pathname));
  } catch {
    return false;
  }
}

const found = {};
const answered = new Set();
for (let i = 0; i < repos.length; i += BATCH) {
  const batch = repos.slice(i, i + BATCH);
  const query = `query { ${batch
    .map((r, j) => {
      const [owner, name] = r.split("/");
      return `r${j}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
        nameWithOwner usesCustomOpenGraphImage openGraphImageUrl defaultBranchRef { name }
        a: object(expression: "HEAD:README.md") { ... on Blob { text } }
        b: object(expression: "HEAD:readme.md") { ... on Blob { text } }
        c: object(expression: "HEAD:Readme.md") { ... on Blob { text } }
      }`;
    })
    .join("\n")} }`;
  let data;
  try {
    data = await graphql(query);
  } catch (error) {
    console.error(`find-thumbnails: batch ${i / BATCH + 1}: ${error.message}`);
    continue;
  }
  await Promise.all(
    batch.map(async (repo, j) => {
      const r = data[`r${j}`];
      if (!r) return; // gone from GitHub: the earlier pick is kept below
      answered.add(repo.toLowerCase());
      const candidates = [];
      if (r.usesCustomOpenGraphImage && r.openGraphImageUrl) candidates.push(["social-preview", r.openGraphImageUrl]);
      const text = r.a?.text ?? r.b?.text ?? r.c?.text ?? "";
      const branch = r.defaultBranchRef?.name ?? "HEAD";
      for (const m of text.matchAll(IMAGE)) {
        const url = resolve(m[1] || m[2], r.nameWithOwner, branch);
        if (url) candidates.push(["readme", url]);
        if (candidates.length >= 6) break;
      }
      for (const [from, url] of candidates) {
        if (await isImage(url)) {
          found[repo.toLowerCase()] = { repo: r.nameWithOwner, url, from, checked_at: now };
          return;
        }
      }
    }),
  );
}

/* Kept: hand entries, earlier picks for repos GitHub did not answer for, and with --only the rest. */
const thumbnails = {};
for (const [key, value] of Object.entries(previous.thumbnails ?? {})) {
  if (value.manual || !answered.has(key) || (only && key !== only)) thumbnails[key] = value;
}
Object.assign(thumbnails, found);
const sorted = Object.fromEntries(Object.entries(thumbnails).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(
  OUT,
  JSON.stringify(
    {
      schema_version: 1,
      note: "A picture per catalog repo: its social preview, else the first README image, on GitHub's image hosts. Written by tools/find-thumbnails.mjs; entries with manual: true are hand-kept.",
      thumbnails: sorted,
    },
    null,
    2,
  ) + "\n",
);
console.log(`repos ${repos.length} answered ${answered.size} with a picture ${Object.keys(found).length}`);
