---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: cloud-cost-controls
post_number: 3
type: tutorial
tags:
  - snowflake
  - cloud-cost-controls
  - benchmarking
meta_description: "Snowflake benchmark cost controls: 60-second auto-suspend, statement timeouts, daily or monthly resource monitors, and Snowflake Budgets for serverless spend."
hold: "Time-sensitive Snowflake credit rates, edition pricing, and Budgets/resource monitor rules must be verified against official Snowflake documentation before 2027 publication."
---

# Snowflake credit controls for testing

*Part 3 of the Cloud Cost Controls for Benchmarking series*

> Resource monitors, 60-second auto-suspend, statement timeouts, and Snowflake Budgets for predictable benchmark credit spend.

**TL;DR**: Snowflake charges by compute credits (warehouse size times active seconds), making warehouse sizing and auto-suspend your primary levers. Resource monitors enforce hard credit limits (`SUSPEND` or `SUSPEND_IMMEDIATE`) on daily, weekly, or monthly schedules for virtual warehouses, while Snowflake Budgets add alerting for serverless features, cloud services, and storage.

*For series methodology, pricing scope, and cross-platform comparison, see the [series introduction](00-series-intro.md).*

---

## Why Snowflake benchmarks need cost controls

Snowflake's per-second billing and instant scaling feel forgiving until a benchmark runs longer than expected or sits idle between batches. Credits vary by edition, cloud provider, and region[^1], and hourly credit burn doubles with every step up in warehouse size:

| Warehouse Size | Credits/Hour | Illustrative Cost/Hour @ $2/credit |
| --- | --- | --- |
| X-Small | 1 | $2 |
| Small | 2 | $4 |
| Medium | 4 | $8 |
| Large | 8 | $16 |
| X-Large | 16 | $32 |
| 2X-Large | 32 | $64 |

One hour on an X-Large warehouse consumes 16 credits ($32 at an illustrative $2/credit rate). If `AUTO_SUSPEND` stays at the default 600 seconds (10 minutes), stepping away between query batches burns idle credits every time you pause.

**Specific challenges for benchmarking**:

- **Default auto-suspend delay**: The 10-minute default leaves warehouses billing long after a short power run finishes.
- **No hourly monitor granularity**: Resource monitors support `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, and `NEVER` reset periods, but not hourly caps, and they cover virtual warehouses rather than serverless features or storage.
- **Right-sizing trade-off**: An undersized warehouse spills to disk and runs longer, sometimes burning more total credits than a larger warehouse that finishes in a fraction of the time.

**Illustrative pricing context by edition** *(unverified third-party placeholders; confirm current on-demand credit rates against Snowflake's official Service Consumption Table and regional pricing page[^1] before budgeting or publishing)*:

| Edition | Illustrative On-Demand ($/credit) | Key Features |
| --- | --- | --- |
| Standard | ~$2.00 | Core features, 1-day Time Travel |
| Enterprise | ~$2.50 | 90-day Time Travel, multi-cluster warehouses |
| Business Critical | ~$3.00 | Enhanced security, customer-managed keys |

Exact per-credit prices vary by cloud provider (AWS, Azure, GCP), region, and contract terms[^1].

---

## What drives benchmark costs

Unlike BigQuery or Athena (which charge per TB scanned), Snowflake charges for virtual warehouse uptime.

### Warehouse size

Each size tier doubles compute capacity and hourly credit rate[^2]:

| Size | Credits/Hour | Relative to X-Small |
| --- | --- | --- |
| X-Small | 1 | 1x |
| Small | 2 | 2x |
| Medium | 4 | 4x |
| Large | 8 | 8x |
| X-Large | 16 | 16x |
| 2X-Large | 32 | 32x |
| 3X-Large | 64 | 64x |
| 4X-Large | 128 | 128x |

**Planning starting points for TPC-H**:

- SF1 (~1 GB): X-Small or Small
- SF10 (~10 GB): Small or Medium
- SF100 (~100 GB): Large or X-Large
- SF1000 (~1 TB): X-Large or larger

Test adjacent sizes on a short subset before running a full suite: faster completion on a larger warehouse often costs fewer total credits than a slower run that spills to remote storage.

### Auto-suspend behavior

Warehouses consume credits whenever running, even when idle:

- **Default**: 600 seconds (10 minutes)
- **Recommended benchmark setting**: 60 seconds (1 minute)[^4]
- **Disabled**: `0` or `NULL` (avoid for benchmark warehouses)

Each time a suspended warehouse resumes, Snowflake bills a **60-second minimum charge**[^2], then per second thereafter. For an X-Small warehouse at $2/credit, one resume minimum is about $0.033; for an X-Large at $32/hour, it is about $0.53. If your harness fires queries every 30 seconds, the warehouse stays warm anyway; if you pause for 5 minutes between batches, 60-second auto-suspend saves substantial credits.

### Storage and serverless services

Storage is billed separately from virtual warehouse credits (illustrative US AWS on-demand rate ~$23/TB/month; ~100 GB TPC-H SF100 is ~$2.30/month)[^1]. Storage, Snowpipe, serverless tasks, and cloud services overhead are not stopped by warehouse resource monitors.

---

## Layered cost controls

Mapping Snowflake onto the series three-layer model:

- **Layer 1 (Warehouse and query configuration)**: 60-second `AUTO_SUSPEND`, `INITIALLY_SUSPENDED = TRUE`, and `STATEMENT_TIMEOUT_IN_SECONDS` cut idle burn and stop stuck queries.
- **Layer 2 (Warehouse resource monitor + Snowflake Budgets)**: A warehouse-level monitor caps credits for your benchmark warehouse, while Snowflake Budgets alert on serverless, cloud services, and storage spend.
- **Layer 3 (Account-level resource monitor)**: A single account-wide resource monitor with `SUSPEND` acts as a hard circuit breaker across all warehouses.

---

## Warehouse-level controls

### Auto-suspend and statement timeout

Create a dedicated benchmark warehouse with aggressive suspend and timeout defaults[^4][^6]:

```sql
CREATE WAREHOUSE benchmark_wh
  WAREHOUSE_SIZE = 'MEDIUM'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE
  STATEMENT_TIMEOUT_IN_SECONDS = 1800;
