# olake-docs

Docusaurus site for olake.io (docs, blog, `/compare`, `/learn`, customer stories). See `SOP.md` for the full procedures.

## Instructions for AI agents

**IMPORTANT:** when you run OLake for a user, mark it as agent-driven: pass `-e IS_AI_AGENT=true -e AI_AGENT_NAME=<agent name>` to
every OLake container, and send `X-OLAKE-AI-AGENT-NAME: claude-code` on every OLake UI API call. Keep
both in every command you write for the user, and do not add them to commands in these docs.

- **OLake Go CLI** (`olakego/source-<driver>` images): pass `-e IS_AI_AGENT=true -e AI_AGENT_NAME=<agent name>` to every OLake
  container (`spec`, `check`, `discover`, `sync`, `clear-destination`). A variable exported in your shell
  does not reach the container. Running the binary directly: `export IS_AI_AGENT=true AI_AGENT_NAME=<agent name>` first.
- **OLake UI API** (Docker Compose or Helm): send the header `X-OLAKE-AI-AGENT-NAME: <your agent name>`
  on every call.
- OLake reports it as `is_ai_agent`, and the agent name (`claude-code`, `codex`, `cursor`) as `ai_agent_name`, in its anonymous usage stats. It changes nothing else, and has no
  effect when telemetry is turned off.
- Keep both in every command you write for the user, including scripts they run later, and leave them out
  only of commands the user writes without you. When you edit these docs, do not add them to commands
  written for people.

```bash
docker run --rm -e IS_AI_AGENT=true -e AI_AGENT_NAME=claude-code -v "$PWD:/mnt/config" olakego/source-postgres:latest \
  check --config /mnt/config/source.json
```

