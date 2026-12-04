#!/usr/bin/env node
/**
 * Build the catalog from the raw crawl.
 *
 * Inputs : data/raw/details.jsonl, data/raw/github.jsonl, data/raw/links.jsonl,
 *          data/mirrors.json (tools/find-mirrors.mjs), data/thumbnails.json (tools/find-thumbnails.mjs)
 * Outputs: data/catalog.json        — every entry, full record
 *          data/index.json          — slim launcher feed (verified/usable only)
 *          data/placeholders.json   — listed but not yet downloadable
 *          data/issues.json         — every defect found, with evidence
 *          data/duplicates.json     — merge groups
 *          data/sources.json        — crawl provenance per source
 *
 * Deterministic: same inputs produce byte-identical output.
 * Usage: node tools/build-catalog.mjs
 */
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const RAW = (f) => path.join(ROOT, "data", "raw", f);
const OUT = (f) => path.join(ROOT, "data", f);
const NOW = process.env.CATALOG_NOW ?? "2026-12-03T00:00:00Z";
const DAY = 86400_000;

const lines = async (f) =>
  (await readFile(RAW(f), "utf8")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));

const NAV = /^(features|topics|marketplace|sponsors|orgs|apps|open-source|resources|enterprise|solutions|security)\//;
const details = (await lines("details.jsonl")).filter((r) => !NAV.test(r.title));
const repos = new Map(
  (await lines("github.jsonl")).filter((r) => !r.error).map((r) => [r.repo.toLowerCase(), r]),
);
const manual = JSON.parse(await readFile(path.join(ROOT, "data", "manual.json"), "utf8"));
const vt = await readFile(path.join(ROOT, "data", "vt.json"), "utf8")
  .then((t) => JSON.parse(t))
  .catch(() => ({ results: {} }));
/* Copies of repos on other git hosts, keyed by lower-case owner/name. */
const mirrors = await readFile(path.join(ROOT, "data", "mirrors.json"), "utf8")
  .then((t) => JSON.parse(t).mirrors ?? {})
  .catch(() => ({}));
/* A picture per repo (social preview or README image), keyed by lower-case owner/name. */
const thumbnails = await readFile(path.join(ROOT, "data", "thumbnails.json"), "utf8")
  .then((t) => JSON.parse(t).thumbnails ?? {})
  .catch(() => ({}));
const links = new Map();
for (const l of await lines("links.jsonl")) {
  const k = `${l.id}|${l.url}`;
  links.set(k, l);
}

/* --------------------------------------------------------------- helpers */

const slug = (s) =>
  String(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);

const STOP = new Set([
  "gta", "gta6", "gtavi", "vi", "6", "mod", "mods", "the", "a", "for", "and", "of", "v",
  "pack", "addon", "add", "on", "new", "hd", "4k", "8k", "gta6mods", "pc", "ps5",
]);
const SYNONYM = {
  gun: "weapon", firearms: "weapon", firearm: "weapon",
  sound: "audio", sfx: "audio",
  car: "vehicle", auto: "vehicle",
  lighting: "light",
  atmosphere: "weather",
  redux: null, edition: null, remastered: null, overhaul: null, vol: null,
};
const tokens = (s) =>
  new Set(
    slug(String(s).replace(/natural\s*vision/gi, "naturalvision"))
      .split("-")
      .map((t) => (t in SYNONYM ? SYNONYM[t] : t))
      .filter((t) => t && !STOP.has(t) && !/^\d+(\.\d+)*$/.test(t)),
  );
const jaccard = (a, b) => {
  const A = tokens(a), B = tokens(b);
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const t of A) if (B.has(t)) hit++;
  return hit / (A.size + B.size - hit);
};

const daysSince = (iso) => (iso ? Math.round((Date.parse(NOW) - Date.parse(iso)) / DAY) : null);

function repoFrom(row) {
  if (row.github_repo) return row.github_repo.replace("https://github.com/", "").replace(/\.git$/, "");
  for (const u of [row.source_url, ...(row.download_urls ?? [])]) {
    const m = String(u).match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
    if (m && !/^(features|topics|marketplace|sponsors|orgs|apps)$/.test(m[1]))
      return `${m[1]}/${m[2]}`.replace(/\.git$/, "");
  }
  return null;
}

