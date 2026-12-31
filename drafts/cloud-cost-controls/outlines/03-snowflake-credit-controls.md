# Companion Outline: Snowflake credit controls for testing (Post #3)

**Maintained draft:** [`../drafts/03-snowflake-credit-controls.md`](../drafts/03-snowflake-credit-controls.md)
**Status:** Held pending live Snowflake credit rate and Budgets/resource monitor verification before 2027 publication.

**Scope and pre-publication gates:**

- Cover virtual warehouse sizing, `AUTO_SUSPEND = 60` vs the 60-second minimum resume charge, statement timeouts, daily warehouse resource monitors (`NOTIFY_USERS` allowed here) vs monthly account resource monitors (`NOTIFY_USERS` must be null; suspends all user warehouses), and Snowflake Budgets with explicit `SET_EMAIL_NOTIFICATIONS`.
- Keep BenchBox CLI aligned with `release-pin/doc-contracts.json`: pass `--platform-option compute_resource=BENCHMARK_WH` (never removed `warehouse=`).
- Verify live Snowflake Service Consumption Table rates and Budgets SQL signatures before lifting `hold:`.
