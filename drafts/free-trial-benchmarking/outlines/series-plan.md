# "Free Trial Benchmarking" Content Plan

> **Time-sensitive figures:** prices, credits, and trial terms in this plan are
> planning figures. The Facts verified column in `../../PUBLICATION_SCHEDULE.md`
> records when each article's figures were last checked.

**Concept:** Hands-on playbooks for running reproducible BenchBox benchmarks inside free trials and free plans across ten commercial cloud analytics platforms.
**Audience:** Data engineers and evaluators assessing cloud data platforms during short trial windows.
**Length targets:** Post 0 (900-1,150 words); Posts 1-10 (650-950 words before live measurements; 900-1,200 words once live timings and credit/byte receipts are added, matching `STYLE_GUIDE.md` v2.3).
**Cadence:** Held in `drafts/free-trial-benchmarking/drafts/` pending live vendor verification and real BenchBox runs (2027 review).

**Series architecture (DRY boundary):**

- **Post 0 (`00-series-intro.md`)** owns shared mechanics once: `uv` setup, optional `benchbox-mcp` discovery config (`--directory`), BenchBox's 4-pass default power phase (1 warm-up + 3 measured), the four-stage scaling ladder (`dry-run -> SF 0.01 -> SF 1 -> SF 10`), and `benchbox compare` using `<output>/results/*.json` at matching scales.
- **Posts 1-10** link to Post 0 for shared mechanics and cover only platform-unique trial terms, billing units, credentials/supported `--platform-option` keys, safety guards, and cleanup. All reader-facing H2/H3 headers use direct imperatives (`## References` excepted).

**Posts (11 total: intro + 10 platforms):**

Full vendor billing notes live in [`research/platform-research.md`](../research/platform-research.md) and the summary table in `00-series-intro.md`.

| # | Post | Location | Key focus |
| --- | --- | --- | --- |
| 0 | **Series intro: Free trials for cloud analytics** | [Draft](../drafts/00-series-intro.md) | 4 constraint models, 10-platform table, 4-pass default, 4-stage workflow |
| 1 | Snowflake | [Draft](../drafts/01-snowflake.md) | 60s auto-suspend, `benchbox setup` + PAT auth, `--phases power` warehouse scaling |
| 2 | Databricks | [Draft](../drafts/02-databricks.md) | 28-day window, serverless vs classic compute, `compute_resource` + UC volume options |
| 3 | BigQuery | [Draft](../drafts/03-bigquery.md) | 10 MB per-table/per-query floor, 1 TiB/mo free tier, Console TiB quota |
| 4 | MotherDuck | [Draft](../drafts/04-motherduck.md) | Local DuckDB first, version pinning, 10 CU-hr/10 GB included allowances vs overage |
| 5 | Redshift Serverless | [Draft](../drafts/05-redshift-serverless.md) | Daily `deactivate` RPU cap, S3 COPY + IAM role, scoped S3 prefix cleanup |
| 6 | Starburst Galaxy | [Draft](../drafts/06-starburst-galaxy.md) | Local Trino SF 0.01 run, persistent `table_format` in `credentials.yaml`, auto-stop |
| 7 | ClickHouse Cloud | [Draft](../drafts/07-clickhouse-cloud.md) | `--platform clickhouse-cloud` (bare `clickhouse` removed), 5-10 min idle timeout |
| 8 | Microsoft Fabric | [Draft](../drafts/08-microsoft-fabric.md) | F4/F64 trial capacity, throttling checks, `fabric_dw` destructive-load warning |
| 9 | Firebolt | [Draft](../drafts/09-firebolt.md) | `--platform firebolt:cloud`, hardware-family FBU multipliers, `STOP ENGINE` |
| 10 | Amazon Athena | [Draft](../drafts/10-athena.md) | AWS Free Plan closure rules, enforced workgroup + `compute_resource`, Glue DB check |

## Verify required gates before lifting any hold

1. Re-verify live trial credits, durations, eligibility, and pricing pages; record dates in `drafts/PUBLICATION_SCHEDULE.md` and footnote citations.
2. Execute real BenchBox runs (SF 0.01, SF 1, and SF 10 where budget allows) and add measured timings, actual credit/CU/FBU/byte consumption, and representative CLI output to each post.
3. Verify every command against the current BenchBox release and CLI `--platform-option` contract.