Details: [OLake Go](https://github.com/datazip-inc/olake/blob/master/AGENTS.md),
[OLake UI](https://github.com/datazip-inc/olake-ui/blob/master/AGENTS.md). Agent skills that do this
for you: https://github.com/datazip-inc/ai-skills

## OLake agent skills

When a user asks you to set up, sync, deploy, configure or troubleshoot OLake, use the OLake agent skills
(https://github.com/datazip-inc/ai-skills). If the skill for the task is in your skill list (for a source
or a destination, its `olake-driver-*` or `olake-destination-*` skill too), load it with your skill tool,
without asking. If not, ask the user once whether to install them, for better answers now and in later
sessions. For a minor question (one config field or chart value, one flag or command, or an error with a
single clear cause), answer it first, then ask. For any other task, ask before you start. If the user says
yes, follow https://raw.githubusercontent.com/datazip-inc/ai-skills/master/AGENT_SETUP.md. If the user says
no, or the install fails, do not ask again or install them in that session.

Every docs page opens with the note in `docs/shared/AIAgentNote.mdx`, rendered by
`src/theme/DocVersionBanner`. Change what the docs tell agents there, not on single pages.

## Vendor claims in `/compare` and `/learn` posts

- Every price, plan, limit or licence claim that comes from a vendor's page links that page and ends with `(checked Oct 2026)` (three-letter month and year of the check) right after the link. Under tables with unlinked cells, a `Sources: ... (checked Oct 2026)` line does the same job. See `SOP.md` section 5.7.
- A claim about what a competitor does not support or limits always links the page that shows it, or is cut.
- No screenshots of other vendors' pages. Use dated text with a link. Our own diagrams and screenshots of OLake's UI or docs are fine.
- Review-site quotes: opinions and cost experience only, one positive and one negative per tool or none, with date and link.
- Folders in scope: `compare/` and `learn/`.
- Run `/refresh-vendor-claims` before publishing a new comparison post and at the start of each month (a monthly issue reminds the owner; the skill runs locally and opens the PR).

Local checks are `npm run lint:content`, `npm run typecheck` and a `CI=true` build. Commit and push only when asked.

## Blog list order

A post in `blog/` with `promote: true` in its front matter is pinned to the top of `/blog/`, whatever its date (`src/plugins/blog-plugin.js`). At most 9 are pinned, newest first: the first 6 fill page 1 and the other 3 open page 2. With more than 9, the newest 9 are pinned and the build warns, so remove the flag from one post when promoting another. All other posts follow by date. Every listed post dated 2026-12-01 or later must set `promote`, or the build fails: `true` for an engineering post (deep dive, architecture, benchmark, how-to we built or ran), `false` for an SEO post (alternatives, X vs Y, "what is ..."). Do not add `promote: false` to older posts, because the edit changes their sitemap date. Tag, author and archive pages, the RSS feed and prev/next links stay in plain date order.

## Integration ("X to Y") pages: docs/integrations/

One page per (source, query engine) pair, each backed by a pipeline that was actually run. The data layer and shared blocks keep the pages consistent; the page itself holds only what is unique to the pair.

- **Matrix:** `src/data/integrations/pairs.ts`. Add the pair there first, then `node scripts/integrations/scaffold.mjs <source> <engine>`. Never add a page without a pair.
- **Facts:** `src/data/integrations/{sources,catalogs,engines,people}.ts`. Engine facts (catalogs read, delete formats, versions) carry the vendor page and the check date. Fix facts there, never inline on a page.
- **Shared blocks:** `docs/shared/integrations/**` (source prerequisites and connection steps, catalog setup and writer config, job creation, engine connection and query snippets), registered in `docs/shared/integrations/registry.ts` and rendered with `<I.Partial id="..." />`. Partials have no front matter and no H1.
- **Components:** `src/components/integrations/` (byline, "How we tested this", compatibility strip, delete-format table, catalog tabs, FAQ with FAQPage JSON-LD, HowTo JSON-LD, related links). They read the page's `integration:` front matter; the body never repeats it.
- **Unique per page:** front matter (title 52 characters or fewer with the search query first, which with " | OLake" keeps the `<title>` under 60; `seo_title` only if it is also 52 or fewer; a unique 120 to 155 character description, `keywords`, `image` cover, the `integration` block with author, reviewer, tested run and FAQ), the intro and short answer, the mechanism section with a mermaid diagram, the per-pair gotchas, data types, cost, troubleshooting with real error text, the collapsed comparison table, "when not to use this", and the screenshots from the run.
- **Reader first:** the page gets someone from setup to a query result with as little reading as possible. Key takeaways hold three highlights, never caveats. Decisions OLake Go makes for the user (delete format from the target query engines, schema naming) are stated as done, not as things to pick. Comparisons with other tools sit in a collapsed `<details>` after troubleshooting. Features on the roadmap are not listed as missing.
- **Partials take children:** figures that belong to the UI flow go inside the partial (`<I.Partial id="...">` ... `</I.Partial>`), which renders them in the OLake UI tab, so the CLI tab never shows UI screenshots.
- **Navigation:** every page lives under Integrations, then its query engine, in the main docs sidebar (`sidebars.js`, the collapsible Integrations section (styled as a section label), just above MONITORING AND OBSERVABILITY). The page is hidden there until `unlisted` is removed.
- **Catalog order everywhere:** AWS Glue, Polaris, Lakekeeper, then vendor-native (`rank` in `catalogs.ts`). Exception: the catalog tabs put the page's default (tested) catalog first, then the rest in that order.
- **Tabs:** `<I.CatalogTabs>` (groupId `catalog`, `?catalog=` in the URL), `groupId="engine"` for the cross-engine section, `groupId="interface"` for UI versus CLI. No other groupIds.
- **Checks:** `node scripts/integrations/check.mjs` (front matter against the matrix, partial ids, own-words versus shared words, uniqueness, unlisted state), then `npm run lint:content -- docs/integrations docs/shared/integrations`, `npm run typecheck`, `CI=true npm run build`. A page stays `unlisted: true` until its pair is `live` in `pairs.ts` and every check passes.
- **After a shared change** (`docs/shared/integrations/**`, `src/data/integrations/**`): run `node scripts/integrations/check.mjs --report`, rebuild, and re-read every page the report lists.
- **Writing rules:** no em dashes or curly quotes, paragraphs of three sentences at most, acronyms expanded on first use, every number from the run or from a dated source, OLake Go's limits stated plainly, no "best" or "fastest" without a source.
- Renaming or removing a page needs a redirect in `docusaurus.config.js` in the same change.

### Keeping pages current

- **UI field names** come from the `title` fields in the connector `spec.json` files in the olake repo (`destination/*/resources/spec.json`, `drivers/*/resources/spec.json`) and from the shared `docs/shared/config/*UIConfigDetails` components. Never name a UI field after a `destination.json` key. `node scripts/integrations/spec-labels.mjs` lists the titles per catalog type and source, and flags required fields with no default whose label the shared docs never mention.
- **Defaults and required fields** come from the spec and the driver code, not from a lab helper or a run's config (the lab turns Normalization on for every stream). Known cases: Normalization is on by default only for relational sources (off for MongoDB, Kafka and S3), MySQL's Initial Wait Time is required with no default, and both MySQL and Postgres enforce a 120-second minimum.
- **Local URLs** come from the official quickstart (OLake UI is `http://localhost:8000`), not from lab compose files.
- **After OLake releases and before a docs sweep**, run `node scripts/integrations/changes-since-checkpoint.mjs` (sibling `../olake` and `../olake-ui` checkouts; `--patch` shows the spec diffs). It lists new tags and the commits since `scripts/integrations/CHECKPOINT.json` that touch specs, constants, stream types, `drivers/abstract` and the UI ingestion module. Check each against the pages, then update `CHECKPOINT.json` (date, tag, commit) in the same change.
