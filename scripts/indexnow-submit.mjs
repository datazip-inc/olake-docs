#!/usr/bin/env node
// Tells IndexNow (Bing, Yandex, Naver, Seznam and others; not Google) which olake.io pages are new,
// changed or removed since IndexNow last accepted a list from us. The "Deploy to Cloudflare" job in
// .github/workflows/deploy.yml runs it after the deploy, so engines only fetch pages that are live.
//
//   INDEXNOW_KEY="$(cat static/indexnow-key.txt)" \
//     node scripts/indexnow-submit.mjs <new sitemap.xml> --receipt <receipt.json> [--all] [--dry-run]
//
// The receipt holds the version of every page IndexNow last accepted. A page's version is its
// <lastmod> time. Pages the sitemap gives no <lastmod> (the home page, product and list pages,
// webinars and events) get a fingerprint of their built HTML instead, so an edit to them still
// counts. A page counts as changed when it is new, gone, or has a new version. Without a receipt, or
// with --all, every page is sent. When IndexNow accepts everything, the new versions become the
// receipt; when it does not, the receipt is left as it was, so the next run sends those pages again.
// Each request is tried up to 3 times on a network error, HTTP 429 or 5xx. --dry-run prints the
// list, sends nothing, leaves the receipt alone and needs no key. A failed request, a missing key or
// a sitemap with no pages makes it exit 1; the workflow step has continue-on-error, so the deploy
// itself still succeeds.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { readPages } from './lib/sitemap.js';

const HOST = 'olake.io';
// The only copy of the key is static/indexnow-key.txt, served at KEY_LOCATION (public by design).
// The deploy job passes it in as INDEXNOW_KEY.
const KEY = process.env.INDEXNOW_KEY;
const KEY_LOCATION = `https://${HOST}/indexnow-key.txt`;
// api.indexnow.org forwards every submission to all participating engines.
const ENDPOINT = 'https://api.indexnow.org/indexnow';
// IndexNow accepts at most 10,000 URLs per request.
const MAX_URLS_PER_REQUEST = 10000;
// 200 = URLs received, 202 = received, key validation still pending (both are success).
const SUCCESS_STATUSES = [200, 202];
// Up to 3 tries, waiting 5 s and then 10 s. INDEXNOW_RETRY_DELAY_MS replaces the 5 s (for tests).
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = Number(process.env.INDEXNOW_RETRY_DELAY_MS ?? 5000);
// Worth another try: rate limited, or a server error. 400, 403 and 422 mean the request is wrong.
const isRetryable = (status) => status === 429 || status >= 500;

const USAGE = 'usage: node scripts/indexnow-submit.mjs <new sitemap.xml> --receipt <receipt.json> [--all] [--dry-run]';

// parseArgs rejects unknown flags, so a typo such as --dryrun stops here instead of sending.
let flags;
let positionals;
try {
  ({ values: flags, positionals } = parseArgs({
    allowPositionals: true,
    options: { all: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, receipt: { type: 'string' } },
  }));
} catch (error) {
  console.error(`[indexnow] ${error.message}\n${USAGE}`);
  process.exit(1);
}
const [newSitemap] = positionals;
const receipt = flags.receipt;

if (!newSitemap || positionals.length > 1) {
  console.error(USAGE);
  process.exit(1);
}

// The built pages sit next to the sitemap: build/sitemap.xml, build/olake-go/index.html.
const buildDir = dirname(newSitemap);

// The built HTML file of a page, or null when the build has none.
function builtFile(url) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch {
    return null;
  }
  const candidates = pathname.endsWith('/')
    ? [join(buildDir, pathname, 'index.html')]
    : [join(buildDir, `${pathname}.html`), join(buildDir, pathname, 'index.html')];
  return candidates.find((file) => existsSync(file)) ?? null;
}

