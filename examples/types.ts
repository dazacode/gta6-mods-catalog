/**
 * Types for the catalog files. Pair with a runtime validator — this is the
 * shape, not the check.
 *
 * Field meanings and behaviour rules: ../../docs/FEED.md
 */

export type Grade = "A" | "B" | "C" | "D" | "E" | "F";
export type Target = "pc" | "pc-port" | "ps5-jailbreak" | "xbox";
export type Status = "verified" | "listed" | "placeholder" | "dead" | "archived" | "stale" | "duplicate";
export type InstallMethod = "download-asset" | "download-direct" | "git-build" | "git-clone" | "manual" | "purchase";

export interface Artifact {
  url: string;
  name: string | null;
  kind: "archive" | "binary" | "document" | "other";
  size: number | null;
  /** Present on ~74% of artifacts. Absent means unhashed, not safe. */
  sha256: string | null;
}

export interface Risk {
  score: number;
  grade: Grade;
  flags: string[];
}

export interface Trust {
  stars: number;
  forks: number;
  pushed_at: string | null;
  last_commit_at: string | null;
  age_days: number | null;
  archived: boolean;
  contributors: number;
  has_ci: boolean | null;
  has_release: boolean;
  release_asset_digests: number;
  asset_total_downloads: number;
}

export interface Provenance {
  source: string;
  url: string;
  title: string;
  http_status: number | null;
  crawled_at: string | null;
}

export interface Install {
  method: InstallMethod;
  notes: string | null;
  artifacts: Artifact[];
  requires: string[];
  conflicts: string[];
}

/** Slim feed entry — `data/index.json`. Everything here is installable. */
export interface IndexEntry {
  id: string;
  name: string;
  summary: string | null;
  kind: string;
  category: string;
  targets: Target[];
  status: "verified";
  license: string | null;
  version: string | null;
  repo: string | null;
  trust: Grade;
  risk: number;
  install: InstallMethod;
  artifacts: Artifact[];
  updated: string | null;
}

export interface IndexFile {
  schema_version: 1;
  generated_at: string;
  note: string;
  entries: IndexEntry[];
}

/** Full record — `data/catalog.json`. `risk` and `trust` are objects here. */
export interface CatalogEntry {
  id: string;
  name: string;
  aliases: string[];
  summary: string | null;
  kind: string;
  category: string;
  targets: Target[];
  author: { name: string | null; github: string | null; url: string | null };
  status: Status;
  repo: string | null;
  homepage: string | null;
  download_page?: string | null;
  license: string | null;
  version: string | null;
  price_usd?: number | null;
  size?: string | null;
  first_seen: string;
  last_seen: string;
  install: Install;
  trust: Trust | null;
  risk: Risk;
  virustotal?: { status: "clean" | "flagged" | "malicious"; detections: number; permalink: string | null };
  virus_scan_reported?: string | null;
  contents_audited?: boolean;
  signed?: boolean;
  artifact_files?: { name: string; bytes: number }[];
  duplicate_of?: string;
  same_name_as?: string[];
  related?: string[];
  flags: string[];
  provenance: Provenance[];
}
