#!/usr/bin/env node
/**
 * Compress the saved HTML crawl, then drop detail pages whose content is
 * already fully represented in the JSON (placeholders).
 *
 * Runs after build so the keep-set can be derived from the catalog.
 * Usage: node tools/pack-raw.mjs
 */
import { readdir, readFile, writeFile, stat, unlink } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const RAW = path.join(ROOT, "data", "raw");

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (p.endsWith(".html")) out.push(p);
  }
  return out;
}

const catalog = JSON.parse(await readFile(path.join(ROOT, "data", "catalog.json"), "utf8"));
const keep = new Set();
for (const e of catalog.entries) {
  if (e.status === "placeholder") continue;
  for (const p of e.provenance) keep.add(createHash("sha1").update(p.url).digest("hex").slice(0, 16));
}

let packed = 0;
let pruned = 0;
let before = 0;
let after = 0;
for (const file of await walk(RAW)) {
  const name = path.basename(file, ".html");
  const inDetail = file.includes(`${path.sep}detail${path.sep}`);
  if (inDetail && !keep.has(name)) {
    await unlink(file);
    pruned++;
    continue;
  }
  const body = await readFile(file);
  const gz = gzipSync(body, { level: 9 });
  await writeFile(`${file}.gz`, gz);
  before += (await stat(file)).size;
  after += gz.length;
  await unlink(file);
  packed++;
}

console.log(`packed ${packed} files: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB; pruned ${pruned} placeholder pages`);
