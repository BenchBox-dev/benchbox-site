# Post outline: BenchBox in action, did the database drop the weaker filter?

**Published:** [blog/2026-12-24-did-the-database-drop-the-weaker-where-filter.md](../../../blog/2026-12-24-did-the-database-drop-the-weaker-where-filter.md)
**Audience:** Data engineers debugging dashboard SQL or checking an engine upgrade.
**Format:** BenchBox in Action, post 9. A short walkthrough with one command.
**Thesis:** Matching counts, simpler filters and avoided scans are three different observations.

## Outline

1. Open with two dashboard controls that both impose a lower bound. Credit Phil Eaton's [article in The Consensus](https://theconsensus.dev/p/2026/12/13/databases-dont-simplify-where-filters.html) for the question. His introduction shows that databases differ on simple redundant filters.
2. Put each generated filter beside a simpler reference. Run both pairs on DuckDB with plan capture, analysis and increasing widths.
3. Read the counts, submitted forms, remaining predicates and scan counters. Contrast a dropped comparison with a scan DuckDB avoided entirely.
4. Investigate a slower dashboard. More bounds can leave the same scan and still increase the challenge-to-reference runtime ratio. Give the scale, hardware, sample size (two ABBA rounds, four measured samples per form), and separate post-run analyzed profiling step (do not subtract analyzed planner/optimizer timings from timed medians).
5. End with an upgrade check: save the bundle and look for a scan that reappears even when the answer stays the same.

## Evidence

Use the measurements in [the worked guide](https://github.com/BenchBox-dev/benchbox-site/blob/04d0f00156b251bbc4af3dd686b2487afece7d5f/docs/benchmarks/where-simplification.md) and the run's client host metadata. Keep the examples specific to DuckDB 2.0.1. Do not infer an engine ranking or a cause from the timings.
