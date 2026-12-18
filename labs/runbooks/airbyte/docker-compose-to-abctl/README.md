# Lab: Airbyte on Docker Compose, then abctl

Backs the runbook at `docs/runbooks/airbyte/docker-compose-to-abctl.mdx`.

Part 1 runs Airbyte 0.63.13 with Docker Compose, the release that the last `run-ab-platform.sh` deploys, and then asks the same Compose files for the newest Airbyte release. Part 2 runs abctl, the command line tool that replaced Docker Compose: v0.30.4, the newest release, and v0.24.0, from December 2024. abctl creates a kind cluster (Kubernetes in one Docker container) and installs Airbyte and the NGINX ingress controller into it with Helm.

The steps build on each other: the Compose stack's database is migrated by abctl v0.24.0, that installation is upgraded by abctl v0.30.4, and the last steps start again from nothing.

## What you need

Docker with Compose v2 or later, `curl`, `perl`, `python3`, `kubectl` and `helm`. Ports 8000, 8001, 8003 and 8006 must be free. 8000 is the port of Airbyte's web app and API in both parts, and the port abctl publishes for its ingress; the Compose stack also publishes 8001, 8003 and 8006. The lab ran with 7.75 GB of memory for Docker and no other containers running.

abctl keeps its state in `$HOME/.airbyte/abctl`. The script runs every abctl command with `HOME=./work/home`, so it does not touch an installation of your own, but the kind cluster and its container have fixed names (`airbyte-abctl`, `airbyte-abctl-control-plane`): remove your own installation first. That `HOME` also hides the Docker context in `~/.docker`, so when `DOCKER_HOST` is not set the script sets it to the current context's endpoint. Without that, on Docker Desktop for Mac without `/var/run/docker.sock`, every abctl step failed with `unable to determine docker installation status: ... unable to create docker client`.

The images take about 26 GB as Docker counts them, layers shared between images counted once per image: the Compose images of 0.63.13, the images of the charts 1.3.1, 1.6.9 and 2.6.0, and two kind node images of about 1.5 GB each. abctl also loads the chart images into the kind node, which takes the same space again until the cluster is removed. Docker Hub allows 100 anonymous pulls an hour from one address. The lab came close to that once, after many `docker manifest inspect` calls during its preparation; the `docs` step now checks Docker Hub with `HEAD` requests, which do not count.

## Run it

```bash
./run.sh fetch           # abctl v0.30.4 and v0.24.0, the last run-ab-platform.sh and the Compose files it downloads
./run.sh docs            # what Airbyte's repositories, docs, Helm repositories and Docker Hub hold today
./run.sh compose-up      # Airbyte 0.63.13 with Docker Compose; the workspace is renamed compose-lab
./run.sh compose-newer   # the same files with VERSION=2.6.0
./run.sh port-in-use     # abctl local install while the Compose stack holds port 8000
./run.sh flags           # --migrate, a missing --values file, an IP address for --host, Docker not reachable
./run.sh compose-down    # stop the stack; its volumes stay
./run.sh old-install     # abctl v0.24.0 --migrate --chart-version 1.3.1, stopped with an interrupt after 65 minutes
./run.sh old-fix         # the same with the MinIO override of Airbyte's docs
./run.sh old-fix-2       # Airbyte's steps for an existing installation, and both image overrides
./run.sh upgrade         # abctl v0.30.4 local install on top of it
./run.sh upgrade-bridge  # chart 1.6.9 after the failed upgrade
./run.sh upgrade-fix     # abctl local uninstall (the data stays), then abctl local install
./run.sh fresh           # abctl v0.30.4 on a clean state
./run.sh confirm         # the runbook's "Confirm the diagnosis" commands
./run.sh old-timeout     # the install of old-install, left to run until abctl's own timeout ends it
./run.sh down
```

`./run.sh capture STEP` runs one step and writes its output to `logs/NN-STEP.txt`. `./run.sh all` runs every step that way, in this order, and removes the cluster, the Compose stack and its volumes at the end. `old-install` and `old-timeout` take more than an hour each.

## How the lab is built

