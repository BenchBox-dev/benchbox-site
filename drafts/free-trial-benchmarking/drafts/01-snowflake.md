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

Snowflake's 30-day, $400 trial bills virtual warehouses per second with a 60-second resume minimum. Lock in `AUTO_SUSPEND = 60` first so credits pay for TPC-H runs instead of idle uptime.

**TL;DR**: Configure Snowflake via `benchbox setup`, lower `AUTO_SUSPEND` to 60 seconds, validate SF 0.01 on X-Small, and pass `--phases power` when comparing warehouse sizes so you do not pay twice to reload data.

> [!NOTE]
> Verify current Snowflake trial terms and edition credit rates before signing up. Shared installation and result workflows live in the [series introduction](00-series-intro.md).

---

## Check Snowflake trial credits and limits

- **Credits and window**: $400 over 30 days (no credit card required; compute hours depend on your edition's per-credit rate)[^1][^2].
- **Trial limits**: AI features, outbound external network access, and some preview features are restricted[^1].
- **After 30 days**: Adding a payment method alone does not automatically convert every trial; you must explicitly upgrade to a paid account in Snowsight, or the account suspends with a limited grace window[^1].

---

## Size your warehouse and plan your scaling steps

Snowflake bills virtual warehouses per second with a 60-second minimum charge on every resume (let BenchBox execute all 22 queries in one contiguous run instead of spacing manual queries two minutes apart), doubling credits per hour at each tier[^2][^3]:

| Warehouse size | Credits/hour[^2] | Suggested trial role |
| --- | ---: | --- |
| X-Small | 1 | SF 0.01 validation and SF 1 baseline |
| Small | 2 | SF 1 warehouse-scaling comparison |
| Medium | 4 | SF 10 scaling check |
| Large | 8 | Reserve for large-scale tests only |

If Snowflake's Generation 2 (Gen2) warehouses are enabled in your account, check their higher credit multiplier on Snowflake's pricing sheet before comparing runs.

---

## Install BenchBox and configure Snowflake credentials

Install the Snowflake extra and run `benchbox setup --platform snowflake` to write `~/.benchbox/credentials.yaml`:

```bash
uv add "benchbox[snowflake]"
uv run benchbox setup --platform snowflake
```

`benchbox run` reads Snowflake credentials from `~/.benchbox/credentials.yaml`, **not** directly from `SNOWFLAKE_*` environment variables (though `benchbox setup` can read those variables during setup, and the YAML file supports `${SNOWFLAKE_*}` placeholders).

Because Snowflake has phased out single-factor password logins[^4], configure a Programmatic Access Token (PAT) in Snowflake (requires a network policy on the user or account) and save it as the `password` field in `benchbox setup`. Key-pair authentication (`private_key_path`) and browser SSO (`authenticator="externalbrowser"`) are Python API `SnowflakeAdapter` arguments, **not** CLI `--platform-option` keys.

---

## Run TPC-H on Snowflake

### Set 60-second auto-suspend first

Run this in Snowsight before launching BenchBox:

```sql
ALTER WAREHOUSE COMPUTE_WH SET AUTO_SUSPEND = 60 AUTO_RESUME = TRUE;
```

### Preview locally and validate at SF 0.01

```bash
uv run benchbox run --platform snowflake --benchmark tpch --scale 0.01 --dry-run ./preview

uv run benchbox run --platform snowflake --benchmark tpch --scale 0.01 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/snowflake-sf001
```

### Run SF 1 baselines on X-Small and Small warehouses

Load and run SF 1 (~1 GB) on X-Small, resize the warehouse to Small in Snowsight, and pass `--phases power` on the second run so BenchBox reuses the loaded tables without reloading:

```bash
# Baseline generate + load + power on X-Small
uv run benchbox run --platform snowflake --benchmark tpch --scale 1 \
  --phases generate,load,power --acknowledge-billable-platform \
  --output ./benchmark_runs/snowflake-sf1-xs

# Resize in Snowsight: ALTER WAREHOUSE COMPUTE_WH SET WAREHOUSE_SIZE = 'SMALL';
# Run power phase only to avoid reloading SF 1 tables
uv run benchbox run --platform snowflake --benchmark tpch --scale 1 \
  --phases power --acknowledge-billable-platform \
  --output ./benchmark_runs/snowflake-sf1-s

# Compare X-Small vs Small
uv run benchbox compare \
  ./benchmark_runs/snowflake-sf1-xs/results/*.json \
  ./benchmark_runs/snowflake-sf1-s/results/*.json
```

---

## Avoid Snowflake credit traps

- **Idle warehouses**: An X-Small warehouse left running for 8 hours burns 8 credits. Keep `AUTO_SUSPEND = 60` and confirm suspended status in Snowsight when finished.
- **Mixed trial workloads**: Track spend per warehouse in `SNOWFLAKE.ACCOUNT_USAGE.WAREHOUSE_METERING_HISTORY` so unrelated tests do not muddy benchmark credit totals.

### Export results and suspend warehouses before day 30

Export `WAREHOUSE_METERING_HISTORY` totals alongside your saved JSON result files, suspend active warehouses, and drop `BENCHBOX` if continuing on a paid account.

---

## References

[^1]: [Snowflake Trial Accounts](https://docs.snowflake.com/en/user-guide/admin-trial-account) - Snowflake Documentation
[^2]: [Snowflake Compute Cost](https://docs.snowflake.com/en/user-guide/cost-understanding-compute) - Snowflake Documentation
[^3]: [Snowflake Warehouse Considerations](https://docs.snowflake.com/en/user-guide/warehouses-considerations) - Snowflake Documentation
[^4]: [Key-Pair Authentication](https://docs.snowflake.com/en/user-guide/key-pair-auth) - Snowflake Documentation