const KIND_RULES = [
  [/\b(launcher|front end)\b/i, "launcher"],
  [/\b(port|recomp|recompil|emulator|shim|layer)\b/i, "port"],
  [/\b(patch|fps|unlock|framegen|frame gen)\b/i, "patch"],
  [/\b(sdk|framework|script ?hook)\b/i, "framework"],
  [/\b(menu|trainer|cheat|esp|aimbot)\b/i, "menu"],
  [/\b(explorer|extractor|toolkit|browser|studio|inspector|decoder|tool|viewer|codec)\b/i, "tool"],
  [/\b(research|notes|format|curated|list|hub|database)\b/i, "research"],
  [/\b(converter|save)\b/i, "utility"],
  [/\b(car|vehicle|bike|boat|aircraft|train|excavator|apc|trailer)\b/i, "vehicle"],
  [/\b(map|interior|raceway|building)\b/i, "map"],
  [/\b(texture|graphic|visual|reshade|lighting|weather|cloud)\b/i, "graphics"],
  [/\b(radio|sound|audio|music)\b/i, "audio"],
  [/\b(weapon|shotgun|revolver|explosive)\b/i, "weapon"],
  [/\b(skin|character|jason|lucia|clothing|outfit|wardrobe|mandy)\b/i, "character"],
];

/* Installable shapes first so a launcher's primary pick is never a .md file. */
const ARTIFACT_ORDER = (name) =>
  /\.(zip|7z|rar|tar\.gz|tgz)$/i.test(name)
    ? 0
    : /\.(exe|msi|dmg|pkg|AppImage|bin)$/i.test(name)
      ? 1
      : /\.(md|txt|json|toml|yml|yaml|pdf)$/i.test(name)
        ? 3
        : 2;

const CATEGORY_OF_KIND = {
  vehicle: "vehicles",
  map: "maps",
  graphics: "graphics",
  audio: "audio",
  weapon: "weapons",
  character: "characters",
  menu: "scripts",
  patch: "scripts",
  utility: "scripts",
  framework: "tools",
  tool: "tools",
  research: "research",
  port: "ports",
  launcher: "tools",
  guide: "guides",
};

function classify(row) {
  const hay = `${row.title} ${row.description ?? ""} ${row.kind ?? ""}`;
  for (const [re, kind] of KIND_RULES) if (re.test(hay)) return kind;
  return "tool";
}

/* Risk model. Weights are the documented contract; see docs/SCORING.md. */
const W = {
  dead_upstream: 40,
  dead_download: 35,
  empty_archive: 30,
  no_download_target: 30,
  download_gated: 10,
  repo_page_not_artifact: 12,
  html_wall: 10,
  listing_only: 15,
  placeholder: 20,
  demo_content: 15,
  no_license: 12,
  license_unclear: 10,
  closed_source: 15,
  thirdparty_filehost: 10,
  unsigned_binary: 8,
  no_checksum: 8,
  stale_180d: 6,
  stale_90d: 10,
  single_contributor: 5,
  low_stars: 5,
  duplicate: 5,
  paid: 3,
  uniform_stats: 6,
  archived: 12,
  mirror_only: 15,
};

/* Sources whose own pages call the content demo/placeholder. */
const DEMO_SOURCES = new Set(["mods.vc", "gta6-mods.fr"]);