```

Or tighten an existing warehouse:

```sql
ALTER WAREHOUSE benchmark_wh SET
  AUTO_SUSPEND = 60,
  AUTO_RESUME = TRUE,
  STATEMENT_TIMEOUT_IN_SECONDS = 1800;
```

- `INITIALLY_SUSPENDED = TRUE` avoids burning credits at creation time.
- `AUTO_SUSPEND = 60` suspends the warehouse 60 seconds after the last query finishes.
- `STATEMENT_TIMEOUT_IN_SECONDS = 1800` cancels any query still running after 30 minutes.

For interactive debugging sessions, set an even tighter session timeout and tag queries for post-run attribution:

```sql
ALTER SESSION SET STATEMENT_TIMEOUT_IN_SECONDS = 600;
ALTER SESSION SET QUERY_TAG = 'tpch-sf10-power-run';
```

Query `SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY` by `QUERY_TAG` afterward to inspect execution time and warehouse usage per run.

---

## Resource monitors and Snowflake Budgets

### Resource monitors (hard credit stops for warehouses)

Resource monitors enforce hard credit quotas on virtual warehouses[^3][^5].

**Important**: Once a monitor triggers `SUSPEND`, affected warehouses stop accepting queries until an `ACCOUNTADMIN` increases the credit quota, adjusts the trigger threshold, or waits for the reset schedule. Plan for that operational step if you do not hold `ACCOUNTADMIN`.

```sql
CREATE RESOURCE MONITOR benchmark_monitor
  WITH
    CREDIT_QUOTA = 100
    FREQUENCY = MONTHLY
    START_TIMESTAMP = IMMEDIATELY
    TRIGGERS
      ON 50 PERCENT DO NOTIFY
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;
```

**Trigger actions**:

| Action | Behavior |
| --- | --- |
| `NOTIFY` | Sends an alert to account admins. Does not stop warehouses. |
| `SUSPEND` | Lets running queries finish, then suspends warehouses and blocks new queries. |
| `SUSPEND_IMMEDIATE` | Cancels running queries immediately and suspends warehouses. |

For benchmarks, prefer `SUSPEND` over `SUSPEND_IMMEDIATE` so in-flight queries finish cleanly rather than corrupting timing results. Reserve `SUSPEND_IMMEDIATE` for emergency runaway caps (for example, `ON 110 PERCENT DO SUSPEND_IMMEDIATE`).

**Limits per monitor**: up to 5 `NOTIFY` triggers, 1 `SUSPEND` trigger, and 1 `SUSPEND_IMMEDIATE` trigger[^3].

**Frequency options**:

| Frequency | Reset schedule |
| --- | --- |
| `DAILY` | Midnight UTC every day |
| `WEEKLY` | Midnight UTC on the first day of the week |
| `MONTHLY` | Midnight UTC on the first day of the month |
| `YEARLY` | Midnight UTC on the first day of the year |
| `NEVER` | Never resets (cumulative lifetime cap) |

Use `DAILY` when running tightly bounded daily test budgets and `MONTHLY` for broader account backstops.

**Account-level vs. warehouse-level monitors**:

```sql
-- Warehouse-level early warning and per-warehouse cap
CREATE RESOURCE MONITOR wh_monitor
  WITH
    CREDIT_QUOTA = 50
    FREQUENCY = DAILY
    START_TIMESTAMP = IMMEDIATELY
    TRIGGERS
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;

