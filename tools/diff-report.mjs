#!/usr/bin/env node
/**
 * Human-readable diff of the working tree against HEAD, for refresh PRs.
 * Writes refresh-report.md and prints the same thing.
 */
import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function show(rev) {
  try {
    return JSON.parse(
      execFileSync("git", ["show", `${rev}:data/catalog.json`], { cwd: ROOT, encoding: "utf8" }),
    );
  } catch {
    return { entries: [] };
  }
}

const before = new Map((show("HEAD").entries ?? []).map((e) => [e.id, e]));
const after = JSON.parse(execFileSync("cat", ["data/catalog.json"], { cwd: ROOT, encoding: "utf8" }));

const added = after.entries.filter((e) => !before.has(e.id));
const removed = [...before.values()].filter((e) => !after.entries.some((x) => x.id === e.id));
const changed = after.entries.filter((e) => {
  const b = before.get(e.id);
  return b && (b.risk.grade !== e.risk.grade || b.status !== e.status);
});

const line = (e) => `- \`${e.risk?.grade ?? "?"}\` ${e.name} (\`${e.id}\`)`;
const sections = [
  `## Refresh report`,
  ``,
  `+${added.length} added · -${removed.length} removed · ~${changed.length} re-graded · ${after.counts.placeholder} placeholder · ${after.counts.issues} open issues`,
  ``,
];
if (changed.length) sections.push(`### Re-graded`, ...changed.map((e) => `${line(e)} → \`${e.risk.grade}\` ${e.status}`), ``);
if (removed.length) sections.push(`### Removed`, ...removed.map(line), ``);
if (added.length) sections.push(`### Added`, ...added.map(line), ``);
if (!added.length && !removed.length && !changed.length) sections.push(`No entry-level change.`);

const body = sections.join("\n") + "\n";
await writeFile(path.join(ROOT, "refresh-report.md"), body);
process.stdout.write(body);
