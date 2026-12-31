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

Snowflake charges per active virtual warehouse second, with a 60-second minimum charge on every resume. Short auto-suspend and resource monitors stop runaway warehouses before a budget email arrives.

**TL;DR**: Lower `AUTO_SUSPEND` from 600s to 60s, set statement timeouts, attach warehouse and account resource monitors (`SUSPEND`), use Snowflake Budgets to track supported credit consumption and notify an owner, and track storage charges separately.

*For the three-layer model and cross-cloud table, see the [series introduction](00-series-intro.md).*

**Permissions split**:
- **Solo developer (Layer 1)**: Can set session `STATEMENT_TIMEOUT_IN_SECONDS` and `QUERY_TAG`, and manage dedicated warehouses if granted `MODIFY`.
- **Account admin (Layers 2-3)**: Needs `ACCOUNTADMIN` to create resource monitors, attach them, raise exhausted quotas, and activate Snowflake Budgets.

---

## Calculate credit burn before sizing a warehouse

Snowflake bills active virtual warehouses per second, and hourly credit burn doubles at every size tier[^2]:

| Warehouse Size | Credits/Hour |
| --- | ---: |
| X-Small | 1 |
| Small | 2 |
| Medium | 4 |
| Large | 8 |
| X-Large | 16 |
| 2X-Large | 32 |

Per-credit prices vary by Snowflake edition (Standard, Enterprise, Business Critical), cloud provider, and region; confirm current rates in Snowflake's Service Consumption Table before setting dollar budgets[^1].

BenchBox runs **one warm-up pass and three measured iterations by default** (up to 88 query executions for TPC-H). Test adjacent warehouse sizes on a short query subset first: an undersized warehouse that spills to disk can burn more total credits than a larger warehouse that finishes twice as fast.

### Distinguish `AUTO_SUSPEND = 60` from the 60-second resume minimum

Warehouses default to 600 seconds (10 minutes) of idle time before suspending. Lowering `AUTO_SUSPEND` to 60 seconds cuts idle burn between runs[^4]. Separately, Snowflake charges a **60-second minimum** each time a suspended warehouse resumes, then bills per second[^2]. Continuous benchmark sweeps stay warm anyway, while 5-minute pauses stop paying idle compute.

---

## Create a guarded benchmark warehouse

Create a dedicated benchmark warehouse with 60-second auto-suspend, suspended startup, and a 30-minute statement timeout[^4][^6]:

```sql
CREATE WAREHOUSE benchmark_wh
  WAREHOUSE_SIZE = 'MEDIUM'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE
  STATEMENT_TIMEOUT_IN_SECONDS = 1800;
```

During interactive debugging, tighten the session timeout and tag queries so `SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY` attributes every run:

```sql
ALTER SESSION SET STATEMENT_TIMEOUT_IN_SECONDS = 600;
ALTER SESSION SET QUERY_TAG = 'tpch-sf10-power-run';
```

---

## Choose which warehouses to suspend

### Attach daily warehouse and monthly account monitors

Resource monitors enforce hard stops on virtual warehouses (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, or `NEVER`, resetting at midnight UTC; up to 5 `NOTIFY`, 1 `SUSPEND`, and 1 `SUSPEND_IMMEDIATE` trigger per monitor)[^3][^5].

- Prefer `SUSPEND` (lets in-flight queries finish before blocking new ones) over `SUSPEND_IMMEDIATE` (cancels running queries mid-flight; reserve for emergency ceilings like `110 PERCENT`).
- **Account-monitor restriction**: Snowflake allows `NOTIFY_USERS` **only on warehouse-level monitors**, using Snowflake user identifiers whose email addresses are verified; an account-level monitor must leave `NOTIFY_USERS` unset (it notifies `ACCOUNTADMIN` users who opted into alerts)[^5].
- **Account-monitor blast radius**: Assigning an account monitor suspends **every** user warehouse on the account when the quota hits 100%, not just `benchmark_wh`.

Switch to `ACCOUNTADMIN` before creating and attaching monitors:

