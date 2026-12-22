/**
 * Sitemap helpers shared by scripts/generate-image-sitemap.js and scripts/indexnow-submit.mjs.
 * Built-in modules only: the Cloudflare deploy job runs indexnow-submit.mjs without npm install.
 */

const fs = require('fs')

const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'")

/** Reads the <loc>/<lastmod> pairs of a sitemap file. lastmod is null when an entry has none. */
function readPages(file) {
  const xml = fs.readFileSync(file, 'utf8')
  const pages = []
  for (const block of xml.match(/<url>[\s\S]*?<\/url>/g) || []) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(block)
    if (!loc) continue
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(block)
    pages.push({ url: decodeEntities(loc[1]), lastmod: lastmod ? lastmod[1] : null })
  }
  return pages
}

module.exports = { decodeEntities, readPages }
