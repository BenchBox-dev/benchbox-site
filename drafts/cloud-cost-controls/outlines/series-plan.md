# "Cloud Cost Controls for Benchmarking" Content Plan

> **Time-sensitive figures:** prices, limits, and vendor enforcement terms are
> planning figures. The Facts verified column in `../../PUBLICATION_SCHEDULE.md`
> records when each article's figures were last checked.

**Concept:** Decision-driven cost control runbooks for cloud analytics benchmarking across AWS, GCP, Snowflake, Databricks, and Azure (following `STYLE_GUIDE.md` v2.3).
**Audience:** Data engineers and researchers running cloud analytical benchmarks.
**Pre-publication gate:** All seven drafts carry `hold:` until live vendor pricing, quotas, and CLI commands are verified against current provider documentation and BenchBox CLI contracts.

**Posts:**

Location is the single maintained copy. Publication order is managed in `drafts/PUBLICATION_SCHEDULE.md`.

| # | Title | Location | Key guardrail focus |
| --- | --- | --- | --- |
| 0 | Cloud cost controls for benchmarking (series intro) | [Draft](../drafts/00-series-intro.md) | Three-question guardrail map (what bills, what stops new work, what keeps billing) and cross-cloud table |
| 1 | AWS cost controls for analytics benchmarks | [Draft](../drafts/01-aws-cost-controls-analytics-benchmarks.md) | Redshift `deactivate` caps, Athena byte cutoffs with `OutputLocation`, EMR max capacity, Budget IAM deny |
| 2 | GCP cost controls for BigQuery benchmarking | [Draft](../drafts/02-gcp-bigquery-cost-controls.md) | Per-job `maximum_bytes_billed` (bq/Python), Console TiB vs CLI daily quota, project-scoped billing alerts |
| 3 | Snowflake credit controls for testing | [Draft](../drafts/03-snowflake-credit-controls.md) | 60s `AUTO_SUSPEND`, daily warehouse and monthly account monitors, Snowflake Budgets notifications |
| 4 | Databricks cost controls for benchmarking | [Draft](../drafts/04-databricks-cost-controls.md) | SQL warehouse auto-stop, classic Spark cluster policies + zero-idle spot pools, dual DBU/VM alerts |
| 5 | Azure Synapse and Fabric cost controls | [Draft](../drafts/05-azure-synapse-fabric-cost-controls.md) | Whole-hour DWU resume-run-pause scripts, Serverless TB caps, Fabric suspend + destructive-load warning |
| 6 | The AWS Free Tier trap | [Draft](../drafts/06-aws-free-tier-trap.md) | Post-July 2025 $200/6-mo Free Plan, Organizations Paid upgrade, idle resource teardown |
| 7 | Budget Actions: the emergency brake you need | Idea, no file yet | Scoped IAM deny policies on budget thresholds |
| 8 | Existing tools: what works and what doesn't | Idea, no file yet | Tool comparison for analytics cost control |
| 9 | Multi-cloud cost governance patterns | Idea, no file yet | Series synthesis |