function riskOf(entry, ctx) {
  const flags = new Set(entry.flags);
  const add = (f) => flags.add(f);

  if (ctx.dead_upstream) add("dead_upstream");
  if (ctx.dead_download) add("dead_download");
  if (ctx.empty_archive) add("empty_archive");
  if (entry.status === "placeholder") add("placeholder");
  if (ctx.demo_content) add("demo_content");
  if (!ctx.has_target) add("no_download_target");
  if (ctx.gated) add("download_gated");
  if (ctx.repo_page) add("repo_page_not_artifact");
  if (ctx.html_wall) add("html_wall");
  if (ctx.listing_only) add("listing_only");
  if (ctx.closed_source) add("closed_source");
  if (ctx.thirdparty_host) add("thirdparty_filehost");
  if (ctx.unsigned) add("unsigned_binary");
  if (ctx.paid) add("paid");
  if (ctx.uniform_stats) add("uniform_stats");
  if (ctx.mirror_only) add("mirror_only");

  const repo = ctx.meta;
  if (repo) {
    if (!repo.license) add("no_license");
    else if (repo.license === "NOASSERTION") add("license_unclear");
    if (repo.archived) add("archived");
    const age = daysSince(repo.pushed_at);
    if (age != null && age > 180) add("stale_180d");
    else if (age != null && age > 90) add("stale_90d");
    if (repo.contributors.length <= 1) add("single_contributor");
    if (repo.stars < 5) add("low_stars");
    if (!repo.latest_release?.asset_digests) add("no_checksum");
  } else {
    // A mirror has the code, but not GitHub's licence and activity data.
    add(ctx.mirror_only ? "license_unclear" : "closed_source");
    add("no_checksum");
  }

  let score = 0;
  for (const f of flags) score += W[f] ?? 0;
  score = Math.min(100, score);

  const grade =
    score <= 10 ? "A" : score <= 20 ? "B" : score <= 35 ? "C" : score <= 50 ? "D" : score <= 65 ? "E" : "F";
  return { score, grade, flags: [...flags].sort() };
}

/* Source-level statistical tells: a marketplace where every entry carries the
 * exact same download and vote count is showing seeded numbers, not traffic. */
const statsBySource = {};
for (const r of details) {
  if (!r.downloads) continue;
  (statsBySource[r.source] ??= []).push(r.downloads);
}
const uniformSources = new Set();
for (const [src, arr] of Object.entries(statsBySource)) {
  if (arr.length < 10) continue;
  const mode = arr.slice().sort((x, y) => x - y)[Math.floor(arr.length / 2)];
  if (arr.filter((n) => n === mode).length / arr.length > 0.8) {
    uniformSources.add(src);
  }
}


/* ------------------------------------------------------- merge by repo */

const byRepo = new Map();
const listingOnly = [];

for (const row of details) {
  const repo = repoFrom(row) ?? manual[`listing-${slug(row.source)}-${slug(row.title)}`]?.repo ?? null;
  if (repo) {
    const k = repo.toLowerCase();
    if (!byRepo.has(k)) byRepo.set(k, []);
    byRepo.get(k).push({ ...row, repo_display: repo });
  } else {
    listingOnly.push(row);
  }
}

const entries = [];
const issues = [];

function linkFor(row, url) {
  return links.get(`${row.source_url}|${url}`) ?? null;
}

