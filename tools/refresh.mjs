#!/usr/bin/env node
/**
 * Full refresh: scrape → details → repo list → enrich → links → mirrors → thumbnails → build → pack → validate.
 * Order matters; links run last so a dead download is discovered before the
 * build scores it, and validation gates the result.
 *
 * Usage: node tools/refresh.mjs [--skip-vt]
 */
import { execFileSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const steps = [
  ["scrape", ["tools/scrape.mjs"]],
  ["details", ["tools/fetch-details.mjs"]],
  ["repo-list", ["tools/repo-list.mjs"]], // what enrich-github reads
  ["github", ["tools/enrich-github.mjs"]],
  ["links", ["tools/check-links.mjs"]], // probe last, before scoring
  ["mirrors", ["tools/find-mirrors.mjs"]], // reads the last build's repos; a new repo's mirror lands next run
  ["thumbnails", ["tools/find-thumbnails.mjs"]], // the same; needs GITHUB_TOKEN or GH_TOKEN
  ["build", ["tools/build-catalog.mjs"]],
  ["pack", ["tools/pack-raw.mjs"]],
  ["validate", ["tools/validate.mjs"]],
];

for (const [name, args] of steps) {
  process.stdout.write(`\n== ${name}\n`);
  execFileSync(process.execPath, args, { cwd: ROOT, stdio: "inherit" });
}
console.log("\nrefresh complete");
