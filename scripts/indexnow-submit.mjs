#!/usr/bin/env node
// Tells IndexNow (Bing, Yandex, Naver, Seznam and others; not Google) which olake.io pages are new,
// changed or removed since IndexNow last accepted a list from us. The "Deploy to Cloudflare" job in
// .github/workflows/deploy.yml runs it after the deploy, so engines only fetch pages that are live.
//
//   INDEXNOW_KEY="$(cat static/indexnow-key.txt)" \
//     node scripts/indexnow-submit.mjs <new sitemap.xml> --receipt <receipt.xml> [--all] [--dry-run]
//
// The receipt is the sitemap IndexNow last accepted. A page counts as changed when it is new, gone,
// or has a new <lastmod> time compared with the receipt. Without a receipt, or with --all, every
// page is sent. When IndexNow accepts everything, the new sitemap becomes the receipt; when it does
// not, the receipt is left as it was, so the next run sends those pages again. Each request is tried
// up to 3 times on a network error, HTTP 429 or 5xx. --dry-run prints the list, sends nothing, leaves
// the receipt alone and needs no key. A failed request, a missing key or a sitemap with no pages
// makes it exit 1; the workflow step has continue-on-error, so the deploy itself still succeeds.

import { copyFileSync, existsSync } from 'node:fs';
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

const USAGE = 'usage: node scripts/indexnow-submit.mjs <new sitemap.xml> --receipt <receipt.xml> [--all] [--dry-run]';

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

// Page URL -> lastmod ('' when the sitemap has none), for pages on HOST only.
function readSitemap(file) {
  const pages = new Map();
  for (const { url, lastmod } of readPages(file)) {
    if (url.startsWith(`https://${HOST}/`)) pages.set(url, lastmod ?? '');
  }
  return pages;
}

// The new sitemap becomes the receipt: everything in it has now reached IndexNow.
function saveReceipt() {
  if (!receipt) return;
  copyFileSync(newSitemap, receipt);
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

const current = readSitemap(newSitemap);
if (current.size === 0) {
  console.error(`[indexnow] no ${HOST} URLs in ${newSitemap}: the sitemap is empty or broken`);
  process.exit(1);
}

let previous = null;
if (receipt && existsSync(receipt)) {
  try {
    previous = readSitemap(receipt);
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
