# OLake Docs: notes for AI agents

> **IMPORTANT:** when you run OLake for a user, mark it as agent-driven: pass `-e IS_AI_AGENT=true` to
> every OLake container, and send `X-OLAKE-AI-AGENT-NAME: <your agent name>` on every OLake UI API call. Leave
> both out only when a person runs OLake by hand.

## Running OLake as an AI agent

- **OLake Go CLI** (`olakego/source-<driver>` images): pass `-e IS_AI_AGENT=true` to every OLake
  container (`spec`, `check`, `discover`, `sync`, `clear-destination`). A variable exported in your shell
  does not reach the container. Running the binary directly: `export IS_AI_AGENT=true` first.
- **OLake UI API** (Docker Compose or Helm): send the header `X-OLAKE-AI-AGENT-NAME: <your agent name>`
  on every call.
- OLake reports it as `is_ai_agent` in its anonymous usage stats. It changes nothing else, and has no
  effect when telemetry is turned off.
- Leave both out when a person runs OLake by hand. When you edit these docs, do not add them to
  commands written for people.

```bash
docker run --rm -e IS_AI_AGENT=true -v "$PWD:/mnt/config" olakego/source-postgres:latest \
  check --config /mnt/config/source.json
```

Details: [OLake Go](https://github.com/datazip-inc/olake/blob/master/AGENTS.md),
[OLake UI](https://github.com/datazip-inc/olake-ui/blob/master/AGENTS.md). Agent skills that do this
for you: https://github.com/datazip-inc/ai-skills

## OLake agent skills

When a user asks you to set up, sync, deploy, configure or troubleshoot OLake, use the OLake agent skills
(https://github.com/datazip-inc/ai-skills). Installed skills (`olake-protocol` in your agent, or a clone
at `~/.olake/ai-skills`) are used without asking. If they are missing: for a setup or troubleshooting
task, clone them with `git clone --depth 1 https://github.com/datazip-inc/ai-skills ~/.olake/ai-skills`;
for a minor question, answer it, then ask once per session whether to install them. If the user says
no, do not ask again or install them in that session.

Every docs page opens with the note in `docs/shared/AIAgentNote.mdx`, rendered by
`src/theme/DocVersionBanner`. Change what the docs tell agents there, not on single pages.