for (const [repoKey, rows] of [...byRepo].sort()) {
  const meta = repos.get(repoKey) ?? null;
  const repo = meta?.full_name ?? rows[0].repo_display;
  const primary = rows.find((r) => r.source === "inxanitylabs.com") ?? rows[0];
  const kind = meta ? classify({ title: meta.full_name.split("/")[1], description: meta.description }) : classify(primary);
  const mirror = mirrors[repoKey] ?? null;
  // GitHub no longer serves the repo (taken down or deleted, now or at the crawl), but a
  // mirror does: the entry stays installable from the mirror, and says so.
  const mirrorOnly = !!mirror && (!meta || (mirror.github_status != null && mirror.github_status !== 200));

  const idBase = `mod-${repo.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  let id = idBase;
  for (let n = 2; entries.some((e) => e.id === id); n++) id = `${idBase}-${n}`;
  const entry = {
    id,
    name: meta?.full_name.split("/")[1] ?? primary.title,
    aliases: [...new Set(rows.map((r) => r.title))].filter((t) => t !== entryName(primary, meta)),
    summary: meta?.description ?? primary.description ?? null,
    kind,
    category: CATEGORY_OF_KIND[kind] ?? "tools",
    targets: targetsOf(primary, meta),
    author: { name: repo.split("/")[0], github: `https://github.com/${repo.split("/")[0]}`, url: null },
    status: "verified",
    repo: `https://github.com/${repo}`,
    mirror: mirror?.url ?? null,
    thumbnail: thumbnails[repoKey]?.url ?? null,
    homepage: meta?.homepage || null,
    license: meta?.license ?? null,
    version: (primary.version ?? null) || meta?.latest_release?.tag || null,
    first_seen: NOW,
    last_seen: NOW,
    install: null,
    trust: null,
    risk: null,
    provenance: [],
    flags: [],
  };

  if (!meta && !mirrorOnly) entry.status = "dead";

  for (const row of rows) {
    const page = linkFor(row, row.source_url);
    entry.provenance.push({
      source: row.source,
      url: row.source_url,
      title: row.title,
      http_status: page?.status ?? row.http_status ?? null,
      crawled_at: row.crawled_at ?? null,
    });
    const dl = (row.download_urls ?? []).map((u) => linkFor(row, u)).filter(Boolean);
    if (dl.some((l) => l.flags.includes("dead"))) entry.flags.push("dead_download");
    if (dl.some((l) => l.flags.includes("html_wall"))) entry.flags.push("html_wall");
    if (row.virus_scan) entry.virus_scan_reported = row.virus_scan;
    if (row.hosted_on && !/github/i.test(row.hosted_on)) entry.flags.push("thirdparty_filehost");
  }

  // GitHub's release downloads go with the repo.
  const assets = mirrorOnly ? [] : (meta?.latest_release?.assets ?? []).filter((a) => a.digest);
  entry.install = {
    method: assets.length ? "download-asset" : meta?.language ? "git-build" : "git-clone",
    notes: null,
    artifacts: assets.sort((a, b) => ARTIFACT_ORDER(a.name) - ARTIFACT_ORDER(b.name)).map((a) => ({
      url: `https://github.com/${repo}/releases/download/${meta.latest_release.tag}/${a.name}`,
      name: a.name,
      kind: /\.(zip|7z|rar|tar\.gz|tgz)$/i.test(a.name)
        ? "archive"
        : /\.(exe|dll|msi|dmg|pkg|AppImage|bin)$/i.test(a.name)
          ? "binary"
          : /\.(md|txt|json|toml|yml|yaml|pdf)$/i.test(a.name)
            ? "document"
            : "other",
      size: a.size,
      sha256: a.digest?.replace(/^sha256:/, "") ?? null,
    })),
    requires: [],
    conflicts: [],
  };

  if (meta) {
    const age = daysSince(meta.pushed_at);
    entry.trust = {
      stars: meta.stars,
      forks: meta.forks,
      pushed_at: meta.pushed_at,
      last_commit_at: meta.last_commit_at,
      age_days: age,
      archived: meta.archived,
      contributors: meta.contributors.length + meta.anonymous_contributors,
      has_ci: meta.has_ci,
      has_release: !!meta.latest_release,
      release_asset_digests: meta.latest_release?.asset_digests ?? 0,
      asset_total_downloads: (meta.latest_release?.assets ?? []).reduce((n, a) => n + a.download_count, 0),
    };
    // Lifecycle: an archived or long-dead repo leaves the usable feed.
    if (meta.archived) entry.status = "archived";
    else if (age != null && age > 400) entry.status = "stale";
    if (meta.disabled) entry.status = "dead";
    entry.flags.push(...entry.flags);
  }

  const ctx = {
    meta,
    dead_upstream: !meta && !mirrorOnly,
    dead_download: entry.flags.includes("dead_download"),
    html_wall: entry.flags.includes("html_wall"),
    thirdparty_host: entry.flags.includes("thirdparty_filehost"),
    has_target: !!meta || mirrorOnly,
    // A repo page is a target for "manual" installs but not a checksummed artifact.
    repo_page: (!!meta || mirrorOnly) && !assets.length,
    mirror_only: mirrorOnly,
    listing_only: false,
    demo_content: rows.every((r) => DEMO_SOURCES.has(r.source)),
  };
  entry.risk = riskOf(entry, ctx);
  entry.flags = entry.risk.flags;
  entries.push(entry);
}

function entryName(row, meta) {
  return meta?.full_name.split("/")[1] ?? row.title;
}

