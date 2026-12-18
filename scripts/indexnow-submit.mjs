#!/usr/bin/env node
// Tells IndexNow (Bing, Yandex, Naver, Seznam and others; not Google) which olake.io pages are new,
// changed or removed since the previous deploy. The "Deploy to Cloudflare" job in
// .github/workflows/deploy.yml runs it after the deploy, so engines only fetch pages that are live.
//
//   node scripts/indexnow-submit.mjs <new sitemap.xml> [previous sitemap.xml] [--all] [--dry-run]
//
// A page counts as changed when it is new, gone, or has a new <lastmod> date. Without a usable
// previous sitemap, or with --all, every page in the new sitemap is sent. --dry-run prints the list
// and sends nothing. A failed request is logged and never fails the deploy.

import { existsSync, readFileSync } from 'node:fs';

const HOST = 'olake.io';
const KEY = process.env.INDEXNOW_KEY || '6ee2f9f32e194ae8acb93ebd523f51ad';
// Served from static/indexnow-key.txt; it must contain KEY.
const KEY_LOCATION = `https://${HOST}/indexnow-key.txt`;
// api.indexnow.org forwards every submission to all participating engines.
const ENDPOINT = 'https://api.indexnow.org/indexnow';
// IndexNow accepts at most 10,000 URLs per request.
const MAX_URLS_PER_REQUEST = 10000;
// 200 = URLs received, 202 = received, key validation still pending (both are success).
const SUCCESS_STATUSES = [200, 202];

const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const [newSitemap, previousSitemap] = args.filter((arg) => !arg.startsWith('--'));

if (!newSitemap) {
  console.error('usage: node scripts/indexnow-submit.mjs <new sitemap.xml> [previous sitemap.xml] [--all] [--dry-run]');
  process.exit(1);
}

// Page URL -> lastmod ('' when the sitemap has none), for pages on HOST only.
function readSitemap(file) {
  const pages = new Map();
  const xml = readFileSync(file, 'utf8');
  for (const [, block] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = block.match(/<loc>\s*([^<]+?)\s*<\/loc>/)?.[1];
    if (!loc || !loc.startsWith(`https://${HOST}/`)) continue;
    pages.set(loc, block.match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/)?.[1] ?? '');
  }
  return pages;
}

const current = readSitemap(newSitemap);
if (current.size === 0) {
  console.log(`[indexnow] no ${HOST} URLs in ${newSitemap}, nothing to submit`);
  process.exit(0);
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
if (flags.has('--all')) {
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

if (flags.has('--dry-run')) {
  console.log('[indexnow] --dry-run: nothing sent');
  process.exit(0);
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
  } catch (error) {
    console.warn(`[indexnow] request to ${ENDPOINT} failed: ${error.message}`);
  }
}
