#!/usr/bin/env node
// Tells IndexNow (Bing, Yandex, Naver, Seznam and others; not Google) which olake.io pages are new,
// changed or removed since the previous deploy. The "Deploy to Cloudflare" job in
// .github/workflows/deploy.yml runs it after the deploy, so engines only fetch pages that are live.
//
//   INDEXNOW_KEY="$(cat static/indexnow-key.txt)" \
//     node scripts/indexnow-submit.mjs <new sitemap.xml> [previous sitemap.xml] [--all] [--dry-run]
//
// A page counts as changed when it is new, gone, or has a new <lastmod> time. Without a usable
// previous sitemap, or with --all, every page in the new sitemap is sent. --dry-run prints the list
// and sends nothing; it needs no key. A failed request, a missing key or a sitemap with no pages
// makes it exit 1; the workflow step has continue-on-error, so the deploy itself still succeeds.

import { existsSync } from 'node:fs';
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

const USAGE = 'usage: node scripts/indexnow-submit.mjs <new sitemap.xml> [previous sitemap.xml] [--all] [--dry-run]';

// parseArgs rejects unknown flags, so a typo such as --dryrun stops here instead of sending.
let flags;
let positionals;
try {
  ({ values: flags, positionals } = parseArgs({
    allowPositionals: true,
    options: { all: { type: 'boolean' }, 'dry-run': { type: 'boolean' } },
  }));
} catch (error) {
  console.error(`[indexnow] ${error.message}\n${USAGE}`);
  process.exit(1);
}
const [newSitemap, previousSitemap] = positionals;

if (!newSitemap) {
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

const current = readSitemap(newSitemap);
if (current.size === 0) {
  console.error(`[indexnow] no ${HOST} URLs in ${newSitemap}: the sitemap is empty or broken`);
  process.exit(1);
}

let previous = null;
if (previousSitemap && existsSync(previousSitemap)) {
  try {
    previous = readSitemap(previousSitemap);
  } catch (error) {
    console.warn(`[indexnow] could not read ${previousSitemap}: ${error.message}`);
  }
  if (previous && previous.size === 0) previous = null;
}

let urls;
if (flags.all) {
  urls = [...current.keys()];
  console.log(`[indexnow] --all: sending all ${urls.length} URLs`);
} else if (!previous) {
  urls = [...current.keys()];
  console.log(`[indexnow] no previous sitemap to compare with, sending all ${urls.length} URLs`);
} else {
  const added = [...current.keys()].filter((url) => !previous.has(url));
  const changed = [...current.keys()].filter((url) => previous.has(url) && previous.get(url) !== current.get(url));
  const removed = [...previous.keys()].filter((url) => !current.has(url));
  urls = [...added, ...changed, ...removed];
  console.log(
    `[indexnow] ${added.length} new, ${changed.length} changed, ${removed.length} removed (sitemap has ${current.size} URLs)`
  );
}

if (urls.length === 0) {
  console.log('[indexnow] nothing changed, nothing to submit');
  process.exit(0);
}
for (const url of urls.slice(0, 20)) console.log(`[indexnow]   ${url}`);
if (urls.length > 20) console.log(`[indexnow]   ... and ${urls.length - 20} more`);

if (flags['dry-run']) {
  console.log('[indexnow] --dry-run: nothing sent');
  process.exit(0);
}

if (!KEY) {
  console.error('[indexnow] INDEXNOW_KEY is not set: run with INDEXNOW_KEY="$(cat static/indexnow-key.txt)"');
  process.exit(1);
}

for (let i = 0; i < urls.length; i += MAX_URLS_PER_REQUEST) {
  const batch = urls.slice(i, i + MAX_URLS_PER_REQUEST);
  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList: batch }),
      signal: AbortSignal.timeout(30000),
    });
    const body = (await response.text()).trim().slice(0, 200);
    const ok = SUCCESS_STATUSES.includes(response.status);
    console.log(
      `[indexnow] ${ok ? 'submitted' : 'FAILED'} ${batch.length} URLs to ${ENDPOINT}: HTTP ${response.status}${body ? ` ${body}` : ''}`
    );
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.warn(`[indexnow] request to ${ENDPOINT} failed: ${error.message}`);
    process.exitCode = 1;
  }
}
