#!/usr/bin/env node
/**
 * Optional VirusTotal pass over every artifact that already has a SHA-256.
 *
 * Files are never re-uploaded: this is a lookup by hash only, so it costs one
 * quota unit per hash and says nothing about files VT has not seen.
 *
 *   VT_API_KEY=... node tools/virustotal.mjs
 *
 * Output: data/vt.json — applied by tools/build-catalog.mjs on the next run.
 * Without a key the file is written with status "unscanned" for every hash so
 * the pipeline shape stays the same.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const catalog = JSON.parse(await readFile(path.join(ROOT, "data", "catalog.json"), "utf8"));
const key = process.env.VT_API_KEY;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const hashes = [];
for (const e of catalog.entries) {
  for (const a of e.install.artifacts) if (a.sha256) hashes.push({ id: e.id, sha256: a.sha256 });
}

const out = { generated_at: new Date().toISOString(), scanned: !!key, results: {} };

if (!key) {
  for (const h of hashes) out.results[h.sha256] = { status: "unscanned", ids: [h.id] };
  await writeFile(path.join(ROOT, "data", "vt.json"), JSON.stringify(out, null, 2) + "\n");
  console.log(`no VT_API_KEY; wrote ${hashes.length} unscanned`);
  process.exit(0);
}

for (const h of hashes) {
  if (out.results[h.sha256]) {
    out.results[h.sha256].ids.push(h.id);
    continue;
  }
  const res = await fetch(`https://www.virustotal.com/api/v3/files/${h.sha256}`, {
    headers: { "x-apikey": key },
  });
  if (res.status === 404) {
    out.results[h.sha256] = { status: "unknown", ids: [h.id] };
  } else if (res.status === 429) {
    await sleep(20000);
    continue;
  } else if (!res.ok) {
    out.results[h.sha256] = { status: "error", code: res.status, ids: [h.id] };
  } else {
    const body = await res.json();
    const a = body.data?.attributes ?? {};
    const stats = a.last_analysis_stats ?? {};
    const bad = (stats.malicious ?? 0) + (stats.suspicious ?? 0);
    out.results[h.sha256] = {
      status: bad === 0 ? "clean" : bad <= 3 ? "flagged" : "malicious",
      detections: bad,
      total: Object.values(stats).reduce((n, v) => n + v, 0),
      names: (a.names ?? []).slice(0, 5),
      first_seen: a.first_submission_date ? new Date(a.first_submission_date * 1000).toISOString() : null,
      permalink: `https://www.virustotal.com/gui/file/${h.sha256}`,
      ids: [h.id],
    };
  }
  await sleep(15000); // free tier: 4 lookups/minute
}

await writeFile(path.join(ROOT, "data", "vt.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`looked up ${Object.keys(out.results).length}`);
