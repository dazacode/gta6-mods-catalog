#!/usr/bin/env node
/**
 * Fetch every listing's detail page and extract structured fields + evidence.
 *
 * Output: data/raw/details.jsonl, plus the HTML under data/raw/<source>/detail/.
 * The point is to record, for each listing, whether a usable download target
 * actually exists — the main quality signal this catalog is built on.
 *
 * Usage: node tools/fetch-details.mjs [--only source] [--limit n]
 */
import { mkdir, writeFile, readFile, appendFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const ROOT = path.resolve(import.meta.dirname, "..");
const RAW = path.join(ROOT, "data", "raw");
const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rows = (await readFile(path.join(RAW, "listings.jsonl"), "utf8"))
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l))
  .filter((r) => !only || r.source === only);

function decode(s) {
  return String(s)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}
function text(html) {
  return decode(
    String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " "),
  )
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const num = (s) => (s == null ? null : Number(String(s).replace(/[^\d.]/g, "")) || 0);

/** Extract fields per source. Each parser documents why it looks where it does. */
const PARSERS = {
  "gtamodding.net"(h) {
    const body = text(h);
    return {
      category: body.match(/Marketplace › ([^›]+) ›/)?.[1]?.trim() ?? null,
      price_usd: body.match(/\$(\d+(?:\.\d+)?)/)?.[1] ? Number(body.match(/\$(\d+(?:\.\d+)?)/)[1]) : null,
      size: body.match(/Size ([\d.]+ ?[KMGT]B)/)?.[1] ?? null,
      updated: body.match(/Updated ([A-Z][a-z]{2} \d{1,2}, \d{4})/)?.[1] ?? null,
      product_id: h.match(/data-product-id="([^"]+)"/)?.[1] ?? null,
      coming_soon: /coming soon|not yet on sale/i.test(body),
      download_urls: [],
      description: text(h.match(/Description<\/h\d>([\s\S]*?)<(?:h\d|section)/i)?.[1] ?? "").slice(0, 2000),
    };
  },

  "mods.vc"(h, url) {
    const body = text(h);
    return {
      version: body.match(/\bv(\d+\.\d+\.\d+)/)?.[1] ?? null,
      author: body.match(/by ([A-Za-z0-9 _.-]{2,40}) · updated/)?.[1]?.trim() ?? null,
      rating: body.match(/(\d\.\d) \((\d+)\)/)?.[1] ? Number(body.match(/(\d\.\d) \((\d+)\)/)[1]) : null,
      votes: body.match(/\((\d+)\) \d+ downloads/)?.[1] ? Number(body.match(/\((\d+)\) \d+ downloads/)[1]) : null,
      downloads: num(body.match(/(\d+) downloads/)?.[1]),
      votes: num(body.match(/\(\d+\) \d+ downloads/)?.[1]),
      download_urls: h.includes(`${url}/download`) ? [`${url}/download`] : [],
      description: text(h.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "").slice(0, 1200),
      tags: [...h.matchAll(/href="https:\/\/mods\.vc\/tags\/([a-z0-9-]+)"/g)].map((m) => m[1]),
    };
  },

  "gta6-mods.io"(h) {
    const body = text(h);
    return {
      version: body.match(/Version ([\d.]+)/)?.[1] ?? null,
      hosted_on: body.match(/Hosted on ([a-z0-9.-]+)/i)?.[1] ?? null,
      virus_scan: body.match(/Virus scan (\w+(?: \([^)]*\))?)/i)?.[1] ?? null,
      install_type: body.match(/Install type ([A-Za-z /-]+?)(?: Updated| Published| Report)/)?.[1]?.trim() ?? null,
      downloads: num(body.match(/Downloads (\d+)/)?.[1]),
      views: num(body.match(/Views (\d+)/)?.[1]),
      published: body.match(/Published ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1] ?? null,
      // Download goes through a redirect endpoint that resolves to the GitHub page.
      download_urls: [...h.matchAll(/<a[^>]+href="(\/api\/v1\/mods\/[^"]+\/out[^"]*)"/g)].map(
        (m) => "https://gta6-mods.io" + m[1],
      ),
      redirect_targets: [...h.matchAll(/Download from <!-- -->([a-z0-9.-]+)/g)].map((m) => m[1]),
      description: text(h.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "").slice(0, 1200),
    };
  },

  "gta-6-mods.com"(h) {
    const body = text(h);
    return {
      version: body.match(/Version ([\d.]+)/)?.[1] ?? null,
      author: body.match(/By ([A-Za-z0-9_.-]{2,40})/)?.[1] ?? null,
      hosted_externally: /Hosted externally/.test(body),
      downloads: num(body.match(/^(?:.*?) (\d+) downloads/)?.[1] ?? body.match(/(\d+) downloads/)?.[1]),
      published: body.match(/Published ([A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1] ?? null,
      // The "Go to Download Page" control is a <button> with no href and no
      // server-rendered URL; treated as no target when none is found.
      download_urls: [...h.matchAll(/href="(https?:\/\/(?!gta-6-mods\.com)[^"]+\.(?:zip|7z|rar|exe|msi))"/gi)].map((m) => m[1]),
      description: text(h.match(/Description<\/h\d>([\s\S]*?)<(?:h\d|section)/i)?.[1] ?? "").slice(0, 2000),
    };
  },

  "gta6-mods.fr"(h) {
    const body = text(h);
    return {
      version: body.match(/Version\s*([\d.]+)/)?.[1] ?? null,
      author: body.match(/By\s*([A-Za-z0-9_-]{2,30})/)?.[1] ?? null,
      downloads: num(body.match(/(\d+)\s*Downloads/)?.[1]),
      likes: num(body.match(/(\d+)\s*Likes/)?.[1]),
      download_urls: [...h.matchAll(/href="(https?:\/\/gta6-mods\.fr\/[^"]*(?:download|telecharger)[^"]*)"/gi)].map((m) => m[1]),
      description: text(h.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "").slice(0, 1200),
    };
  },

  "modland.net"(h) {
    const body = text(h);
    return {
      version: body.match(/ ([\d.]+) /)?.[1] ?? null,
      downloads: num(body.match(/(\d+) downloads?/i)?.[1]),
      size: body.match(/([\d.]+ ?[KMG]B)/)?.[1] ?? null,
      author: body.match(/by ([A-Za-z0-9_.-]{2,40})/)?.[1] ?? null,
      download_urls: [...h.matchAll(/href="([^"]*\/download\/[^"]*)"/g)].map((m) => m[1]),
      description: text(h.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "").slice(0, 1200),
    };
  },

  "inxanitylabs.com"(h) {
    const body = text(h);
    const block = /^(features|topics|marketplace|sponsors|orgs|apps|about|pricing|login|join)$/;
    const repos = [...h.matchAll(/https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/g)]
      .map((m) => `${m[1]}/${m[2]}`.replace(/\.git$/, ""))
      .filter((r) => !block.test(r.split("/")[0]));
    return {
      kind: body.match(/jailbreak patch|jailbreak payload|mod menu|archive toolkit|asset extractor|input mod|texture codec|format notes|curated list/i)?.[0] ?? null,
      github_repo: repos.length ? `https://github.com/${repos[0]}` : null,
      github_repos_all: [...new Set(repos)],
      stars: num(h.match(/(\d+)\s*stars/i)?.[1]),
      description: text(h.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "").slice(0, 1200),
      download_urls: [],
    };
  },

  github(h) {
    return {
      github_repo: h.match(/<link rel="canonical" href="https:\/\/github\.com\/([^"]+)"/)?.[1]
        ? `https://github.com/${h.match(/<link rel="canonical" href="https:\/\/github\.com\/([^"]+)"/)[1]}`
        : null,
      description: text(h.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "").slice(0, 1200),
      download_urls: [],
    };
  },
};

await mkdir(RAW, { recursive: true });
const out = path.join(RAW, "details.jsonl");
if (!only) await writeFile(out, "");
let done = 0;

for (const row of rows.slice(0, limit)) {
  const parser = PARSERS[row.source];
  if (!parser) continue;
  let res;
  try {
    res = await fetch(row.source_url, {
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
    });
  } catch (err) {
    await appendFile(out, JSON.stringify({ ...row, fetch_error: String(err) }) + "\n");
    continue;
  }
  const html = await res.text();
  const dir = path.join(RAW, row.source, "detail");
  await mkdir(dir, { recursive: true });
  const name = createHash("sha1").update(row.source_url).digest("hex").slice(0, 16);
  await writeFile(path.join(dir, `${name}.html`), html);

  const fields = parser(html, row.source_url);
  await appendFile(
    out,
    JSON.stringify({
      ...row,
      ...fields,
      http_status: res.status,
      final_url: res.url,
      html_len: html.length,
      fetched_at: new Date().toISOString(),
    }) + "\n",
  );
  done++;
  if (done % 25 === 0) process.stdout.write(`${done} `);
  await sleep(350);
}
console.log(`\ndetails: ${done}`);