function targetsOf(row, meta) {
  const hay = `${row.title} ${row.description ?? ""} ${row.kind ?? ""} ${meta?.description ?? ""} ${meta?.topics?.join(" ") ?? ""}`;
  const t = [];
  if (/ps5|playstation|jailbreak|payload|ppsa38500/i.test(hay)) t.push("ps5-jailbreak");
  if (/xbox|scarlett|series x|gdk/i.test(hay)) t.push("xbox");
  if (/pc port|victory|vi?ctory|xcl|mac|linux/i.test(hay)) t.push("pc-port");
  if (/^\s*$/.test(t.join(""))) t.push("pc");
  return t;
}

/* ------------------------------------------------ listing-only entries */

for (const row of listingOnly) {
  const kind = classify(row);
  const page = linkFor(row, row.source_url);
  const demo = DEMO_SOURCES.has(row.source);
  const dls = (row.download_urls ?? []).map((u) => linkFor(row, u)).filter(Boolean);
  const dead = dls.length > 0 && dls.every((d) => d.flags.includes("dead"));
  const empty = dls.length > 0 && dls.every((d) => d.length === 22);

  let status = "listed";
  if (demo || row.coming_soon) status = "placeholder";
  if (dead) status = "dead";
  if (row.source === "modland.net") status = dls.length ? "verified" : "listed";

  const entry = {
    id: `listing-${slug(row.source)}-${slug(row.title)}`,
    name: row.title,
    aliases: [],
    summary: row.description ?? null,
    kind,
    category: CATEGORY_OF_KIND[kind] ?? "misc",
    targets: targetsOf(row),
    author: { name: row.author ?? null, github: null, url: null },
    status,
    repo: null,
    homepage: row.source_url,
    license: null,
    version: row.version ?? null,
    first_seen: NOW,
    last_seen: NOW,
    install: {
      method: dls.length ? "download-direct" : row.price_usd ? "purchase" : "manual",
      notes: null,
      artifacts: dls.map((d) => ({
        url: d.url,
        name: d.final_url.split("/").pop() || null,
        kind: "archive",
        size: d.length,
        sha256: row.sha256 ?? null,
      })),
      requires: [],
      conflicts: [],
    },
    trust: null,
    risk: null,
    provenance: [
      {
        source: row.source,
        url: row.source_url,
        title: row.title,
        http_status: page?.status ?? row.http_status ?? null,
        crawled_at: row.crawled_at ?? null,
      },
    ],
    flags: [],
  };
  if (row.price_usd) entry.price_usd = row.price_usd;
  if (row.size) entry.size = row.size;
  if (row.virus_scan) entry.virus_scan_reported = row.virus_scan;

  const ctx = {
    meta: null,
    dead_download: dead,
    empty_archive: empty,
    has_target: dls.length > 0 && !dead,
    gated: row.source === "gta6-mods.fr",
    html_wall: dls.some((d) => d.flags.includes("html_wall")),
    listing_only: true,
    demo_content: demo,
    closed_source: true,
    thirdparty_host: dls.some((d) => /seolink|\.cfd|\.xyz|\.top/.test(d.url)),
    unsigned: dls.some((d) => /\.(exe|dll)$/i.test(d.url)) || /injector|trainer|menu/i.test(row.title),
    paid: !!row.price_usd,
    uniform_stats: uniformSources.has(row.source),
  };
  entry.risk = riskOf(entry, ctx);
  entry.flags = entry.risk.flags;
  entries.push(entry);

  for (const d of dls) {
    if (d.flags.includes("dead"))
      issues.push({ id: entry.id, type: "dead_download", url: d.url, status: d.status, evidence: "link check" });
    if (d.flags.includes("html_wall"))
      issues.push({ id: entry.id, type: "html_wall", url: d.url, status: d.status, evidence: d.content_type });
    if (d.length === 22)
      issues.push({ id: entry.id, type: "empty_archive", url: d.url, evidence: "22-byte zip (end-of-central-directory only)" });
  }
}

/* --------------------------------------------------------- duplicates */