ALTER WAREHOUSE benchmark_wh SET RESOURCE_MONITOR = wh_monitor;

-- Account-level circuit breaker (only one active account monitor allowed)
CREATE RESOURCE MONITOR account_monitor
  WITH
    CREDIT_QUOTA = 100
    FREQUENCY = MONTHLY
    START_TIMESTAMP = IMMEDIATELY
    TRIGGERS
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;

ALTER ACCOUNT SET RESOURCE_MONITOR = account_monitor;
```

If both a warehouse monitor and an account monitor are attached, whichever threshold hits first suspends the warehouse.

### Snowflake Budgets (covering serverless and storage)

Warehouse resource monitors do not track serverless features (Snowpipe, serverless tasks, automatic clustering, search optimization), cloud services overhead, or storage. **Snowflake Budgets**[^7] fill that visibility gap: you can set an account budget or custom budgets over specific databases, schemas, tables, and serverless services to receive email or webhook alerts when total credit consumption approaches a monthly target.

Note the boundary: **Snowflake Budgets alert only**; they do not suspend warehouses. Pair resource monitors (hard warehouse stop) with Snowflake Budgets (broader visibility across serverless and storage).

---

## How Snowflake compares to AWS and GCP

For the full five-platform comparison matrix, see the [series introduction](00-series-intro.md). Three Snowflake differences stand out:

1. **Compute-time billing**: You pay for active warehouse seconds rather than bytes scanned, so query tuning and warehouse sizing directly lower cost.
2. **Native hard stop at account scope**: Account resource monitors suspend all warehouses directly, without custom Pub/Sub functions or IAM workarounds.
3. **Separate serverless visibility**: Warehouse monitors do not cover serverless compute or storage, so enable Snowflake Budgets alongside them.

---

## Complete setup example

Putting all three layers together for a 100-credit/month benchmark budget with a 25-credit/day warehouse cap:

```sql
-- Layer 1: Dedicated benchmark warehouse
CREATE WAREHOUSE benchmark_wh
  WAREHOUSE_SIZE = 'MEDIUM'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE
  STATEMENT_TIMEOUT_IN_SECONDS = 1800;

-- Layer 2: Daily warehouse cap
CREATE RESOURCE MONITOR wh_daily_monitor
  WITH
    CREDIT_QUOTA = 25
    FREQUENCY = DAILY
    START_TIMESTAMP = IMMEDIATELY
    TRIGGERS
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;

ALTER WAREHOUSE benchmark_wh SET RESOURCE_MONITOR = wh_daily_monitor;

-- Layer 3: Monthly account backstop
CREATE RESOURCE MONITOR account_monitor
  WITH
    CREDIT_QUOTA = 100
    FREQUENCY = MONTHLY
    START_TIMESTAMP = IMMEDIATELY
    TRIGGERS
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;

ALTER ACCOUNT SET RESOURCE_MONITOR = account_monitor;
```

Preview your BenchBox benchmark configuration locally first, then run against Snowflake with explicit billable-platform acknowledgment:

```bash
benchbox run --platform snowflake --benchmark tpch --scale 1 --dry-run ./preview

