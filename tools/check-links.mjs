#!/usr/bin/env node
/**
 * Check every source page and every download target.
 *
 * Flags, per target:
 *   dead           4xx/5xx or DNS failure
 *   html_wall      a page served where a file was promised
 *   zero_byte      content-length 0
 *   redirect_off   lands on a different registrable domain
 *   huge           > 2 GB, reported but not treated as a fault
 *
 * Only the first KB is pulled, so this stays cheap and polite.
 *
 * Usage: node tools/check-links.mjs
 */
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rows = (await readFile(path.join(ROOT, "data", "raw", "details.jsonl"), "utf8"))
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));

const FILE_RE = /\.(zip|7z|rar|exe|msi|dmg|tar\.gz|tgz|bin|pkg)(\?|$)/i;

function domain(u) {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

async function probeOnce(url, expectFile) {
  const res = { url, status: 0, final_url: url, content_type: null, length: null, flags: [] };
  try {
    const r = await fetch(url, {
      headers: { "user-agent": UA, range: "bytes=0-1023", accept: "*/*" },
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    res.status = r.status;
    res.final_url = r.url;
    res.content_type = r.headers.get("content-type");
    const len = r.headers.get("content-range")?.split("/")?.[1] ?? r.headers.get("content-length");
    res.length = len ? Number(len) : null;
    await r.body?.cancel();
  } catch (err) {
    res.status = 0;
    res.error = String(err).slice(0, 160);
  }
  return res;
}

/** Hard 25 s ceiling per attempt: a hung socket must not stall a whole run. */
async function probe(url, expectFile, attempt = 0) {
  const res = await Promise.race([
    probeOnce(url, expectFile),
    sleep(25_000).then(() => ({ url, final_url: url, status: 0, content_type: null, length: null, flags: ["dead"], error: "client timeout" })),
  ]);
  if ((res.status === 429 || res.status === 503) && attempt < 4) {
    await sleep(4000 * (attempt + 1));
    return probe(url, expectFile, attempt + 1);
  }
  if (res.status === 0 || res.status >= 400) res.flags.push("dead");
  if (res.content_type?.includes("text/html") && (expectFile || FILE_RE.test(url)))
    res.flags.push("html_wall");
  if (res.length === 0) res.flags.push("zero_byte");
  if (domain(res.final_url) && domain(url) && domain(res.final_url) !== domain(url))
    res.flags.push("redirect_off");
  if (res.length && res.length > 2 * 1024 ** 3) res.flags.push("huge");
  return res;
}

/* Reuse recent results: re-probing 81 rate-limited download endpoints every
 * run is what makes a crawl take an hour instead of ten minutes. */
const cache = new Map();
const CACHE_MS = 24 * 3600_000;
if (existsSync(path.join(ROOT, "data", "raw", "links.jsonl"))) {
  const old = (await readFile(path.join(ROOT, "data", "raw", "links.jsonl"), "utf8"))
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  for (const r of old) {
    const age = Date.now() - Date.parse(r.checked_at);
    if (age < CACHE_MS && !r.flags.includes("dead")) cache.set(`${r.id}|${r.url}`, r);
  }
}

const out = [];
for (const row of rows) {
  const targets = [row.source_url, ...(row.download_urls ?? [])];
  for (const url of targets) {
    const isDownload = url !== row.source_url;
    const hit = cache.get(`${row.source_url}|${url}`);
    if (hit) {
      out.push(hit);
      continue;
    }
    out.push({
      id: row.source_url,
      source: row.source,
      title: row.title,
      kind: isDownload ? "download" : "page",
      ...(await probe(url, isDownload)),
      checked_at: new Date().toISOString(),
    });
    await writeFile(path.join(ROOT, "data", "raw", "links.jsonl"), out.map((r) => JSON.stringify(r)).join("\n") + "\n");
    await sleep(/mods\.vc/.test(url) ? 1600 : 150);
  }
}

await writeFile(path.join(ROOT, "data", "raw", "links.jsonl"), out.map((r) => JSON.stringify(r)).join("\n") + "\n");

const tally = {};
for (const r of out) {
  const k = `${r.kind}:${r.flags[0] ?? "ok"}`;
  tally[k] = (tally[k] ?? 0) + 1;
}
console.log(tally);
