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
  - resource-monitors
  - cost-management
  - benchmarking
  - sql
meta_description: "Snowflake benchmark cost controls: 60-second auto-suspend, statement timeouts, daily or monthly resource monitors, and Snowflake Budgets for serverless spend."
hold: "Time-sensitive Snowflake credit rates, edition pricing, and Budgets/resource monitor rules must be verified against official Snowflake documentation before 2027 publication."
---

# Snowflake credit controls for testing

*Part 3 of the Cloud Cost Controls for Benchmarking series*

> Resource monitors, 60-second auto-suspend, statement timeouts, and Snowflake Budgets for predictable benchmark credit spend.

**TL;DR**: Snowflake charges per active virtual warehouse second (60-second resume minimum), so warehouse size and 60-second auto-suspend are your first controls. Pair a daily warehouse resource monitor and a monthly account monitor (`SUSPEND`) with Snowflake Budgets so serverless features, cloud services, and storage do not go unwatched.

*For the three-layer model and cross-cloud matrix, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Can set session `STATEMENT_TIMEOUT_IN_SECONDS` and `QUERY_TAG`, and manage dedicated warehouses if granted `MODIFY`.
- **Account admin (Layers 2-3)**: Needs the `ACCOUNTADMIN` role to create resource monitors, attach them, raise exhausted quotas, and activate Snowflake Budgets.

---

## Calculate credit burn before sizing a warehouse

Snowflake bills active virtual warehouses per second, and hourly credit burn doubles at every size tier[^2]:

| Warehouse Size | Credits/Hour | Suggested TPC-H Starting Point |
| --- | ---: | --- |
| X-Small | 1 | SF 1 (~1 GB) |
| Small | 2 | SF 1 to SF 10 (~10 GB) |
| Medium | 4 | SF 10 |
| Large | 8 | SF 100 (~100 GB) |
| X-Large | 16 | SF 100 to SF 1000 (~1 TB) |
| 2X-Large | 32 | SF 1000+ |

Per-credit prices vary by Snowflake edition (Standard, Enterprise, Business Critical), cloud provider (AWS, Azure, GCP), and region; verify current rates in Snowflake's Service Consumption Table before setting dollar budgets[^1].

**Right-sizing**: An undersized warehouse spills to disk and can burn more total credits than a larger warehouse that finishes twice as fast. Test adjacent sizes on a short query subset before running a full power run (executing all benchmark queries once sequentially).

### Cut `AUTO_SUSPEND` from 600s to 60s

Warehouses default to 600 seconds (10 minutes) of idle time before suspending, burning credits after every short run. Lower `AUTO_SUSPEND` to 60 seconds[^4]. Each resume incurs a **60-second minimum charge**, then bills per second[^2]: continuous runs stay warm anyway, while 5-minute pauses stop paying idle compute.

---

## Create a guarded benchmark warehouse

Create a dedicated benchmark warehouse with 60-second suspend, suspended startup, and a 30-minute query timeout[^4][^6] (for an existing warehouse, apply the same fields with `ALTER WAREHOUSE`):

```sql
CREATE WAREHOUSE benchmark_wh
  WAREHOUSE_SIZE = 'MEDIUM'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE
  STATEMENT_TIMEOUT_IN_SECONDS = 1800;
```

During interactive debugging, tighten the session timeout and tag queries so `SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY` attributes every run cleanly:

```sql
ALTER SESSION SET STATEMENT_TIMEOUT_IN_SECONDS = 600;
ALTER SESSION SET QUERY_TAG = 'tpch-sf10-power-run';
```

---

## Enforce credit caps with monitors and Budgets

### Attach daily warehouse and monthly account monitors

Resource monitors enforce hard credit stops on virtual warehouses (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, or `NEVER`, resetting at midnight UTC; up to 5 `NOTIFY`, 1 `SUSPEND`, and 1 `SUSPEND_IMMEDIATE` triggers per monitor)[^3][^5].

