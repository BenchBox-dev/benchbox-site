---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 1
type: tutorial
tags: [benchmarking, benchbox, tutorial, snowflake, free-trial, cloud]
meta_description: "Benchmark Snowflake's 30-day $400 free trial with BenchBox: lock 60-second auto-suspend, validate at SF 0.01, and compare warehouse sizes without reloading."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Snowflake

> Snowflake's 30-day, $400 trial bills per second with a 60-second resume minimum. Lock in 60-second auto-suspend first so credits pay for TPC-H runs, not idle warehouses.

**TL;DR**: Snowflake's free trial grants $400 in credits over 30 days with per-second virtual warehouse billing (60-second resume minimum). Set `AUTO_SUSPEND = 60` first, validate at SF 0.01 (~10 MB of TPC-H data) on an X-Small warehouse, and pass `--phases power` when comparing warehouse sizes so you do not pay twice to reload data.

> [!NOTE]
> Verify current Snowflake trial credits, edition credit rates, and feature limits on Snowflake's documentation before signing up. For shared BenchBox installation, MCP setup, and comparison workflows, see the [series introduction](00-series-intro.md).

---

## Check Snowflake trial credits and limits

- **Credits and window**: $400 over 30 days (no credit card required; community support only; total compute hours depend on your edition's per-credit rate)[^1][^2].
- **Trial limits**: AI features, outbound external network access, and some preview features are restricted[^1].
- **After 30 days**: Accounts switch to on-demand billing if you add a payment method, or suspend with a limited grace window[^1].

---

## Size your warehouse and plan your scaling steps

Snowflake bills virtual warehouses per second with a 60-second minimum on each resume, doubling credits per hour at each size tier[^2][^3]:

| Warehouse size | Credits/hour[^2] | Suggested trial role |
| --- | ---: | --- |
| X-Small | 1 | SF 0.01 validation and SF 1 baseline |
| Small | 2 | SF 1 warehouse-scaling comparison |
| Medium | 4 | SF 10 scaling check |
| Large | 8 | Reserve for large-scale tests only |

If Snowflake's Generation 2 (Gen2) warehouses are enabled in your account, verify their higher credit multiplier on Snowflake's pricing sheet before comparing runs.

---

## Install BenchBox and configure Snowflake credentials

Install the Snowflake extra and run the interactive setup wizard (or verify drivers via MCP with `check_dependencies(platform="snowflake")`):

```bash
uv add "benchbox[snowflake]"
uv run benchbox setup --platform snowflake
```

Or export environment variables directly. Note two details: BenchBox reads `SNOWFLAKE_USERNAME` (not `SNOWFLAKE_USER`), and because Snowflake has phased out single-factor password logins in favor of MFA, Programmatic Access Tokens (PATs), and key-pair authentication[^4], prefer key-pair auth, a PAT, or browser SSO via `benchbox setup` or `--platform-option authenticator=externalbrowser` rather than plain passwords:

```bash
export SNOWFLAKE_ACCOUNT="your-account-identifier"   # from https://<account>.snowflakecomputing.com
export SNOWFLAKE_USERNAME="your-username"
export SNOWFLAKE_PASSWORD="your-programmatic-access-token"
export SNOWFLAKE_WAREHOUSE="COMPUTE_WH"
export SNOWFLAKE_DATABASE="BENCHBOX_DB"              # created if your role holds CREATE DATABASE
export SNOWFLAKE_SCHEMA="PUBLIC"
export SNOWFLAKE_ROLE="SYSADMIN"
```

---

## Run TPC-H on Snowflake

### Set 60-second auto-suspend first

Run this in Snowsight (Snowflake's web UI) before launching BenchBox:

```sql
ALTER WAREHOUSE COMPUTE_WH SET AUTO_SUSPEND = 60 AUTO_RESUME = TRUE;
```

### Preview the execution plan locally

```bash
uv run benchbox run --platform snowflake --benchmark tpch --scale 0.01 --dry-run ./preview
```

### Validate setup at SF 0.01

```bash
uv run benchbox run --platform snowflake --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/snowflake-sf001
```

BenchBox creates the tables, loads 10 MB of TPC-H data, runs all 22 sequential queries (the TPC-H power phase), validates row counts and answers, and writes a JSON result file in `./benchmark_runs/snowflake-sf001`.

### Run SF 1 baselines on X-Small and Small warehouses

Load and run SF 1 (~1 GB) on X-Small, resize the warehouse to Small, and run **only `--phases power`** on Small so you do not burn extra credits reloading identical tables. Verify Snowflake's Result Cache is disabled (`USE_CACHED_RESULT = FALSE`, or confirm your adapter disables it) so the Small run measures warehouse compute rather than cached results:

```bash
# Baseline load + power on X-Small
uv run benchbox run --platform snowflake --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/snowflake-sf1-xs

# Resize in Snowsight: ALTER WAREHOUSE COMPUTE_WH SET WAREHOUSE_SIZE = 'SMALL';
# Run power phase only to avoid reloading SF 1 tables
uv run benchbox run --platform snowflake --benchmark tpch --scale 1 --phases power \
  --acknowledge-billable-platform --output ./benchmark_runs/snowflake-sf1-s

# Compare X-Small vs Small
uv run benchbox compare \
  ./benchmark_runs/snowflake-sf1-xs/<result>.json \
  ./benchmark_runs/snowflake-sf1-s/<result>.json
```

Pass `--queries Q1,Q6,Q17` when debugging a narrow subset of queries.

---

## Avoid Snowflake credit traps

- **Idle warehouses**: An X-Small warehouse left running for 8 hours burns 8 credits. Keep `AUTO_SUSPEND = 60` and check warehouse status in Snowsight before closing your session.
- **Repeated 60-second minimums**: Each warehouse resume bills at least 60 seconds[^2]. Let BenchBox execute all 22 queries in one contiguous run instead of spacing manual queries two minutes apart.
- **Mixed trial workloads**: Track spend per warehouse in `SNOWFLAKE.ACCOUNT_USAGE.WAREHOUSE_METERING_HISTORY` so unrelated tests do not muddy benchmark credit totals.

### Export results and suspend warehouses before day 30

Export `WAREHOUSE_METERING_HISTORY` totals alongside your saved JSON result files, suspend active warehouses, and drop `BENCHBOX_DB` if continuing on a paid account.

---

## References

[^1]: [Snowflake Trial Accounts](https://docs.snowflake.com/en/user-guide/admin-trial-account) - Snowflake Documentation
[^2]: [Snowflake Compute Cost](https://docs.snowflake.com/en/user-guide/cost-understanding-compute) - Snowflake Documentation
[^3]: [Snowflake Warehouse Considerations](https://docs.snowflake.com/en/user-guide/warehouses-considerations) - Snowflake Documentation
[^4]: [Key-Pair Authentication](https://docs.snowflake.com/en/user-guide/key-pair-auth) - Snowflake Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