benchbox run --platform snowflake --benchmark tpch --scale 1 \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

### Resulting protection

| Layer | Control | Limit | Action |
| --- | --- | --- | --- |
| 1 | Auto-suspend | 60 seconds idle | Warehouse suspends |
| 1 | Statement timeout | 30 minutes | Query canceled |
| 2 | Warehouse monitor | 25 credits/day | Email at 80%, suspend at 100% |
| 2 | Snowflake Budgets | Monthly target | Alerts for serverless + storage |
| 3 | Account monitor | 100 credits/month | All warehouses suspend at 100% |

---

## Limitations

**What resource monitors do not stop**:

- **Storage charges**: Billed per TB-month outside credit quotas.
- **Serverless compute**: Snowpipe, serverless tasks, and automatic clustering are outside warehouse monitors (monitor them via Snowflake Budgets).
- **Cloud services layer**: Billed when cloud services exceed 10% of daily warehouse credits.
- **Reader accounts**: Managed separately.

**Operational caveats**:

- Creating and attaching resource monitors requires `ACCOUNTADMIN`.
- Only one account-level resource monitor can be active at a time.
- Minimum monitor reset period is `DAILY`; there is no hourly reset window.

---

## Conclusions

Snowflake's credit model rewards right-sizing and aggressive idle suspension.

**Key takeaways**:

1. Set **`AUTO_SUSPEND = 60`** and **`INITIALLY_SUSPENDED = TRUE`** on every benchmark warehouse.
2. Combine a **warehouse resource monitor** (`DAILY` or `MONTHLY`) with an **account-level monitor** for native hard stops.
3. Enable **Snowflake Budgets** to watch serverless compute and storage that warehouse monitors do not stop.
4. Set **`STATEMENT_TIMEOUT_IN_SECONDS`** and **`QUERY_TAG`** so stuck queries abort and post-run attribution is clean.

**Planning ranges for TPC-H credit consumption** *(rough planning ranges based on warehouse size and typical runtimes, not measured benchmarks; actual consumption depends on query complexity, caching, and data layout)*:

| Scale Factor | Starting Warehouse Size | Power Run (est. credits) |
| --- | --- | --- |
| SF1 | X-Small | 0.05 to 0.3 |
| SF10 | Small / Medium | 0.3 to 1.5 |
| SF100 | Large / X-Large | 2 to 8 |
| SF1000 | X-Large / 2X-Large | 8 to 30 |

**Next in series**: [Databricks cost controls for benchmarking](04-databricks-cost-controls.md) covers cluster policies, Jobs Compute, and why informational-only budgets change your defense strategy.

---

## References

[^1]: [Snowflake Pricing](https://www.snowflake.com/en/pricing/), Snowflake. On-demand credit and storage pricing by edition, cloud provider, and region.

[^2]: [Understanding compute cost](https://docs.snowflake.com/en/user-guide/cost-understanding-compute), Snowflake Documentation. Warehouse sizes, credit rates, and 60-second resume minimum.

[^3]: [Working with resource monitors](https://docs.snowflake.com/en/user-guide/resource-monitors), Snowflake Documentation. `NOTIFY`, `SUSPEND`, and `SUSPEND_IMMEDIATE` triggers and reset frequencies.

[^4]: [Warehouse considerations](https://docs.snowflake.com/en/user-guide/warehouses-considerations), Snowflake Documentation. Auto-suspend configuration and caching trade-offs.

[^5]: [CREATE RESOURCE MONITOR](https://docs.snowflake.com/en/sql-reference/sql/create-resource-monitor), Snowflake Documentation. SQL syntax and frequency options.

[^6]: [Controlling cost](https://docs.snowflake.com/en/user-guide/cost-controlling-controls), Snowflake Documentation. Statement timeouts and warehouse guardrails.

[^7]: [Monitoring credit usage with Budgets](https://docs.snowflake.com/en/user-guide/budgets), Snowflake Documentation. Account and custom budgets for warehouses, serverless features, and storage.

---

*Questions or feedback? [Open an issue](https://github.com/BenchBox-dev/BenchBox/issues) or join the discussion.*