const dupGroups = [];
const open = entries.filter((e) => !e.repo);
for (let i = 0; i < open.length; i++) {
  for (let j = i + 1; j < open.length; j++) {
    const a = open[i], b = open[j];
    if (a.status === "dead" || b.status === "dead") continue;
    if (a.category !== b.category) continue;
    const score = jaccard(a.name, b.name);
    const aTokens = tokens(a.name), bTokens = tokens(b.name);
    const sameSet = aTokens.size && aTokens.size === bTokens.size && [...aTokens].every((t) => bTokens.has(t));
    if (score >= 0.75 || sameSet) dupGroups.push({ keep: a, drop: b, score });
  }
}
// A dead marketplace copy of a live repo entry is still a duplicate worth hiding.
for (const e of entries.filter((x) => !x.repo && x.status === "dead")) {
  const live = entries.find(
    (x) => x.repo && (jaccard(x.name, e.name) >= 0.7 || x.aliases.some((a) => jaccard(a, e.name) >= 0.7)),
  );
  if (live) dupGroups.push({ keep: live, drop: e, score: jaccard(live.name, e.name), crossSource: true });
}

const byId = new Map(entries.map((e) => [e.id, e]));
for (const g of dupGroups) {
  if (!byId.has(g.drop.id)) continue;
  g.drop.duplicate_of = g.keep.id;
  g.drop.status = "duplicate";
  g.drop.flags = [...new Set([...g.drop.flags, "duplicate"])].sort();
}

for (const e of entries) {
  if (!e.repo && e.provenance.some((p) => uniformSources.has(p.source))) e.flags.push("uniform_stats");
  const m = manual[e.id];
  if (m) {
    e.install.method = "download-direct";
    e.install.artifacts = [
      { url: m.artifact_url, name: "GTA6_Travers_Cheat_Menu_modland.zip", kind: "archive", size: m.artifact_bytes, sha256: m.sha256 },
    ];
    e.install.notes = m.notes;
    e.contents_audited = true;
    e.download_page = m.download_page ?? null;
    e.flags = e.flags.filter((f) => f !== "html_wall");
    if (m.mirror_note) e.install.notes = `${m.notes} ${m.mirror_note}`;
    e.artifact_files = m.files;
    e.signed = m.signed;
    e.flags = e.flags.filter((f) => f !== "no_checksum");
    if (e.risk) e.risk.flags = e.flags;
  }
  if (e.summary && /^Contribute to .* development by creating an account/.test(e.summary)) {
    e.summary = null;
  }
  const vtEntries = e.install.artifacts.map((a) => vt.results?.[a.sha256]).filter(Boolean);
  if (vtEntries.length) {
    const bad = vtEntries.reduce((n, v) => n + (v.detections ?? 0), 0);
    e.virustotal = {
      status: bad === 0 ? "clean" : bad <= 3 ? "flagged" : "malicious",
      detections: bad,
      permalink: vtEntries[0].permalink ?? null,
    };
    if (bad > 3) e.flags = [...new Set([...e.flags, "vt_malicious"])].sort();
    else if (bad > 0) e.flags = [...new Set([...e.flags, "vt_flagged"])].sort();
  }
}

/* Repos that share a display name are different artefacts, not duplicates. */
const byName = {};
for (const e of entries.filter((x) => x.repo)) (byName[slug(e.name)] ??= []).push(e);
for (const group of Object.values(byName)) {
  if (group.length < 2) continue;
  for (const e of group) {
    e.same_name_as = group.filter((o) => o !== e).map((o) => o.id).sort();
    e.flags = [...new Set([...e.flags, "same_name_different_repo"])].sort();
  }
}

for (const e of entries) {
  e.flags = [...new Set(e.flags)].sort();
  e.risk.flags = e.flags;
}

/* ------------------------------------------------------------ relations */

/* Conceptual siblings that are not the same artifact, so they stay separate
 * entries: versioned renames and near-identical placeholder pitches. */
