/**
 * Minimal client. Framework-agnostic — wire the callbacks to your downloader
 * and UI.
 *
 *   const catalog = createCatalog();
 *   const pc = await catalog.pcProjects();
 *   const { tempPath } = await catalog.install(pc[0], pc[0].artifacts[0], {
 *     download: myDownloader,
 *     onProgress: (p) => setProgress(p),
 *   });
 */

import { createHash } from "node:crypto";
import type { Artifact, IndexEntry, IndexFile } from "./types.ts";

const FEED_URL =
  "https://raw.githubusercontent.com/dazacode/gta6-mods-catalog/main/data/index.json";
const STALE_AFTER_MS = 72 * 3600_000;
const AUTO_INSTALL_GRADES = new Set(["A", "B"]);

export interface FetchLike {
  (url: string, init?: RequestInit): Promise<Response>;
}

export interface InstallHooks {
  /** Must resolve to a local file path. */
  download(url: string, dest: string, onProgress: (ratio: number) => void): Promise<string>;
  dest: string;
  onProgress?: (ratio: number) => void;
  /** Return false to abort on a grade C or worse. Default: ask. */
  confirmRisk?: (entry: IndexEntry, reasons: string[]) => Promise<boolean>;
}

export function createCatalog(opts: { fetch?: FetchLike; url?: string } = {}) {
  const doFetch = opts.fetch ?? fetch;
  const url = opts.url ?? FEED_URL;
  let cache: { at: number; file: IndexFile } | null = null;

  async function load(): Promise<IndexFile> {
    if (cache && Date.now() - cache.at < STALE_AFTER_MS) return cache.file;
    const res = await doFetch(url, { headers: { accept: "application/json" } });
    if (!res.ok) throw new Error(`catalog ${res.status}`);
    const file = (await res.json()) as IndexFile;
    if (file.schema_version !== 1) throw new Error(`unsupported schema ${file.schema_version}`);
    cache = { at: Date.now(), file };
    return file;
  }

  function warm(): boolean {
    return !!cache;
  }

  function stale(): boolean {
    return !cache || Date.now() - cache.at > STALE_AFTER_MS;
  }

  async function entries(): Promise<IndexEntry[]> {
    // Never show a placeholder as installable, whatever the file says.
    return (await load()).entries.filter((e) => e.status === "verified");
  }

  return {
    warm,
    stale,
    entries,
    async pcProjects() {
      return (await entries()).filter((e) => e.targets.some((t) => t === "pc" || t === "pc-port"));
    },
    async ps5Projects() {
      return (await entries()).filter((e) => e.targets.includes("ps5-jailbreak"));
    },
    /** Search is client-side on purpose: the feed is small and cached. */
    async search(q: string) {
      const needle = q.toLowerCase();
      return (await entries()).filter(
        (e) => e.name.toLowerCase().includes(needle) || (e.summary ?? "").toLowerCase().includes(needle),
      );
    },

    async install(entry: IndexEntry, artifact: Artifact, hooks: InstallHooks) {
      const reasons = riskReasons(entry);
      if (!AUTO_INSTALL_GRADES.has(entry.trust) && hooks.confirmRisk) {
        if (!(await hooks.confirmRisk(entry, reasons))) throw new Error("declined");
      }

      const path = await hooks.download(artifact.url, hooks.dest, (r) => hooks.onProgress?.(r));

      // A missing digest is not a pass. Report it instead of faking a tick.
      if (!artifact.sha256) return { tempPath: path, verified: false as const };

      const actual = await hashFile(path);
      if (actual !== artifact.sha256) {
        throw Object.assign(new Error("checksum mismatch"), {
          expected: artifact.sha256,
          actual,
          tempPath: path,
        });
      }
      return { tempPath: path, verified: true as const };
    },
  };
}

function riskReasons(entry: IndexEntry): string[] {
  const out = [`grade ${entry.trust} (risk ${entry.risk})`];
  if (!entry.license) out.push("no licence — all rights reserved");
  if (entry.artifacts.every((a) => !a.sha256)) out.push("no published checksum");
  if (entry.targets.includes("pc-port")) out.push("community PC port, not a native build");
  return out;
}

async function hashFile(path: string): Promise<string> {
  const { readFile } = await import("node:fs/promises");
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

export type { IndexEntry, IndexFile, Artifact } from "./types.ts";