// A short hash of what a reader gets from the page's <main>: its text, and where its links, images
// and embeds point. The navbar, footer and scripts are left out, so new asset hashes after a rebuild,
// or a navbar change, do not count as an edit to every page.
function fingerprint(html) {
  const start = html.search(/<main\b/i);
  const end = html.lastIndexOf('</main>');
  const main = (start !== -1 && end > start ? html.slice(start, end) : html).replace(
    /<(script|style|noscript)\b[\s\S]*?<\/\1>/gi,
    ' '
  );
  const targets = [...main.matchAll(/<(?:a|img|iframe|source|video)\b[^>]*?\s(?:href|src)=("[^"]*"|'[^']*'|[^\s>]+)/gi)];
  const text = main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return createHash('sha256')
    .update([text, ...targets.map((match) => match[1])].join('\n'))
    .digest('hex')
    .slice(0, 16);
}

// Page URL -> version, for pages on HOST only: the <lastmod>, or for a page without one 'html:' and
// the fingerprint of its built HTML ('' when the build has no file for it, so its edits go unseen).
function readVersions(sitemap) {
  const versions = new Map();
  let undated = 0;
  const unseen = [];
  for (const { url, lastmod } of readPages(sitemap)) {
    if (!url.startsWith(`https://${HOST}/`)) continue;
    if (lastmod) {
      versions.set(url, lastmod);
      continue;
    }
    undated++;
    const file = builtFile(url);
    if (!file) unseen.push(url);
    versions.set(url, file ? `html:${fingerprint(readFileSync(file, 'utf8'))}` : '');
  }
  if (undated > 0) console.log(`[indexnow] ${undated} pages have no <lastmod>: compared by a fingerprint of their built HTML`);
  if (unseen.length > 0) {
    const sample = unseen.slice(0, 5).join(' ') + (unseen.length > 5 ? ' ...' : '');
    console.warn(`[indexnow] no built HTML in ${buildDir} for ${unseen.length} of them, so their edits are not seen: ${sample}`);
  }
  return versions;
}

// The receipt: page URL -> version, as IndexNow last accepted them. Entries that are not HOST URLs
// with a text version are dropped, so a damaged receipt cannot send stray URLs.
function readReceipt(file) {
  const entries = Object.entries(JSON.parse(readFileSync(file, 'utf8')) ?? {});
  return new Map(entries.filter(([url, version]) => url.startsWith(`https://${HOST}/`) && typeof version === 'string'));
}

// Everything in the new sitemap has now reached IndexNow: its versions become the receipt.
function saveReceipt() {
  if (!receipt) return;
  writeFileSync(receipt, `${JSON.stringify(Object.fromEntries(current), null, 1)}\n`);
  console.log(`[indexnow] receipt updated: ${receipt}`);
}

// Sends one batch, trying again on errors that can clear up. Returns true once IndexNow accepts it.
async function submit(batch) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: batch }),
        signal: AbortSignal.timeout(30000),
      });
      const body = (await response.text()).trim().slice(0, 200);
      if (SUCCESS_STATUSES.includes(response.status)) {
        console.log(`[indexnow] submitted ${batch.length} URLs to ${ENDPOINT}: HTTP ${response.status}${body ? ` ${body}` : ''}`);
        return true;
      }
      console.warn(`[indexnow] FAILED ${batch.length} URLs, try ${attempt} of ${MAX_ATTEMPTS}: HTTP ${response.status}${body ? ` ${body}` : ''}`);
      if (!isRetryable(response.status)) return false;
    } catch (error) {
      console.warn(`[indexnow] request failed, try ${attempt} of ${MAX_ATTEMPTS}: ${error.message}`);
    }
    if (attempt < MAX_ATTEMPTS) await sleep(RETRY_DELAY_MS * attempt);
  }
  return false;
}

const current = readVersions(newSitemap);
if (current.size === 0) {
  console.error(`[indexnow] no ${HOST} URLs in ${newSitemap}: the sitemap is empty or broken`);
  process.exit(1);
}

let previous = null;
if (receipt && existsSync(receipt)) {
  try {
    previous = readReceipt(receipt);
  } catch (error) {
    console.warn(`[indexnow] could not read the receipt ${receipt}: ${error.message}`);
  }
  if (previous && previous.size === 0) previous = null;
}

let urls;
if (flags.all) {
  urls = [...current.keys()];
  console.log(`[indexnow] --all: sending all ${urls.length} URLs`);
} else if (!previous) {
  urls = [...current.keys()];
  console.log(`[indexnow] no receipt to compare with, sending all ${urls.length} URLs`);
} else {
  const added = [...current.keys()].filter((url) => !previous.has(url));
  const changed = [...current.keys()].filter((url) => previous.has(url) && previous.get(url) !== current.get(url));
  const removed = [...previous.keys()].filter((url) => !current.has(url));
  urls = [...added, ...changed, ...removed];
  console.log(
    `[indexnow] ${added.length} new, ${changed.length} changed, ${removed.length} removed since the receipt (sitemap has ${current.size} URLs)`
  );
}

if (urls.length === 0) {
  console.log('[indexnow] nothing changed, nothing to submit');
  if (!flags['dry-run']) saveReceipt();
  process.exit(0);
}
for (const url of urls.slice(0, 20)) console.log(`[indexnow]   ${url}`);
if (urls.length > 20) console.log(`[indexnow]   ... and ${urls.length - 20} more`);

if (flags['dry-run']) {
  console.log('[indexnow] --dry-run: nothing sent, receipt not changed');
  process.exit(0);
}

if (!KEY) {
  console.error('[indexnow] INDEXNOW_KEY is not set: run with INDEXNOW_KEY="$(cat static/indexnow-key.txt)"');
  process.exit(1);
}

let accepted = true;
for (let i = 0; i < urls.length; i += MAX_URLS_PER_REQUEST) {
  if (!(await submit(urls.slice(i, i + MAX_URLS_PER_REQUEST)))) accepted = false;
}
if (accepted) {
  saveReceipt();
} else {
  console.error('[indexnow] receipt not updated, so the next run sends these pages again');
  process.exitCode = 1;
}
