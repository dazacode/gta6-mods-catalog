#!/usr/bin/env node
/**
 * Small read-only query tool. Exists so contributors do not grep raw JSON.
 *
 *   node tools/cat.mjs stats
 *   node tools/cat.mjs list --target ps5-jailbreak --grade A
 *   node tools/cat.mjs list --status placeholder --source mods.vc --limit 10
 *   node tools/cat.mjs show <id>
 *   node tools/cat.mjs issues --type dead_upstream
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (f) => readFile(path.join(ROOT, "data", f), "utf8").then(JSON.parse);
const [cmd = "stats", ...rest] = process.argv.slice(2);
const arg = (name) => {
  const i = rest.indexOf(`--${name}`);
  return i === -1 ? null : rest[i + 1];
};
const flag = (name) => rest.includes(`--${name}`);

const catalog = await read("catalog.json");

if (cmd === "stats") {
  const by = (fn) => {
    const m = {};
    for (const e of catalog.entries) {
      const k = fn(e);
      m[k] = (m[k] ?? 0) + 1;
    }
    return m;
  };
  console.log(
    JSON.stringify(
      {
        counts: catalog.counts,
        byStatus: by((e) => e.status),
        byGrade: by((e) => e.risk.grade),
        bySource: by((e) => e.provenance[0].source),
        flagged: catalog.entries.filter((e) => e.risk.flags.length).length,
      },
      null,
      2,
    ),
  );
} else if (cmd === "list") {
  const limit = Number(arg("limit") ?? 30);
  const target = arg("target");
  const grade = arg("grade");
  const status = arg("status");
  const source = arg("source");
  const kind = arg("kind");
  const rows = catalog.entries
    .filter((e) => (!target || e.targets.includes(target)))
    .filter((e) => (!grade || e.risk.grade === grade))
    .filter((e) => (!status || e.status === status))
    .filter((e) => (!kind || e.kind === kind))
    .filter((e) => (!source || e.provenance.some((p) => p.source === source)))
    .slice(0, limit);
  for (const e of rows)
    console.log(
      [e.risk.grade, String(e.risk.score).padStart(3), e.status.padEnd(11), e.id].join("  ") + `  ${e.name}`,
    );
  console.log(`\n${rows.length} shown`);
} else if (cmd === "show") {
  const id = rest.find((r) => !r.startsWith("--"));
  const e = catalog.entries.find((x) => x.id === id);
  if (!e) {
    console.error("not found");
    process.exit(1);
  }
  console.log(JSON.stringify(e, null, 2));
} else if (cmd === "issues") {
  const issues = await read("issues.json");
  const type = arg("type");
  const limit = Number(arg("limit") ?? 50);
  const rows = issues.issues.filter((i) => !type || i.type === type).slice(0, limit);
  for (const i of rows) console.log(`${i.type.padEnd(24)} ${i.id}  ${i.url ?? ""}`);
  console.log(`\n${rows.length} shown`);
} else {
  console.error("unknown command: " + cmd);
  process.exit(1);
}
