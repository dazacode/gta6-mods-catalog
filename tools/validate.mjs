#!/usr/bin/env node
/**
 * Validate the generated data against the schemas and the invariants in
 * docs/FEED.md. Run in CI and before every commit that touches data/.
 *
 * Usage: node tools/validate.mjs [--quiet]
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import Ajv from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const ROOT = path.resolve(import.meta.dirname, "..");
const quiet = process.argv.includes("--quiet");
const errors = [];

const read = (f) => readFile(path.join(ROOT, f), "utf8").then(JSON.parse);
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

const catalog = await read("data/catalog.json");
const index = await read("data/index.json");
const placeholders = await read("data/placeholders.json");

const catalogSchema = await read("schema/catalog.schema.json");
const indexSchema = await read("schema/index.schema.json");

for (const [name, schema, data] of [
  ["catalog.json", catalogSchema, catalog],
  ["index.json", indexSchema, index],
]) {
  const validate = ajv.compile(schema);
  if (!validate(data)) {
    for (const e of validate.errors.slice(0, 20))
      errors.push(`${name}: ${e.instancePath || "/"} ${e.message}`);
  }
}

const ids = new Set();
for (const e of catalog.entries) {
  if (ids.has(e.id)) errors.push(`duplicate id: ${e.id}`);
  ids.add(e.id);

  if (e.status === "verified" && !e.repo && e.provenance.every((p) => p.source !== "modland.net"))
    errors.push(`${e.id}: verified without an upstream repo`);

  if (e.status === "verified" && e.risk.grade === "F")
    errors.push(`${e.id}: verified but grade F`);

  for (const a of e.install.artifacts) {
    if (a.url.includes("github.com") && !/\/releases\/download\//.test(a.url) && e.install.method === "download-asset")
      errors.push(`${e.id}: download-asset artifact is not a release asset: ${a.url}`);
    if (a.sha256 && !/^[a-f0-9]{64}$/.test(a.sha256)) errors.push(`${e.id}: bad sha256`);
  }

  if (e.risk.flags.includes("dead_upstream") && e.status !== "dead")
    errors.push(`${e.id}: dead_upstream but status ${e.status}`);

  if (e.risk.score < 0 || e.risk.score > 100) errors.push(`${e.id}: risk out of range`);
}

for (const e of index.entries) {
  if (!e.id) errors.push("index entry without id");
  if (!["A", "B", "C", "D"].includes(e.trust)) errors.push(`${e.id}: index entry grade ${e.trust}`);
  if (e.status !== "verified") errors.push(`${e.id}: index entry status ${e.status}`);
}
for (const e of placeholders.entries) {
  if (e.status !== "placeholder") errors.push(`${e.id}: placeholder file holds ${e.status}`);
}

const indexIds = new Set(index.entries.map((e) => e.id));
for (const e of catalog.entries) {
  if (!indexIds.has(e.id) && ["A", "B"].includes(e.risk.grade) && e.status === "verified")
    errors.push(`${e.id}: grade ${e.risk.grade} verified entry missing from index`);
}

if (errors.length) {
  console.error(`${errors.length} problem(s):`);
  for (const e of errors) console.error("  " + e);
  process.exit(1);
}
if (!quiet) console.log(`ok: ${catalog.entries.length} entries, ${index.entries.length} in feed`);
