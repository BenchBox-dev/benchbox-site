---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: free-trial-benchmarking
post_number: 1
type: tutorial
tags: benchmarking, benchbox, tutorial, snowflake, free-trial, cloud
meta_description: "How to configure BenchBox v0.6.0 for Snowflake's free trial, set 60-second auto-suspend, validate at SF 0.01, and scale warehouses without wasting credits."
hold: "Pending live vendor verification and real BenchBox runs (2027 schedule)"
---

# Free trial benchmarking: Snowflake

> Snowflake's free trial provides $400 in credits over 30 days. Configure auto-suspend first, start with an X-Small warehouse at SF 0.01, and preview every run before spending credits.

**TL;DR**: Snowflake's free trial grants $400 in credits over 30 days (verify current terms before sign-up). Set `AUTO_SUSPEND = 60` immediately, validate connectivity at SF 0.01 on an X-Small warehouse (1 credit/hour), and scale up only after all 22 TPC-H queries pass validation.

> [!NOTE]
> Trial credits, edition credit rates, and feature limits below are planning figures that require live verification on Snowflake's documentation before publication. Measured BenchBox v0.6.0 timings will be added once live runs are executed.

---

## What you get

**Trial details (verify current terms on Snowflake docs[^1]):**

- **Credits**: $400 (planning figure; total credit-hours depend on selected edition's per-credit rate[^2])
- **Duration**: 30 days
- **Credit card**: Not required to start a trial
- **Support**: Community resources (no enterprise support SLA)

**Common trial limitations to verify at sign-up[^1]:**

- Cortex AI features capped per day
- Restricted outbound external network access
- No hybrid tables and some preview features disabled

**When the trial ends[^1]:**

Accounts convert to on-demand billing if you add a payment method; otherwise the account suspends while retaining data for a limited grace window.

---

## Explore with MCP

Before spending credits, connect `benchbox-mcp` to your AI assistant to verify drivers and preview the execution plan:

1. **Check installed drivers:** Ask your assistant to run `check_dependencies(platform="snowflake")` to confirm `snowflake-connector-python` and cloud staging packages are available.
2. **Inspect benchmark scope:** Call `get_benchmark_info(benchmark="tpch")` to inspect the 22 TPC-H queries, 8 tables, and supported scale factors.
3. **Preview without spending credits:** Call `run_benchmark(platform="snowflake", benchmark="tpch", scale_factor=0.01, dry_run=true)` or run `--dry-run ./preview` from the CLI to inspect the generated SQL and phases before connecting to a billable warehouse.

---

## The game plan

### Warehouse sizing and credit burn

Snowflake bills virtual warehouses per second with a 60-second minimum on each resume[^2][^3]. Larger warehouses double credits per hour at each step:

| Warehouse size | Credits/hour[^2] | Suggested trial role           |
| -------------- | ---------------- | ------------------------------ |
| X-Small        | 1                | SF 0.01 validation and SF 1 baseline |
| Small          | 2                | SF 1 warehouse-scaling check   |
| Medium         | 4                | SF 10 scaling check            |
| Large          | 8                | Reserve for large-scale tests only |

Standard warehouses make credit math predictable. If Gen2 warehouses are enabled in your account, verify their credit multiplier on Snowflake's pricing sheet before comparing runs.

### Scaling progression

1. **SF 0.01 on X-Small**: Confirm credentials, staging, schema creation, and 22/22 query validation.
2. **SF 1 on X-Small**: Record a baseline full-run JSON result file.
3. **SF 1 on Small**: Isolate warehouse-sizing speedup while holding dataset size constant.
4. **SF 10 on X-Small or Small**: Measure larger-data behavior if your remaining trial credits comfortably cover the load and query runtime.

---

## BenchBox setup

### Install the Snowflake extra

```bash
uv add "benchbox[snowflake]"
```

### Configure credentials

Run the interactive setup wizard:

```bash
uv run benchbox setup --platform snowflake
```

Or export the environment variables BenchBox reads in `v0.6.0`:

```bash
export SNOWFLAKE_ACCOUNT="your-account-identifier"
export SNOWFLAKE_USERNAME="your-username"
export SNOWFLAKE_PASSWORD="your-password"
export SNOWFLAKE_WAREHOUSE="COMPUTE_WH"
export SNOWFLAKE_DATABASE="BENCHBOX_DB"
export SNOWFLAKE_SCHEMA="PUBLIC"
export SNOWFLAKE_ROLE="SYSADMIN"
```

Note the exact variable name: BenchBox reads `SNOWFLAKE_USERNAME` (not `SNOWFLAKE_USER`).

Your account identifier appears in your login URL (`https://<account-identifier>.snowflakecomputing.com`). For browser SSO or key-pair authentication[^4], configure the matching authenticator options in Snowflake and pass them via `benchbox setup --platform snowflake` or `--platform-option`.

---

## Running the benchmarks

### Step 1: Set auto-suspend before running anything

Run this in a Snowflake worksheet before launching BenchBox:

```sql
ALTER WAREHOUSE COMPUTE_WH SET AUTO_SUSPEND = 60 AUTO_RESUME = TRUE;
```

### Step 2: Dry run locally

```bash
uv run benchbox run --platform snowflake --benchmark tpch --scale 0.01 --dry-run ./preview
```

### Step 3: Validate with SF 0.01

```bash
uv run benchbox run --platform snowflake --benchmark tpch --scale 0.01 \
  --acknowledge-billable-platform --output ./benchmark_runs/snowflake-sf001
```

BenchBox creates the schema, loads the generated TPC-H data, executes all 22 power-phase queries, validates row counts and answers, and writes a timestamped JSON result file under `./benchmark_runs/snowflake-sf001`.

### Step 4: Baseline at SF 1 and compare warehouse sizes

```bash
# Baseline on X-Small
uv run benchbox run --platform snowflake --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/snowflake-sf1-xs

# After resizing the warehouse in Snowflake:
# ALTER WAREHOUSE COMPUTE_WH SET WAREHOUSE_SIZE = 'SMALL';
uv run benchbox run --platform snowflake --benchmark tpch --scale 1 \
  --acknowledge-billable-platform --output ./benchmark_runs/snowflake-sf1-s
```

To inspect specific queries while debugging, pass `--queries`:

```bash
uv run benchbox run --platform snowflake --benchmark tpch --scale 1 \
  --queries Q1,Q6,Q17 --acknowledge-billable-platform
```

---

## Reproducing and comparing

Compare saved runs from the CLI:

```bash
uv run benchbox compare \
  ./benchmark_runs/snowflake-sf1-xs/<result>.json \
  ./benchmark_runs/snowflake-sf1-s/<result>.json
```

Or inspect them through the MCP server with `get_results` and `analyze_results`. Measured Snowflake SF 0.01, SF 1, and SF 10 timings and credit consumption will be recorded here once verified live runs are completed before publication.

---

## Trial traps to avoid

### 1. Leaving warehouses running

**The trap**: Idle warehouses continue burning credits until `AUTO_SUSPEND` triggers. An X-Small warehouse left running for 8 hours consumes 8 credits.

**The fix**: Set `AUTO_SUSPEND = 60` and verify warehouse status in Snowsight at the end of every session.

### 2. Jumping straight to large scale factors or warehouses

**The trap**: Running SF 100 or a Large warehouse on your first attempt and burning credits before discovering a staging or permissions error.

**The fix**: Always complete `--dry-run ./preview` and a passing SF 0.01 run on X-Small first.

### 3. Triggering repeated 60-second minimums

**The trap**: Each warehouse resume incurs a 60-second minimum credit charge[^2]. Short manual queries separated by 2-minute pauses pay repeated minimums.

**The fix**: Let BenchBox execute all queries in a single contiguous run, then rely on `AUTO_SUSPEND = 60` after the run finishes.

### 4. Mixing unrelated features into benchmark budgets

**The trap**: Testing Cortex AI or large experimental warehouses in the same trial account obscures benchmark credit spend.

**The fix**: Track credit usage per warehouse in `SNOWFLAKE.ACCOUNT_USAGE.WAREHOUSE_METERING_HISTORY` or the Snowsight Usage view.

### Cleanup checklist before the trial ends

- [ ] Copy all JSON result files from your `--output` directory to versioned storage
- [ ] Export warehouse metering totals for each scale factor and warehouse size
- [ ] Suspend active warehouses and drop temporary benchmark databases if continuing on a paid account
- [ ] Decide whether to add billing or let the trial account expire

---

## Summary

To get reproducible TPC-H data out of a Snowflake trial:

1. Configure `AUTO_SUSPEND = 60` on your benchmark warehouse before the first query.
2. Install `benchbox[snowflake]` and verify credentials with `benchbox setup --platform snowflake` and `--dry-run ./preview`.
3. Validate at SF 0.01 on X-Small before scaling warehouse size or scale factor.
4. Keep every JSON result file so you can run `benchbox compare` across warehouse sizes.

---

## References

[^1]: [Snowflake Trial Accounts](https://docs.snowflake.com/en/user-guide/admin-trial-account) - Snowflake Documentation
[^2]: [Snowflake Compute Cost](https://docs.snowflake.com/en/user-guide/cost-understanding-compute) - Snowflake Documentation
[^3]: [Snowflake Warehouse Considerations](https://docs.snowflake.com/en/user-guide/warehouses-considerations) - Snowflake Documentation
[^4]: [Key-Pair Authentication](https://docs.snowflake.com/en/user-guide/key-pair-auth) - Snowflake Documentation

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