- `docker-compose.yml` includes Airbyte's own `docker-compose.yaml` and `.env` from the airbyte-platform tag v0.63.13, which `fetch` downloads into `work/compose` from the URL the last `run-ab-platform.sh` pins. The lab does not run that script, because it sends usage data with `curl` and has no switch to turn that off; it runs `docker compose up -d` on the same files. The project name is `airbyte`, which a clone of the airbyte repository gave the stack, so the volumes are `airbyte_db`, `airbyte_data` and `airbyte_workspace`.
- `TRACKING_STRATEGY=logging` turns off the usage data of the Compose stack, and `DO_NOT_TRACK=1` that of abctl. The Airbyte installations that abctl makes keep their defaults, because a values file would change what the upgrade steps test.
- Every abctl command runs with `HOME=./work/home`, so its state (the kubeconfig, the Helm cache, and the data of the Postgres and storage volumes) is in `work/home/.airbyte/abctl`.
- An install that has not finished after `SNAP` minutes (8) gets a snapshot: the pods, the warning events, the events of each pod that is not running, and the Helm releases. One that has not finished after `WATCH` minutes is stopped with an interrupt, as Ctrl-C would.
- `values-minio.yaml` is the override Airbyte's abctl page gives for Airbyte versions before 2.3. `values-old-charts.yaml` adds the same kind of override for the pod sweeper of the 1.3 charts.
- The workspace that `compose-up` renames to `compose-lab` marks the Compose database. Later steps list the workspaces through the API, with a token made from the client ID and secret that `abctl local credentials` prints.
- In the logs, abctl's spinner lines are cut down to the last one of each run, image layer progress lines are left out, the about 20 warnings per Compose command about variables Airbyte's `.env` leaves unset are left out, the password and client secret are left out, and your home directory is shown as `~`.

## What the runs showed

The runs were on 14 December 2026, from 12:27 to 16:05 UTC. They were not one `./run.sh all`: the steps were run one by one, in the order of the table, except that `port-in-use` and `flags` ran before `docs` and `compose-newer`, and that the captured `fetch` is a second run of that step after `old-timeout`. The SQL Server containers that ran on the machine were stopped for the duration.

| Component | Versions |
| --- | --- |
| abctl | v0.30.4 (5 March 2026, kind node `kindest/node:v1.32.2`) and v0.24.0 (13 December 2024, `kindest/node:v1.29.10`) |
| Airbyte on Compose | 0.63.13, Docker Compose 5.3.0 |
| Airbyte Helm charts | 1.3.1 and 1.6.9 from `airbytehq.github.io/helm-charts` (V1), 2.6.0 from `airbytehq.github.io/charts` (V2) |
| ingress-nginx chart | 4.15.1, the newest, installed by both abctl versions |
| Machine | Docker Desktop 4.80.0, Docker Engine 29.6.1, macOS 26.7 on Apple silicon, arm64 images |

