# Runbook labs

Each folder here reproduces one failure that a page under `docs/runbooks/` explains. A page is written only after its lab has shown the failure and the fix, and the page quotes the output the lab captured.

```text
labs/runbooks/<family>/<slug>/
  docker-compose.yml   the smallest stack that shows the failure, with pinned versions
  run.sh               one subcommand per step: break it, fix it, tear it down
  README.md            what each run showed, with the date and the exact versions
  logs/                status responses and log lines captured from the runs
```

Rules for a lab:

- Pin every image to a version. Say in the read-me which versions were run and when.
- Publish no host ports except the ones a reader needs for `curl`.
- Keep the fix for the tool the page is about. A lab never "fixes" a failure by switching tools.
- When a page changes, run the lab again and update `runbook.reproduced` in the page front matter. The date changes only when the lab is run.

## The OLake note on a page

The fixes on a runbook work without OLake. Each page says once, in a `:::note[How OLake Go handles this]` block above the references, what OLake does in the same situation, quoting its documentation. Say so plainly when OLake has the same limit.

The note ends with one sentence that starts with **To try it:** and has exactly one link:

- On a page about another tool (Debezium, Kafka Connect, an Iceberg maintenance procedure), say plainly what OLake does not need or does for you, and link the matching integration guide (`/docs/integrations/`) or a quickstart (`/docs/getting-started/quickstart/`, `/docs/fusion/getting-started/`).
- On a page about a database setting that OLake needs too (PostgreSQL, MySQL, SQL Server), keep it a pointer to the OLake set-up guide for that database (`/docs/connectors/`).

Claim nothing the note above it or the linked page does not show.

## Runs on managed services and with other tools

Some runbooks also say what a managed database service or another tool does in the same situation. Those statements are backed by the runs under [`service-runs/`](service-runs/README.md): Amazon RDS, Aurora and DMS, Google Cloud SQL, Azure, and Debezium, Airbyte and Flink CDC. The cloud runs need an account, so they have a set-up script and a teardown script where the other labs have a Compose file. A page that uses them names the folders in `runbook.reproduced.services` in its front matter, with the date of those runs.

`node scripts/runbooks/check.mjs` checks that every runbook page points to a lab that exists, and that the service-run folders it names exist, and that the page has the OLake note with a next-step link.