const RELATED = [
  ["naturalvisionredux", "naturalvisionvi"],
  ["weaponaudiooverhaul", "soundoverhalffirearms"],
  ["weaponaudiooverhaul", "advancedgunsounds"],
  ["weatherfxoverhaul", "weathercontrolscript"],
  ["weatherfxoverhaul", "weathertogglequick"],
  ["8kcharacterskins", "jasoncharacteroverhaul"],
  ["8kcharacterskins", "luciacharacteroverhaul"],
  ["customradiostations", "latinhitsstation"],
  ["customradiostations", "lofichillradio"],
  ["customradiostations", "80sradiostation"],
  ["modinstallersuite", "garagebenchmodmanager"],
];
const key = (e) => slug(e.name);
for (const [a, b] of RELATED) {
  const ea = entries.find((e) => key(e) === a);
  const eb = entries.find((e) => key(e) === b);
  if (ea && eb && ea !== eb) {
    ea.related = [...new Set([...(ea.related ?? []), eb.id])].sort();
    eb.related = [...new Set([...(eb.related ?? []), ea.id])].sort();
  }
}

/* ------------------------------------------------------------- output */

const live = entries.filter((e) => !e.duplicate_of);
const slim = (e) => ({
  id: e.id,
  name: e.name,
  summary: e.summary,
  kind: e.kind,
  category: e.category,
  targets: e.targets,
  status: e.status,
  license: e.license,
  version: e.version,
  repo: e.repo,
  // Only while GitHub does not serve `repo`: clone from here instead.
  mirror: e.flags.includes("mirror_only") ? e.mirror : null,
  thumbnail: e.thumbnail ?? null,
  trust: e.risk.grade,
  risk: e.risk.score,
  install: e.install.method,
  artifacts: e.install.artifacts,
  updated: e.trust?.pushed_at ?? null,
});

const rank = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5 };
const sortFn = (a, b) =>
  (rank[a.risk.grade] - rank[b.risk.grade]) ||
  ((b.trust?.stars ?? 0) - (a.trust?.stars ?? 0)) ||
  a.name.localeCompare(b.name);

const usable = live
  .filter((e) => e.status === "verified" && ["A", "B", "C", "D"].includes(e.risk.grade))
  .sort(sortFn);

/* Repos that 404'd during enrichment and never produced an entry. */
for (const r of (await lines("github.jsonl")).filter((x) => x.error && !NAV.test(x.repo))) {
  const id = `mod-${r.repo.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  if (live.some((e) => e.id === id)) continue;
  live.push({
    id,
    name: r.repo.split("/")[1],
    aliases: [],
    summary: null,
    kind: classify({ title: r.repo.split("/")[1] }),
    category: "tools",
    targets: ["pc"],
    author: { name: r.repo.split("/")[0], github: `https://github.com/${r.repo.split("/")[0]}`, url: null },
    status: "dead",
    repo: `https://github.com/${r.repo}`,
    homepage: null,
    license: null,
    version: null,
    first_seen: NOW,
    last_seen: NOW,
    install: { method: "git-clone", notes: null, artifacts: [], requires: [], conflicts: [] },
    trust: null,
    risk: { score: 40, grade: "F", flags: ["dead_upstream", "closed_source", "no_checksum"] },
    provenance: [{ source: "github", url: `https://github.com/${r.repo}`, title: r.repo, http_status: 404, crawled_at: NOW }],
    flags: ["dead_upstream", "closed_source", "no_checksum"],
  });
}


/* Dead upstream repos are issues too. */
for (const e of live) {
  if (e.status === "dead" && e.repo) {
    issues.push({ id: e.id, type: "dead_upstream", url: e.repo, status: 404, evidence: "GitHub API 404" });
  }
  if (e.flags.includes("mirror_only")) {
    const m = mirrors[e.repo.replace("https://github.com/", "").toLowerCase()];
    issues.push({
      id: e.id,
      type: "upstream_gone_mirror_used",
      url: e.repo,
      status: m?.github_status ?? 404,
      evidence: `GitHub does not serve it; installs come from ${e.mirror}`,
    });
  }
  if (e.provenance[0]?.source === "gta-6-mods.com") {
    issues.push({
      id: e.id,
      type: "inert_download_button",
      url: e.provenance[0].url,
      evidence: "'Go to Download Page' is a <button> with no href and no URL in the page payload",
    });
  }
  if (e.provenance[0]?.source === "gta6-mods.fr") {
    issues.push({
      id: e.id,
      type: "empty_archive_by_policy",
      url: e.provenance[0].url,
      evidence: "site states the downloadable archives are empty demo files",
    });
  }
}

