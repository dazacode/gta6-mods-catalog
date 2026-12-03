#!/usr/bin/env node
/**
 * Collect every GitHub repo referenced by any listing into data/raw/repos.txt,
 * which tools/enrich-github.mjs then reads.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const NAV = /^(features|topics|marketplace|sponsors|orgs|apps|open-source|resources|enterprise|solutions|security)$/;
const rows = (await readFile(path.join(ROOT, "data", "raw", "details.jsonl"), "utf8"))
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));

const repos = new Set();
for (const row of rows) {
  for (const m of JSON.stringify(row).matchAll(/https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/g)) {
    if (NAV.test(m[1])) continue;
    repos.add(`${m[1]}/${m[2]}`.replace(/\.git$/, ""));
  }
}
await writeFile(path.join(ROOT, "data", "raw", "repos.txt"), [...repos].sort().join("\n") + "\n");
console.log(`repos: ${repos.size}`);
