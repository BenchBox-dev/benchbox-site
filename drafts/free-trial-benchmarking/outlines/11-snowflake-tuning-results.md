---
title: "Does tuning pay off on Snowflake? Four tuned-vs-untuned benchmarks on a free trial"
series: free-trial-benchmarking
post_number: 11
status: OUTLINED
date: TBD
tags: [benchmarking, benchbox, snowflake, tuning, clustering, constraints, tpc-h, tpc-ds, methodology]
slug: free-trial-benchmarking-snowflake-tuning-results
meta_description: "We ran TPC-H and TPC-DS on tuned and untuned Snowflake tables during a free trial. Tuning made no detectable difference on TPC-H, and TPC-DS at SF100 took about 24% less time."
---

# Outline: Does tuning pay off on Snowflake?

Companion to "Free trial benchmarking: Snowflake" ([Draft](../drafts/01-snowflake.md)).
That post covers setup; this one reports results.

**Evidence:** the recorded findings and per-query JSON are in the BenchBox
repository under
[`_project/analysis/snowflake-trial-exit/`](https://github.com/BenchBox-dev/BenchBox/blob/cb611b0ca0/_project/analysis/snowflake-trial-exit/findings.md).

**Type:** benchmark results with methodology

## Thesis

We tuned Snowflake tables with primary keys, foreign keys and clustering keys,
and ran TPC-H and TPC-DS against untuned copies of the same data. On TPC-H,
tuning made no detectable difference. On TPC-DS at SF100, tuned runs took about
24% less time.

## TL;DR

- TPC-H at SF10 and SF100: no detectable effect (ratios 0.979 and 0.914).
- TPC-DS SF100: a clear benefit. Ratio 0.761, 95% CI 0.730–0.793. 94 of 103
  queries ran faster.
- TPC-DS SF10: no detectable effect (0.925, CI 0.898–0.958). The ratio leans
  the same way as SF100, but the upper bound misses our threshold, and the
  difference is within the variation between runs of the same arm (0.90–1.06).
- Cost: about 15 warehouse credits from the first smoke test to the last run.
  All work on the trial account used about 71 (estimated).

## 1. The question

- What "tuning" means in BenchBox: tuning templates that declare constraints
  and clustering keys.
- Why Snowflake makes this interesting. Constraints are informational, not
  enforced. Clustering is maintained automatically and bills credits.
- Our hypothesis going in, and why most people assume the effect is "small to
  none".

## 2. Method (the credibility section)

- **Configurations**
  - Untuned: no constraints, no clustering.
  - Tuned TPC-H: PK, FK, UNIQUE, CHECK and clustering.
  - Tuned TPC-DS: PK, FK and clustering. The tuned templates dropped
    UNIQUE/CHECK between the TPC-H and TPC-DS runs, so state that difference
    plainly.
  - Clustering keys are on fact tables only, and the keys are declared without
    RELY. The findings treat clustering as the tuned mechanism in every cell.
- **Same data for both:** identical generated data loaded into two databases,
  using canonical dsdgen v4.0.0 and dbgen data.
- **Settle step:** wait until automatic clustering reports a stable depth
  before measuring: three polls, 10 minutes apart, within 5%. The tables were
  already well clustered after the load (LINEITEM depth 1.0), so this took about
  20 minutes and used no clustering credits.
- **Run order:** six interleaved power runs, U,T,T,U,U,T, each with one warm-up
  and three measured passes, to spread out drift and cache effects. The
  warehouse was suspended before each run.
- **Reuse check:** every measured run reused the loaded database with zero
  data loading. Show the statement-history check that proves no DROP, TRUNCATE
  or COPY happened.
- **Statistics:** for each query, the mean of the measured passes in a run, then
  the median of those means per arm, then the geometric mean of
  tuned ÷ untuned, with a bootstrap 95% CI (4,000 resamples over queries).
  - Verdict rule, fixed before the runs: the upper bound must be below 0.95 to
    count as a benefit.
  - Same-arm noise check: compare untuned runs with each other, and tuned runs
    with each other.
- **Warehouse:** X-Small, with the result cache disabled.
- **Snowflake edition:** [confirm from the run bundles].
- **Gives readers the commands to reproduce it:** `benchbox run …` for the
  load, tuned and untuned.

## 3. Results

- **Headline table:** the four cells, with ratio, CI, queries faster, verdict
  and credits.

  | Cell | Ratio (tuned ÷ untuned) | 95% CI | Queries faster | Verdict |
  |---|---|---|---|---|
  | TPC-H SF10 | 0.979 | 0.919–1.043 | 11 of 22 | No detectable effect |
  | TPC-H SF100 | 0.914 | 0.834–0.996 | 14 of 22 | No detectable effect |
  | TPC-DS SF10 | 0.925 | 0.898–0.958 | 80 of 103 | No detectable effect |
  | TPC-DS SF100 | 0.761 | 0.730–0.793 | 94 of 103 | Benefit |

- **Chart 1:** a forest plot of the four ratios with their CIs and the 0.95
  line.
- **Chart 2, TPC-DS SF100 per-query ratios, sorted:**
  - Biggest wins: Q70 0.40 (3.4 s → 1.4 s), Q68 0.49, Q64 0.50
    (6.9 s → 3.4 s), Q19 0.51.
  - Regressions: Q40 1.24, Q20 1.17, Q15 1.10.
- **Total power-run time:** SF100 310 s untuned → 235 s tuned; SF10 157 s → 148 s.

## 4. Why TPC-DS benefits and TPC-H doesn't (analysis)

- **Data layout:** TPC-DS is a star schema with many dimension joins, while
  TPC-H has fewer, larger joins.
  - Hypothesis: clustering on fact-table date keys lets Snowflake skip
    micro-partitions.
  - What we'd need to confirm it: partitions scanned, from query profiles.
- **Scale may matter:** only SF100 shows a detectable effect (0.761). The SF10
  ratio (0.925) is within run-to-run variation, so two scales do not establish a
  trend.
  - Hypothesis: there are more micro-partitions to skip at larger scale.
- **Snowflake's join elimination with RELY constraints:** it should not apply,
  because the keys were declared without RELY. Mark it as unverified, since no
  query profile was checked.
- **The SF10 outliers:** Q24b at 2.7×, Q25 at 1.31 and Q23b at 1.29 are worth
  a profile before we explain them.

## 5. What it cost

- Cost of the tuned load versus the untuned load. At TPC-DS SF100, the tuned
  load took 2041 s against 1237 s untuned. [No source found in the recorded
  findings: confirm from the load results, or leave it out.]
- Clustering cost: 0 credits measured in every cell.
  - Caveat: the tables were loaded well clustered and stayed that way. The runs
    measure clustering keys at load time, not long-term reclustering, which a
    table that changes would keep paying for.
- Total credits: about 15 warehouse credits for these runs, out of about 71 for
  all work on the trial account. Frame it as "a free trial is enough to answer
  this question".

## 6. What went wrong along the way (the honest-engineering section)

- **Bug: tuned database never reused.** A tuning-validation bug meant the
  tuned database was never reused. Every run would have silently reloaded the
  data, which invalidates a measurement. How we caught it: a zero-data-loading
  rule, plus checking statement history.
- **TPC-DS row-count expectations were wrong.**
  - Customer rows grow more slowly than the scale factor.
  - The `reason` table has 75 rows in dsdgen v4.0.0. The specification's own
    table lists 35 at SF1, and clause 3.4.2 says the generator prevails.
  - This is a short detour that readers running TPC-DS will value.
- **Lesson:** validate your benchmark harness before you trust a delta.

## 7. Takeaways for practitioners

- On Snowflake, try clustering keys on the fact tables of a star schema at
  scale. Measure before you bother on schemas like TPC-H.
- Do not credit the constraints. These runs did not test them separately, and
  Snowflake does not enforce them.
- Wait for clustering to settle before measuring.
- Interleave runs and report CIs. Single runs would have hidden or exaggerated
  these effects.

## 8. Limitations

- One warehouse size, one region, power test only (no throughput test), a
  single trial account.
- Different constraint sets between TPC-H and TPC-DS.
- No query-profile evidence yet for why TPC-DS improves.

## 9. Reproduce it / what's next

- Links to the result bundles and analysis JSON in the Results Explorer.
- Next steps: throughput tests, query profiles for the top 5 winners, and the
  same experiment on other platforms in the free-trial series.

## Before drafting

1. Confirm the Snowflake edition, and find a source for the two load times.
2. Find the published bundles for the measured runs and link to them.
3. Decide whether section 4 needs query-profile evidence before publishing.
   Without it, that section has to stay as a hypothesis.