- Prefer `SUSPEND` (lets in-flight queries finish cleanly before blocking new ones) over `SUSPEND_IMMEDIATE` (cancels running queries mid-flight, reserving it for emergency overage like `110 PERCENT`).
- **Notification gotcha**: `NOTIFY` emails only `ACCOUNTADMIN` users who opted into alerts unless you list recipients explicitly with `NOTIFY_USERS = ('BENCHMARK_ADMIN')`.
- Once `SUSPEND` fires, the warehouse rejects queries until `ACCOUNTADMIN` raises the quota or the schedule resets.

Apply a 25-credit/day warehouse cap and a 100-credit/month account circuit breaker (whichever hits first suspends the warehouse; only one active account monitor is allowed):

```sql
CREATE RESOURCE MONITOR wh_daily_monitor
  WITH
    CREDIT_QUOTA = 25
    FREQUENCY = DAILY
    START_TIMESTAMP = IMMEDIATELY
    NOTIFY_USERS = ('BENCHMARK_ADMIN')
    TRIGGERS
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;

ALTER WAREHOUSE benchmark_wh SET RESOURCE_MONITOR = wh_daily_monitor;

CREATE RESOURCE MONITOR account_monitor
  WITH
    CREDIT_QUOTA = 100
    FREQUENCY = MONTHLY
    START_TIMESTAMP = IMMEDIATELY
    NOTIFY_USERS = ('BENCHMARK_ADMIN')
    TRIGGERS
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;

ALTER ACCOUNT SET RESOURCE_MONITOR = account_monitor;
```

### Enable Snowflake Budgets for serverless and storage alerts

Resource monitors track virtual warehouses only; they miss storage (~$23/TB-month illustrative US AWS on-demand[^1]), serverless background features (such as Snowpipe ingestion and automatic clustering), and cloud services layer overhead (metadata and query compilation billed above 10% of daily warehouse credits). Activate the account root budget to alert on total credit consumption[^7]:

```sql
USE ROLE ACCOUNTADMIN;
CALL SNOWFLAKE.LOCAL.ACCOUNT_ROOT_BUDGET!ACTIVATE();
CALL SNOWFLAKE.LOCAL.ACCOUNT_ROOT_BUDGET!SET_SPENDING_LIMIT(100);
```

Snowflake Budgets send alerts only; resource monitors perform the hard stop. Enable both so serverless features and storage do not go unwatched.

---

## Run BenchBox against your guarded Snowflake warehouse

Preview locally, then target `BENCHMARK_WH` explicitly in BenchBox:

```bash
benchbox run --platform snowflake --benchmark tpch --scale 1 \
    --platform-option warehouse=BENCHMARK_WH --dry-run ./preview

benchbox run --platform snowflake --benchmark tpch --scale 1 \
    --platform-option warehouse=BENCHMARK_WH \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

---

## Watch the charges resource monitors cannot stop

- **Storage, serverless background features, cloud services overhead (>10% of daily warehouse credits), and Reader accounts (shared external read-only accounts)** are excluded from warehouse resource monitors.
- **No hourly reset**: The shortest monitor period is `DAILY`, and monitor creation/recovery requires `ACCOUNTADMIN`.

---

## Follow this Snowflake pre-flight checklist

- Confirm `AUTO_SUSPEND = 60`, `INITIALLY_SUSPENDED = TRUE`, and `STATEMENT_TIMEOUT_IN_SECONDS` on `benchmark_wh`.
- Attach both a `DAILY` warehouse monitor (with `NOTIFY_USERS`) and a `MONTHLY` account monitor, and activate Snowflake Budgets.
- Preview with `--dry-run ./preview` and pass `--platform-option warehouse=BENCHMARK_WH`.

**Next in series**: [Databricks cost controls for benchmarking](04-databricks-cost-controls.md) covers cluster policies, Jobs Compute, and handling dual billing where budgets only alert.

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
