---
tags: [intermediate, guide, hardcharger, sql-platform]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# Hardcharger Platform

> **CLI name:** `hardcharger` - use `benchbox run --platform hardcharger`
>
> **Available from:** BenchBox 0.6.1.
>
> **Support status:** `beta`. SQL mode only. Requires Hardcharger server 2.15.0 or newer.

[Hardcharger](https://github.com/gizmodata/hardcharger) is GizmoData's distributed SQL analytics server. It
runs on a single node or as a cluster behind one endpoint, and it is the upstream successor to
[GizmoSQL](gizmosql.md). Clients talk to it over the Chargewire protocol, which streams Arrow data over HTTP.
The default port is `31337`, and queries use the DuckDB SQL dialect. The vendor documentation is at
[docs.hardcharger.gizmodata.com](https://docs.hardcharger.gizmodata.com).

BenchBox connects to a running Hardcharger server with the `adbc-driver-hardcharger` ADBC driver, creates the
benchmark tables with DuckDB-dialect DDL, loads data from the client, and runs the DuckDB-dialect queries.

BenchBox does not start or manage a Hardcharger server for you. You provision the endpoint, choose its
credentials and TLS setup, and keep it running.

## Installation

```bash
uv add 'benchbox[hardcharger]'
```

The extra installs the `adbc-driver-hardcharger` client driver only. The Hardcharger server is a separate
package. Check the installation:

```bash
benchbox check-deps --platform hardcharger
benchbox platforms status hardcharger
```

## Connecting

```bash
export HARDCHARGER_USERNAME=benchbox
export HARDCHARGER_PASSWORD=change-me

benchbox run --platform hardcharger --benchmark tpch --scale 0.01 \
  --platform-option host=analytics.example.com \
  --platform-option schema=bench_tpch \
  --phases generate,load,power --non-interactive
```

Credentials come from `--platform-option`, the saved platform credentials, or environment variables. Use
either `HARDCHARGER_USERNAME` with `HARDCHARGER_PASSWORD`, or `HARDCHARGER_AUTH_TOKEN`, but not both. Prefer
the environment variables so the secret does not appear in shell history.

| Option | Default | Meaning |
| --- | --- | --- |
| `host` | `localhost` | Server host name |
| `port` | `31337` | Server port |
| `username`, `password` | environment | Password authentication |
| `auth_token` | environment | Token authentication, used instead of a username and password |
| `catalog` | server default | A catalog that is already attached on the server |
| `schema` | one schema per benchmark and scale factor | Schema holding the benchmark tables. Use a dedicated schema. |
| `tls` | `true` | Connect with TLS |
| `tls_skip_verify` | `false` | Skip certificate verification (local development only) |
| `tls_ca_cert` | none | PEM CA bundle that signs the server certificate |
| `allow_insecure_connection` | `false` | Required to use `tls=false` or `tls_skip_verify=true` |
| `query_timeout` | `0` | Seconds before the server stops a query (0 disables) |
| `session_settings` | none | Session settings as `name=value` pairs separated by commas. Server-wide settings are rejected. |
| `allow_unverified_reuse` | `false` | Query preloaded tables when there is no local generated data to check them against |

### TLS

Connections verify TLS by default. Use `tls_ca_cert=/path/to/ca.pem` when the server certificate is signed by
a private certificate authority. `tls=false` and `tls_skip_verify=true` are for local development only and
need `allow_insecure_connection=true`:

```bash
benchbox run --platform hardcharger --benchmark tpch --non-interactive \
  --platform-option tls=false --platform-option allow_insecure_connection=true
```

## Execution engines

Hardcharger can spread a statement across the workers of a cluster. Choose the behavior with
`--execution-engine`:

| Value | Behavior |
| --- | --- |
| `auto` | The server decides and distributes a statement when that is cheaper. |
| `force` | The server distributes whatever can be distributed and fails statements that cannot be. |
| `off` | Every statement runs on the connected node. |

Results record the selected engine. `benchbox compare` refuses to compare runs that used different engines
unless you allow it explicitly. The server's query history shows which statements ran on workers.

The engine is set on the sessions that run benchmark queries; BenchBox's own setup statements always run on
the connected node.

### What a cluster can distribute

Hardcharger distributes a statement only over data that every node attaches: a DuckLake or Iceberg catalog
that each node attaches at startup, or files on object storage. Tables that BenchBox loads, and views that
BenchBox creates in external table mode, live in the connected node's catalog. On a cluster, `auto` runs
statements over them on that node, and `force` refuses them with the server's reason.

To benchmark a cluster, load the benchmark data into a shared catalog that every node attaches, then point
BenchBox at it and reuse the tables as they are:

```bash
benchbox run --platform hardcharger --benchmark tpch --scale 1 --phases power --non-interactive \
  --platform-option host=cluster.example.com --platform-option catalog=tpch_lake \
  --platform-option schema=main --platform-option allow_unverified_reuse=true \
  --execution-engine force
```

## Table formats and table modes

| Data | `--table-mode native` (default) | `--table-mode external` |
| --- | --- | --- |
| TBL, CSV | Streamed into tables through ADBC bulk ingest | Views over `read_csv` on the server |
| Parquet | Streamed into tables through ADBC bulk ingest | Views over `read_parquet` on the server |
| Delta Lake | Read by the client and streamed into tables | Views over `delta_scan` on the server |
| Iceberg | Read by the client and streamed into tables | Views over `iceberg_scan` on the server |
| DuckLake | Attached on the server and copied into tables | Attached on the server, with views over its tables |

Choose the format with `--table-format`, for example `--table-format delta --table-mode external`. Native Delta and
Iceberg loads need the `table-formats` extra on the client. External mode and DuckLake need the server to
read the data's paths, so they work with a local server or with storage the server can reach; the server
loads the `delta`, `iceberg` and `ducklake` extensions when it needs them.

## Shared servers and persistent state

A Hardcharger server is shared state, so run benchmarks in a dedicated `schema`.

- BenchBox streams Arrow batches into the server through ADBC bulk ingest.
- Existing tables are reused only when their row counts match the generated data. Otherwise the run stops
  with an error. Use `--force` to rebuild them, or choose another schema.
- `--force` needs a writable server.
- A read-only server with preloaded tables works. Set `schema` to where the tables live. When there is no local
  generated data to compare against, set `allow_unverified_reuse=true` to query the preloaded tables as they
  are.
- `session_settings` accepts only session-scoped settings. Settings that apply to the whole server are
  rejected before anything is sent.

## Timing and result metadata

Reported times are client-observed. They include Chargewire transfer and Arrow result retrieval, so they are
not directly comparable to embedded DuckDB timings.

Results record the Hardcharger version, the engine identity (Hardcharger Engine, a GizmoData fork of DuckDB)
with its DuckDB base version, whether the endpoint is a cluster, and its distribution setting.

## Running a local server

For a single-machine run, install the server, version 2.15.0 or newer, which the BenchBox extra does not include:

```bash
uv add hardcharger
```

Then start it from Python and connect the adapter to it. The server listens on a free port and generates a
random password, so read the connection values from the server object. It runs until the `with` block ends:

```python
import hardcharger

from benchbox.platforms.hardcharger import HardchargerAdapter

with hardcharger.Server() as server:
    adapter = HardchargerAdapter(
        host=server.host,
        port=server.port,
        username=server.username,
        password=server.password,
        schema="bench_tpch",
        tls=False,
        allow_insecure_connection=True,
    )
    connection = adapter.create_connection()
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        print(cursor.fetchone())
    connection.close()
```

The unencrypted connection is acceptable only because the server is local.

## Dialect

Hardcharger runs the DuckDB dialect, so queries are translated for `duckdb`. See the
[GizmoSQL page](gizmosql.md) for the related Arrow Flight SQL platform.
