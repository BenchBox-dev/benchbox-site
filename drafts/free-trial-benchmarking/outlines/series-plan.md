# "Free Trial Benchmarking" Content Plan

> **Time-sensitive figures:** prices, credits, and trial terms in this plan are
> planning figures. The Facts verified column in `../../PUBLICATION_SCHEDULE.md`
> records when each article's figures were last checked.

**Concept**: Hands-on guides for running reproducible BenchBox benchmarks inside free trials and free plans across ten commercial cloud analytics platforms.

**Audience**: Data engineers, analytics practitioners, and evaluators assessing cloud data platforms during short trial periods.

**Tone**: Plain English, practical, time-conscious, neutral on platforms. Share concrete commands, billing math, real measurements (once recorded), and platform-specific gotchas.

**Length**:
- **Post 0 (Series Hub)**: 900-1,150 body words (owns shared installation, MCP setup, the 4-stage scaling ladder, and `benchbox compare`).
- **Platform Playbooks (Posts 1-10)**: 650-950 body words of platform-unique setup, billing math, and traps before live measurements; 900-1,400 words once measured SF 0.01 / SF 1 / SF 10 timings, credit/byte receipts, and sample CLI outputs are added (aligned with `STYLE_GUIDE.md` v2.3 Tutorial/How-To targets).

**Cadence**: Scheduled for 2027 review (11 posts total: intro + 10 platforms, held in `drafts/free-trial-benchmarking/drafts/` pending live vendor verification and real BenchBox runs).

---

## Series Architecture (DRY Boundary)

To keep platform posts lightweight and avoid copy-pasting boilerplate ten times:

- **Post 0 (`00-series-intro.md`)** owns shared mechanics once: `uv` installation (`uv init` / `uv add "benchbox[mcp]"`), MCP server configuration (`benchbox-mcp`, `list_available`, `check_dependencies`, `get_benchmark_info`, `run_benchmark` with `dry_run=true`, `get_results`, `analyze_results`), the four-stage scaling ladder (`dry-run -> SF 0.01 -> SF 1 -> SF 10`), and `uv run benchbox compare`.
- **Posts 1-10** link back to Post 0 for shared install/MCP basics and focus strictly on what is unique to that platform:
  1. **Check trial terms and billing model** (~100 words): credits/capacity, window, post-trial behavior.
  2. **Plan compute sizing and cost math** (~150 words): exact formula or billing unit (`RPU`, `DBU`, `CU`, `FBU`, `TiB scanned`), plus local pre-testing where applicable.
  3. **Install the extra and configure auth** (~150 words): exact `benchbox[extra]`, auth pitfalls (MFA/PAT, `AWS_PROFILE`, Azure `az login`, exact env var / `--platform-option` names).
  4. **Run TPC-H and compare configurations** (~250 words): first safety guard (`AUTO_SUSPEND`, usage limit, workgroup cutoff, auto-stop), `--dry-run`, SF 0.01, SF 1 (`--phases power` on compute resizes, plus result-cache awareness), and `benchbox compare` using matching output directories.
  5. **Avoid platform traps and clean up** (~150 words): 2-4 genuinely distinct billing/timing traps and platform-specific teardown commands.

Every `##` and `###` section header must be written as an imperative instruction to the reader (except `## References`). Never claim `--dry-run` estimates live vendor dollar/credit spend; it previews generated SQL, tables, and execution phases.

### Metadata Template

Frontmatter follows `drafts/PUBLISHING.md`: no `title` field and no `status` field. Use YAML arrays for `tags`, keep `meta_description` within 150-160 characters, and keep `hold:` set until live runs and vendor checks complete.

```yaml
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: N
type: tutorial
tags: [benchmarking, benchbox, tutorial, {platform}, free-trial, {cloud-provider}]
meta_description: "150-160 character summary naming the trial offering, BenchBox workflow, and primary cost guardrail."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
```

---