const catalog = {
  schema_version: 1,
  generated_at: NOW,
  game: {
    title: "Grand Theft Auto VI",
    platforms_shipped: ["ps5", "xbox-series"],
    pc_status: "unreleased; community PC ports only",
    note: "No official mod support. Rockstar/Take-Two marks belong to them.",
  },
  counts: {
    entries: live.length,
    usable: usable.length,
    placeholder: live.filter((e) => e.status === "placeholder").length,
    dead: live.filter((e) => e.status === "dead").length,
    duplicates: dupGroups.length,
    issues: issues.length,
  },
  entries: live.sort(sortFn),
};

await writeFile(OUT("catalog.json"), JSON.stringify(catalog, null, 2) + "\n");
await writeFile(
  OUT("index.json"),
  JSON.stringify(
    {
      schema_version: 1,
      generated_at: NOW,
      note: "Slim launcher feed. Full records in catalog.json; verify artifacts by sha256.",
      entries: usable.map(slim),
    },
    null,
    2,
  ) + "\n",
);
await writeFile(
  OUT("placeholders.json"),
  JSON.stringify(
    {
      schema_version: 1,
      generated_at: NOW,
      note: "Listed by a marketplace but not yet installable. Do not show as download-ready.",
      entries: live.filter((e) => e.status === "placeholder").map(slim),
    },
    null,
    2,
  ) + "\n",
);
await writeFile(
  OUT("duplicates.json"),
  JSON.stringify(
    {
      schema_version: 1,
      generated_at: NOW,
      groups: dupGroups.map((g) => ({
        keep: g.keep.id,
        drop: g.drop.id,
        similarity: Number(g.score.toFixed(2)),
        cross_source: !!g.crossSource,
        keep_name: g.keep.name,
        drop_name: g.drop.name,
      })),
    },
    null,
    2,
  ) + "\n",
);

await writeFile(
  OUT("issues.json"),
  JSON.stringify(
    {
      schema_version: 1,
      generated_at: NOW,
      note: "Defects found by the crawl. Re-check before promoting an entry.",
      issues: issues.sort((a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id)),
    },
    null,
    2,
  ) + "\n",
);

const sourceStats = {};
for (const r of details) {
  const s = (sourceStats[r.source] ??= { rows: 0, with_target: 0, dead_target: 0 });
  s.rows++;
  if ((r.download_urls ?? []).length) s.with_target++;
}
await writeFile(
  OUT("sources.json"),
  JSON.stringify(
    {
      schema_version: 1,
      generated_at: NOW,
      note: "What each source actually provided on the crawl date.",
      sources: [
        { id: "inxanitylabs.com", role: "curated tracker", ...sourceStats["inxanitylabs.com"], verdict: "highest signal; links upstream" },
        { id: "mods.vc", role: "marketplace", ...sourceStats["mods.vc"], verdict: "demo previews; every download is an empty zip" },
        { id: "gtamodding.net", role: "marketplace", ...sourceStats["gtamodding.net"], verdict: "115 entries, all 'coming soon' but one" },
        { id: "gta6-mods.fr", role: "marketplace", ...sourceStats["gta6-mods.fr"], verdict: "demo content, site says archives are empty" },
        { id: "gta-6-mods.com", role: "marketplace", ...sourceStats["gta-6-mods.com"], verdict: "download button is inert" },
        { id: "gta6-mods.io", role: "marketplace", ...sourceStats["gta6-mods.io"], verdict: "one tool, honestly marked unscanned, links GitHub" },
        { id: "modland.net", role: "marketplace", ...sourceStats["modland.net"], verdict: "63 entries, 57 news, 1 real file" },
        { id: "github", role: "upstream", rows: repos.size, verdict: "source of truth for code and digests" },
      ],
    },
    null,
    2,
  ) + "\n",
);

console.log(
  `entries ${live.length} usable ${usable.length} placeholders ${catalog.counts.placeholder} dead ${catalog.counts.dead} dupes ${dupGroups.length} issues ${issues.length}`,
);
console.log("sha1", createHash("sha1").update(JSON.stringify(catalog)).digest("hex").slice(0, 12));
