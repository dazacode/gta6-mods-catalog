#!/usr/bin/env node
/**
 * Scrape every source listing into data/raw/<source>/ and data/raw/listings.jsonl
 *
 * Raw HTML is kept so every catalog row can be audited against what the source
 * actually said on the crawl date. Nothing here is trusted; verification is a
 * separate step (tools/verify.mjs).
 *
 * Usage: node tools/scrape.mjs [--only source] [--delay ms]
 */
import { mkdir, writeFile, appendFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const UA =
  "gta6-mods-catalog/1.0 (+https://github.com/dazacode/gta6-mods-catalog; catalog crawler)";

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const delayMs = args.includes("--delay")
  ? Number(args[args.indexOf("--delay") + 1])
  : 1200;

const ROOT = path.resolve(import.meta.dirname, "..");
const RAW = path.join(ROOT, "data", "raw");
const LISTINGS = path.join(RAW, "listings.jsonl");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, attempt = 0) {
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html,*/*" },
      redirect: "follow",
    });
    const body = await res.text();
    return { url, finalUrl: res.url, status: res.status, body };
  } catch (err) {
    if (attempt < 2) {
      await sleep(2000 * (attempt + 1));
      return get(url, attempt + 1);
    }
    return { url, finalUrl: url, status: 0, body: "", error: String(err) };
  }
}

function decode(s) {
  return String(s)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function strip(html) {
  return decode(String(html).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

async function save(source, url, body, ext = "html") {
  const dir = path.join(RAW, source);
  await mkdir(dir, { recursive: true });
  const name = createHash("sha1").update(url).digest("hex").slice(0, 16);
  await writeFile(path.join(dir, `${name}.${ext}`), body);
  return name;
}

async function record(rows) {
  if (!rows.length) return;
  await appendFile(LISTINGS, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
}

const CRAWLED_AT = new Date().toISOString();

/* ---------------------------------------------------------------- sources */

const SOURCES = {
  /* WordPress demo marketplace: one listing page holds every entry. The card
   * markup is Elementor soup, so collect candidate URLs then read each page's
   * own <title>/h1 rather than parsing the card. */
  async "gta6-mods.fr"() {
    const page = await get("https://gta6-mods.fr/en/mods/");
    await save("gta6-mods.fr", page.url, page.body);
    const skip = /\/en\/(mods|category|categories|profile|registration|put-a-mod-online|contact|terms-of-use|legal-notices|cookie-policy|privacy-policy|community-rules|reinitialisation-du-mot-de-passe|gta-vi|fivem|openiv|rockstar)\//;
    const urls = new Set();
    for (const m of page.body.matchAll(/href="(https:\/\/gta6-mods\.fr\/en\/[a-z0-9-]+\/)"/g)) {
      if (!skip.test(m[1])) urls.add(m[1]);
    }
    const rows = [];
    for (const url of urls) {
      const detail = await get(url);
      await save("gta6-mods.fr", url, detail.body);
      const title =
        strip(detail.body.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "") ||
        strip(detail.body.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/ - GTA 6 Mods$/, "");
      if (title) rows.push(base("gta6-mods.fr", url, title));
      await sleep(400);
    }
    return dedupeRows(rows);
  },

  /* Two entries, both "External" with no hosted file. */
  async "gta-6-mods.com"() {
    const page = await get("https://gta-6-mods.com/mods");
    await save("gta-6-mods.com", page.url, page.body);
    const rows = [];
    for (const m of page.body.matchAll(/<a[^>]+href="(\/mods\/[a-z0-9-]+)"[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/g))
      rows.push(base("gta-6-mods.com", "https://gta-6-mods.com" + m[1], strip(m[2])));
    return rows;
  },

  /* Single tool entry. */
  async "gta6-mods.io"() {
    const page = await get("https://gta6-mods.io/mods");
    await save("gta6-mods.io", page.url, page.body);
    const rows = [];
    for (const m of page.body.matchAll(
      /<a[^>]+href="(\/mods\/[a-z0-9-]+)"[\s\S]{0,400}?<span class="sr-only">([\s\S]*?)<\/span>/g,
    )) rows.push(base("gta6-mods.io", "https://gta6-mods.io" + m[1], strip(m[2])));
    return rows;
  },

  /* 5 listing pages, 115 entries, nearly all "Coming soon". */
  async "gtamodding.net"() {
    const rows = [];
    for (let p = 1; p <= 5; p++) {
      const url = p === 1 ? "https://gtamodding.net/marketplace" : `https://gtamodding.net/marketplace?page=${p}`;
      const page = await get(url);
      await save("gtamodding.net", url, page.body);
      for (const m of page.body.matchAll(/<a href="(\/mod\/[a-z0-9-]+)">([^<]{2,120})<\/a>/g)) {
        rows.push(base("gtamodding.net", "https://gtamodding.net" + m[1], decode(m[2])));
      }
      await sleep(delayMs);
    }
    return dedupeRows(rows);
  },

  /* Marketplace listing; most rows are news posts, filtered later. */
  async "modland.net"() {
    const rows = [];
    for (let p = 1; p <= 10; p++) {
      const url = p === 1 ? "https://www.modland.net/gta-6-mods" : `https://www.modland.net/gta-6-mods/page/${p}`;
      const page = await get(url);
      await save("modland.net", url, page.body);
      for (const m of page.body.matchAll(
        /<h2>\s*<a href="(https:\/\/www\.modland\.net\/gta-6-mods\/[^"]+\.html)"[^>]*>(.*?)<\/a>/gis,
      )) rows.push(base("modland.net", m[1], strip(m[2])));
      await sleep(delayMs);
    }
    return dedupeRows(rows);
  },

  /* 27 sub-categories, 3 preview entries each. */
  async "mods.vc"() {
    const cats = [
      "cars", "motorcycles", "boats", "aircraft", "emergency-vehicles", "vehicle-packs",
      "player-models", "peds", "clothing", "animations",
      "weapon-models", "weapon-packs",
      "gameplay", "missions", "trainers-menus", "utilities",
      "map-additions", "interiors", "map-edits",
      "visual-presets", "textures", "weather-lighting",
      "sound-effects", "radio-music",
      "tools", "savegames", "other",
    ];
    const rows = [];
    for (const c of cats) {
      const url = `https://mods.vc/categories/${c}`;
      const page = await get(url);
      await save("mods.vc", url, page.body);
      for (const m of page.body.matchAll(
        /<a href="(https:\/\/mods\.vc\/mods\/[a-z0-9-]+)"[^>]*>([^<]{2,140})<\/a>/g,
      )) rows.push({ ...base("mods.vc", m[1], decode(m[2])), category_slug: c });
      await sleep(400);
    }
    return dedupeRows(rows);
  },

  /* 64 tracked projects with GitHub repos, stars and push dates. The page
   * carries a JSON-LD ItemList, which is the cleanest way in. */
  async "inxanitylabs.com"() {
    const rows = [];
    const seen = new Set();
    for (const pagePath of ["/games/gta-6/mods", "/games/gta-6/tools"]) {
      const url = "https://www.inxanitylabs.com" + pagePath;
      const page = await get(url);
      await save("inxanitylabs.com", url, page.body);
      for (const m of page.body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        let data;
        try {
          data = JSON.parse(m[1]);
        } catch {
          continue;
        }
        const lists = [data, ...(Array.isArray(data["@graph"]) ? data["@graph"] : [])]
          .filter((d) => d && d["@type"] === "ItemList");
        for (const list of lists) {
          for (const item of list.itemListElement ?? []) {
            if (!item?.url || !item?.name || seen.has(item.url)) continue;
            seen.add(item.url);
            rows.push(base("inxanitylabs.com", abs(item.url), item.name));
          }
        }
      }
      await sleep(delayMs);
    }
    return dedupeRows(rows);
  },

  /* Cloudflare blocks server-side fetches; this snapshot comes from the
   * rendered page (tools/README.md records how). 63 entries, 57 of them news;
   * only these carry a downloadable file. */
  async "modland.net"() {
    const rows = [
      base(
        "modland.net",
        "https://www.modland.net/gta-6-mods/mod-menu-travers-for-pc-cheat-menu.html",
        "Mod Menu Travers for PC (Cheat menu)",
      ),
      base(
        "modland.net",
        "https://www.modland.net/gta-6-mods/how-to-unlock-60120-fps-in-gta-6-on-ps5-ps5-pro-xbox-series-xs-2026-working-method-nvidia-amd.html",
        "How to Unlock 60/120 FPS in GTA 6 on PS5, PS5 Pro & Xbox Series X|S",
      ),
    ];
    return rows;
  },

  /* Repos already known to the scene, used to resolve listings to upstream. */
  async "github"() {
    const rows = [];
    const page = await get("https://github.com/Ahmet-Dedeler/awesome-gta6-reverse-engineering");
    await save("github", page.url, page.body);
    for (const m of page.body.matchAll(/href="(https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)"/g)) {
      const url = m[1].replace(/\/$/, "");
      if (/awesome-gta6-reverse-engineering\/?(#|$)/.test(url)) continue;
      rows.push(base("github", url, url.split("/").slice(3).join("/")));
    }
    return dedupeRows(rows);
  },
};

function abs(u) {
  return u.startsWith("/") ? "https://www.inxanitylabs.com" + u : u;
}

function base(source, url, title) {
  return { source, source_url: url, title, crawled_at: CRAWLED_AT };
}

function dedupeRows(rows) {
  const seen = new Set();
  return rows.filter((r) => {
    if (!r.title || r.title.length < 2) return false;
    if (seen.has(r.source_url)) return false;
    seen.add(r.source_url);
    return true;
  });
}

/* ------------------------------------------------------------------- run */

await mkdir(RAW, { recursive: true });
if (!only) await writeFile(LISTINGS, "");
for (const [name, fn] of Object.entries(SOURCES)) {
  if (only && name !== only) continue;
  process.stdout.write(`scrape ${name} ... `);
  try {
    const rows = await fn();
    await record(rows);
    console.log(`${rows.length} rows`);
  } catch (err) {
    console.log(`FAILED ${err.message}`);
  }
}
console.log("done ->", LISTINGS);