| Step | Log | What it showed |
| --- | --- | --- |
| `fetch` | `01` | Both abctl archives matched their release checksums. The last `run-ab-platform.sh` says `VERSION=0.64.7` and downloads its six files from the v0.63.13 tag, whose `.env` says `VERSION=0.63.13` |
| `docs` | `02` | `run-ab-platform.sh` and `docker-compose.yaml`: 404 on airbyte `master` and airbyte-platform `main`; airbyte-platform has the Compose file at v0.63.13 and v0.63.19, and not at v0.63.20, v0.64.0, v1.0.0 or v2.6.0. The last script pins v0.63.13 and prints `This script, and docker compose support, have both been deprecated.` Docker Hub: `minio/minio:RELEASE.2023-11-20T22-40-07Z` 401 and `airbyte/minio` 200; `bitnami/kubectl:1.28.9` 404 and `bitnamilegacy/kubectl` 200. `abctl images manifest` on v0.30.4 without a cluster: `could not create rest config: stat ~/.airbyte/abctl/abctl.kubeconfig: no such file or directory` |
| `compose-up` | `03` | Airbyte 0.63.13 healthy 20 s after the containers started, 139 s after `docker compose up -d` with the pulls. Compose warned that the `version` attribute is obsolete |
| `compose-newer` | `04` | `VERSION=2.6.0`: `docker.io/airbyte/webapp:2.6.0: not found`. `init`, `webapp`, `temporal`, `connector-builder-server` and `proxy` have no 2.6.0 tag. The stack stayed on 0.63.13 |
| `port-in-use` | `05` | Both versions: `Port 8000 appears to be available`, then `unable to create kind cluster: ... exit status 125` and `Bind for 0.0.0.0:8000 failed: port is already allocated`. No cluster was left behind |
| `flags` | `06` | v0.30.4: `unknown flag --migrate`; v0.24.0 lists `--migrate`. A missing values file: `--values: stat ...: no such file or directory` on both. v0.24.0 `--host 192.168.1.20`: `invalid host - can't use an IP address` before any cluster. Docker not reachable: `unable to determine docker installation status` on both |
| `compose-down` | `07` | Containers removed; `airbyte_data`, `airbyte_db` and `airbyte_workspace` kept; port 8000 free |
| `old-install` | `08` | v0.24.0 created the cluster, pulled 19 images, migrated the Compose database (`Migrating airbyte data`) and started chart 1.3.1 at 4m26s. `airbyte-minio-0` and the pod sweeper stayed in `ImagePullBackOff`: `minio/minio` `pull access denied`, `bitnami/kubectl:1.28.9` `not found`. abctl printed `Back-off pulling image` warnings until the interrupt at 1h5m6s, then `unable to install helm: context canceled`. Release 1 `failed` |
| `old-fix` | `09` | With the MinIO override only: Helm revision 2 `pending-upgrade`, and after 10 minutes the MinIO StatefulSet and pod still had `minio/minio` and the pod sweeper `bitnami/kubectl:1.28.9`; stopped with an interrupt |
| `old-fix-2` | `10` | The MinIO StatefulSet carries `helm.sh/hook: pre-install`. After `kubectl set image` and deleting `airbyte-minio-0`, the install with both overrides finished in 240 s: chart 1.3.1 revision 3 `deployed`, `ingress-nginx` 4.15.1, health `{"available":true}`, the workspace `compose-lab` with its Compose ID |
| `upgrade` | `11` | v0.30.4: `Found MinIO physical volume` and `PostgreSQL 13 detected` warnings, chart 2.6.0, then after 5m43s `cannot patch ... field is immutable` for six Deployments. Revision 4 `failed`. The 2.6.0 bootloader had run first and set the database to 2.6.0 |
| `upgrade-bridge` | `12` | v0.30.4 `--chart-version 1.6.9`: the 1.6.9 bootloader ran on that database and set it to 1.6.9, logging `An error occurred on connector rollout object creation`; Helm then failed with `spec.ports[1].name: Duplicate value: "http"` and `The order in patch list: ... doesn't match $setElementOrder list` |
| `upgrade-fix` | `13` | `abctl local uninstall` kept `airbyte-minio-pv` and `airbyte-volume-db`; `abctl local install` made a new cluster and installed chart 2.6.0 as release 1 in 441 s, on MinIO and Postgres 13 data with `airbyte/db:2.6.0`. Health `{"available":true}`, database 2.6.0 |
| `fresh` | `14` | On the upgraded installation: `compose-lab  37945cba-bf58-4519-8306-1ae21be2f354` from the public API, and `Email: [not set]` until `abctl local credentials --email` set it. Then `uninstall --persisted` and a new install: chart 2.6.0 in 461 s, with `airbyte-local-pv` and Postgres 17 (`airbyte/db:1.7.0-17`). `--host 192.168.1.20` on the existing cluster: `invalid host - can't use an IP address` |
| `confirm` | `15` | The runbook's commands on that installation |
| `old-timeout` | `16` | abctl v0.24.0 with chart 1.3.1 on a clean state, left alone: the chart started at 2m1s, MinIO and the pod sweeper stayed in `ImagePullBackOff`, every other pod ran, and abctl ended by itself after 3798 s with `unable to install airbyte chart: unable to install helm: context deadline exceeded`. Release 1 `failed` |

Three logs come from earlier versions of a step, which the script has since fixed:

- In `08-old-install.txt` the Helm release list of the 8-minute snapshot failed with Helm 4, `Error: unknown shorthand flag: 'a' in -a`. The script now falls back to `helm list -A`, and `09-old-fix.txt` starts with the releases old-install left.
- `11-upgrade.txt` ends with log lines of the bootloader of chart 1.3.1, which that version of the step read by mistake. The bootloader of chart 2.6.0 and the versions the database recorded are at the top of `12-upgrade-bridge.txt`.
- `13-upgrade-fix.txt` asked for the workspaces on an endpoint that answers 403 on Airbyte 2.6.0; `14-fresh.txt` lists them from the public API before it removes that installation.

## Limits of these runs

- One machine, Docker Desktop on Apple silicon. On Linux, abctl's port check may catch the Compose stack's port 8000 before kind does; that was not run.
- Each case ran once. The upgrade ran from one starting point, abctl v0.24.0 with chart 1.3.1, and the chart 1.6 step ran only after the failed upgrade to 2.6.0, not before it.
- The Compose database held one renamed workspace and no sources, destinations, connections or sync history.
- Not run: `--port`, `--low-resource-mode`, an external database, the MinIO to local storage and Postgres 13 to 17 migrations that abctl suggests, abctl versions other than v0.24.0 and v0.30.4, and charts other than 1.3.1, 1.6.9 and 2.6.0 (abctl v0.24.0's default today, 1.9.3, was only listed with `images manifest`).
- The errors on Airbyte's troubleshooting page that did not occur here are listed on the runbook as taken from the documentation.

## Files

- `docker-compose.yml`: the Compose stack of Airbyte 0.63.13, which includes the files `fetch` downloads into `work/compose`.
- `values-minio.yaml`: the MinIO image override from Airbyte's docs.
- `values-old-charts.yaml`: that override and the one for the pod sweeper of the 1.3 charts.
- `run.sh`: every step above.
- `logs/`: the output of every step, `NN-<step>.txt`.