```sql
USE ROLE ACCOUNTADMIN;

CREATE RESOURCE MONITOR wh_daily_monitor
  WITH
    CREDIT_QUOTA = 25
    FREQUENCY = DAILY
    START_TIMESTAMP = IMMEDIATELY
    NOTIFY_USERS = (BENCHMARK_ADMIN)
    TRIGGERS
      ON 80 PERCENT DO NOTIFY
      ON 100 PERCENT DO SUSPEND;

ALTER WAREHOUSE benchmark_wh SET RESOURCE_MONITOR = wh_daily_monitor;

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

Once `SUSPEND` fires, the affected warehouse rejects new queries until `ACCOUNTADMIN` raises the quota or the schedule resets.

### Enable Snowflake Budgets with explicit notifications

Resource monitors count warehouse credits and warehouse-associated cloud services credits (before the 10% daily cloud-services adjustment), but they cannot suspend serverless features (such as Snowpipe or automatic clustering) or Reader accounts[^3]. Snowflake Budgets track supported **credit consumption** across warehouses and serverless features; track storage charges (~$23/TB-month illustrative US AWS on-demand[^1]) separately. Create (or reuse) an email notification integration with verified recipients before activating the account root budget and calling `SET_EMAIL_NOTIFICATIONS` (activating and setting a limit alone does not send emails)[^7]:

```sql
USE ROLE ACCOUNTADMIN;

CREATE NOTIFICATION INTEGRATION IF NOT EXISTS benchbox_email_int
  TYPE = EMAIL
  ENABLED = TRUE
  ALLOWED_RECIPIENTS = ('you@example.com');

CALL SNOWFLAKE.LOCAL.ACCOUNT_ROOT_BUDGET!ACTIVATE();
CALL SNOWFLAKE.LOCAL.ACCOUNT_ROOT_BUDGET!SET_SPENDING_LIMIT(100);
CALL SNOWFLAKE.LOCAL.ACCOUNT_ROOT_BUDGET!SET_EMAIL_NOTIFICATIONS(
  'benchbox_email_int',
  'you@example.com'
);
```

Default Snowflake Budgets notify only (optional custom actions can invoke stored procedures when configured); resource monitors remain the native warehouse hard stop. Note also that the shortest monitor reset period is `DAILY` (no hourly reset).

---

## Run BenchBox against your guarded Snowflake warehouse

Preview locally, then target `BENCHMARK_WH` with `--platform-option compute_resource=BENCHMARK_WH`:

```bash
benchbox run --platform snowflake --benchmark tpch --scale 1 \
    --platform-option compute_resource=BENCHMARK_WH --dry-run ./preview

benchbox run --platform snowflake --benchmark tpch --scale 1 \
    --platform-option compute_resource=BENCHMARK_WH \
    --phases load,power --non-interactive --acknowledge-billable-platform
```

**Next in series**: [Databricks cost controls for benchmarking](04-databricks-cost-controls.md) covers SQL warehouse caps, classic cluster policies, and dual billing where budgets only alert.

---

## References

[^1]: [Snowflake Pricing](https://www.snowflake.com/en/pricing/), Snowflake. On-demand credit and storage pricing by edition, cloud provider, and region.
[^2]: [Understanding compute cost](https://docs.snowflake.com/en/user-guide/cost-understanding-compute), Snowflake Documentation. Warehouse sizes, credit rates, and 60-second resume minimum.
[^3]: [Working with resource monitors](https://docs.snowflake.com/en/user-guide/resource-monitors), Snowflake Documentation. `NOTIFY`, `SUSPEND`, and `SUSPEND_IMMEDIATE` triggers, cloud services credit counting, and reset frequencies.
[^4]: [Warehouse considerations](https://docs.snowflake.com/en/user-guide/warehouses-considerations), Snowflake Documentation. Auto-suspend configuration and caching trade-offs.
[^5]: [CREATE RESOURCE MONITOR](https://docs.snowflake.com/en/sql-reference/sql/create-resource-monitor), Snowflake Documentation. `NOTIFY_USERS` must be null for account-level assignment.
[^6]: [Controlling cost](https://docs.snowflake.com/en/user-guide/cost-controlling-controls), Snowflake Documentation. Statement timeouts and warehouse guardrails.
[^7]: [Monitoring credit usage with Budgets](https://docs.snowflake.com/en/user-guide/budgets), Snowflake Documentation. Activating account budgets and configuring notification integrations.