## Posts (11 Total: Intro + 10 Platforms)

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Post | Location | Key Focus |
| --- | --- | --- | --- |
| 0 | **Series intro: Free trials for cloud analytics** | [Draft](../drafts/00-series-intro.md) | 4 constraint models, 10-platform table, `uv` + MCP + 4-stage workflow |
| 1 | Snowflake | [Draft](../drafts/01-snowflake.md) | 60s auto-suspend, MFA/PAT auth, `--phases power` warehouse scaling |
| 2 | Databricks | [Draft](../drafts/02-databricks.md) | 28-day window, business vs personal email cap, SQL Warehouse vs `databricks-df` |
| 3 | BigQuery | [Draft](../drafts/03-bigquery.md) | 10 MB per-table/per-query floor, 1 TB/mo free tier, `INFORMATION_SCHEMA.JOBS` |
| 4 | MotherDuck | [Draft](../drafts/04-motherduck.md) | Local DuckDB first, client version pinning, 10 CU-hrs/mo Pulse vs Business trial |
| 5 | Redshift Serverless | [Draft](../drafts/05-redshift-serverless.md) | Daily `deactivate` RPU cap, lowering 128 RPU default, S3 COPY + `AWS_PROFILE` |
| 6 | Starburst Galaxy | [Draft](../drafts/06-starburst-galaxy.md) | Local Trino pre-test, cluster-hours math, short auto-stop |
| 7 | ClickHouse Cloud | [Draft](../drafts/07-clickhouse-cloud.md) | `--platform clickhouse-cloud`, 5-10 min idle timeout, wake-up latency |
| 8 | Microsoft Fabric | [Draft](../drafts/08-microsoft-fabric.md) | 64 CU throttling, Capacity Metrics app, `fabric_dw` vs `fabric-spark` options |
| 9 | Firebolt | [Draft](../drafts/09-firebolt.md) | `--platform firebolt:cloud`, FBU formula, upfront auto-stop + `STOP ENGINE` |
| 10 | Amazon Athena | [Draft](../drafts/10-athena.md) | AWS Free Plan credits, Parquet savings, enforced workgroup with `OutputLocation` |

---

## Ten-Platform Comparison & Billing Reference

Full research notes live in [`research/platform-research.md`](../research/platform-research.md). Verify every figure on vendor pricing pages before lifting any `hold:`.

| Platform | Typical Free Offering | Window | Constraint | Primary Billing Unit |
| --- | --- | --- | --- | --- |
| Starburst Galaxy | $500 credits | 30 days | Credit | Galaxy credits/hour (tier-dependent) |
| Snowflake | $400 credits | 30 days | Credit | Credits (per-second, 60s resume min) |
| Databricks | Up to $400 credits | 28 days | Credit | DBUs (per-second) + cloud VMs |
| ClickHouse Cloud | $300 credits | 30 days | Credit | Compute per-minute + storage |
| BigQuery | $300 + 1 TB/mo | 90 days + ongoing | Hybrid | $6.25/TiB scanned (10 MB/table min) |
| Redshift Serverless | $300 credits | 90 days | Credit | RPU-hours (per-second, 60s min) |
| Amazon Athena | Up to $200 AWS Free Plan | 6 months | Per-query | $5.00/TiB scanned (10 MB/query min) |
| Firebolt | $200 credits | 30 days | Credit | FBUs (per-second while engine runs) |
| Microsoft Fabric | 64 CU trial | 60 days | Capacity | Capacity Units (per-minute, throttled) |
| MotherDuck | 10 CU-hrs/mo Pulse (Lite) / 7-day Business | Ongoing / 7 days | Capacity | Pulse CU-hours ($0.60/CU-hr paid) |

### Stretch Posts (Outside the 10-Platform Series)

| Platform | Typical Free Offering | Notes |
| --- | --- | --- |
| Azure Synapse | $200 / 30 days Azure credit | Shared across Azure services |
| Google Dataproc | $300 / 90 days GCP credit | Shared across GCP services |
| EMR Serverless | AWS Free Plan credits | No dedicated EMR free tier |
| AWS Glue | AWS Free Plan credits | Verify current free allowances |

---

## Pre-Publication Gate (Required Before Lifting Any Hold)

1. Re-verify live trial credits, durations, eligibility, and pricing pages; record dates in `drafts/PUBLICATION_SCHEDULE.md` and footnote citations.
2. Execute real BenchBox runs (SF 0.01, SF 1, and SF 10 where budget allows) and add measured timings, actual credit/CU/FBU/byte consumption, and representative CLI output to each post.
3. Verify every command against the current BenchBox release (do not hardcode stale version numbers in prose or meta descriptions).

---

*Series created: 2026-01-30*
*Last updated: 2026-12-27 (reconciled 10-platform tables including Athena, aligned MotherDuck CU-hr and Databricks 28-day terms, aligned tutorial word budgets and DRY template with STYLE_GUIDE.md v2.3)*
