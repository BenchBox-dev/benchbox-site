# Polars version matrix: the quiet-host runs, 2026-12-04 to 2026-12-06

These runs replace `polars-2-version-matrix-run-2026-11-20.md` as the source
of every timing and memory figure in the post. All 106 completed runs are
published in the BenchBox corpus (BenchBox-dev/benchbox #4814, #4851, #4871,
#4877 and #4896, mirrored to `published-results` by #4849, #4868, #4875, #4895
and #4916). The deployed Results Explorer serves all of them, including the
four TPC-DS runs: 2.0.0 default ranks 3 of 7 from three runs and 2.0.0
streaming ranked 2 of 7 from one run when published, both in the TPC-DS scale factor 10
power-only lane. The 2026-11-20 run was never published.

## What changed from the 2026-11-20 run

- Memory is limited by the physical footprint of the run's process tree
  (11 GiB, stopped while running), not by resident set size after the run.
  Footprint includes compressed pages, so the same work reads higher.
- Each invocation measures three iterations and times the third.
- SSB with ClickBench, TPC-H and TPC-DS ran as three separate matrices with
  other heavy work on the machine paused.
- ClickBench query 43 is paginated (`LIMIT 10 OFFSET 1000`), so ClickBench
  ranks in its own cohort.

## Sources

| ID | Source | What it supports |
|---|---|---|
| R32 | Core `_project/analysis/polars-version-matrix/findings.md`, `methodology.md` and the analyzer outputs in `ssb-clickbench/`, `tpch/` and `tpcds/` | Every cell, comparison and limit below. |
| R33 | Run manifests under `~/Developer/benchmark_runs/`: `polars-version-matrix-ssb-clickbench-20261204-quiet` (78 records), `polars-version-matrix-tpch-20261204-quiet` (39) and `polars-version-matrix-tpcds-20261205-quiet` (39) | Per-run outcomes, exit codes, peak footprint, swap and elapsed time. |
| R34 | Core `results-data/bundles/polars-version-matrix/` (106 runs, published) | The result ids in the last table; the Results Explorer charts. |

## Figures for the post

Medians of three runs, seconds, from R32. A is the default engine, B
in-memory, C streaming.

| Comparison | TPC-H | SSB | ClickBench | TPC-DS |
|---|---|---|---|---|
| 1.44.2 A | not reported | 7.40 | 4.53 | not reported |
| 1.44.2 C | 7.99 | 4.30 | 2.59 | not reported |
| 2.0.0 A | 6.61 | 3.81 | 2.37 | 39.35 |
| 2.1.0 A | 5.81 | 3.60 | 2.19 | not reported |
| 2.0.0 A vs 1.44.2 A | | -48.5% (1.94x) | -47.7% (1.91x) | |
| 2.1.0 A vs 1.44.2 A | | -51.3% (2.05x) | -51.7% (2.07x) | |
| 1.44.2 C vs 1.44.2 A (computed) | | -41.9% | -42.8% | |
| 2.0.0 C vs 1.44.2 C | -12.6% | -12.3% | -12.3% | |
| 2.1.0 C vs 1.44.2 C | -25.7% | -14.9% | -17.2% | |
| 2.0.0 B vs 1.44.2 A | | not reported | +11.2% | |
| 2.1.0 B vs 1.44.2 A | | +19.5% | -0.0% | |
| 2.1.0 A vs 2.0.0 A (computed) | -12.2% | -5.3% | -7.7% | |

The default-engine and streaming comparisons are candidate movers except
2.0.0 C against 1.44.2 C on TPC-H, whose ranges overlap. No in-memory
comparison is. 2.1.0 A against 2.0.0 A is a candidate mover on TPC-H only.

1.44.2 A on TPC-H is not reported because one of its three runs grew swap by
1.13 GiB, past the 1 GiB limit. Its other two runs are published.

Missing results (manifest and analysis): TPC-H has no default-engine result
for 1.31.0, 1.35.2 or 1.40.1 (every run stopped at the 11 GiB footprint
limit) and no in-memory result for 2.0.0 (the same). SSB 1.35.2 default (round
2, swap 1.06 GiB) and SSB 2.0.0 in-memory (round 3, swap 1.24 GiB) each have
one run past the swap limit, so their chart points are two-run medians.

## Peak memory (R33)

Largest peak footprint of the completed runs, GiB.

| Benchmark | 1.44.2 A | 1.44.2 C | 2.0.0 A | 2.1.0 A |
|---|---|---|---|---|
| TPC-H | 10.84 | 3.90 | 5.49 | 4.56 |
| SSB | 6.43 | 1.24 | 2.26 | 2.33 |
| ClickBench | 3.13 | 2.07 | 2.26 | 2.18 |

Across every configuration with three completed runs, the peak footprint
varied by at most 1.1 GiB between runs (median 0.33 GiB).

## TPC-DS run by run (R33)

| Version | Engine | Outcomes | Peak footprint (GiB) | Swap growth (GiB) | Elapsed |
|---|---|---|---|---|---|
| 1.44.2 | default | stopped at the memory limit in every run | 11.0 to 13.1 | 0.0 to 5.3 | 24 to 39 s |
| 1.44.2 | streaming | stopped by the swap guard once, past the 1 GiB swap limit twice | 7.6 to 7.8 | 2.6 to 6.9 | 154 to 270 s |
| 2.0.0 | default | completed in every run | 7.3 to 7.7 | 0.1 to 0.7 | 157 to 164 s |
| 2.1.0 | default | stopped twice by the host before a result (round 1), stopped at the memory limit in rounds 2 and 3 | 11.8 to 11.9 | 1.2 to 2.0 | 16 and 17 s |
| 2.0.0 | streaming | one completed; one past the 1 GiB swap limit (exit 0); one stopped by the runner (exit -9) | 7.0 to 7.4 | 0.5 to 7.1 | 150 to 210 s |

Outcomes across all 39 TPC-DS runs (manifest): 4 completed (2.0.0 default
three, 2.0.0 streaming one), 27 `resource-policy-exceeded`, 4
`execution-failure` (1.31.0 streaming three, exit 138 or 139; one 2.1.0
in-memory, exit 143) and 4 `stopped-outside-runner` (1.31.0, 1.40.1, 2.1.0
default and 2.0.0 in-memory, one each). TPC-DS has no version chart.

No TPC-DS run wrote to disk. The runner's 11 GiB limit is below the 80% of
memory at which Polars starts to spill on this machine, so these runs do not
test spilling.

Query 4 on its own (R27 to R31) is unchanged: it is a separate test, not part
of these runs.

## Result ids (R34)

Every figure the post cites, from the deployed site-inputs bundle (core run 48448458268). Ids are full result ids; the three ids of a point are its runs.

| Benchmark | Engine | Version | Runs | Result ids |
|---|---|---|---|---|
| ssb | default | 1.31.0 | 3 | `ssb-polars-sf10.0-20261204-36e7daba`, `ssb-polars-sf10.0-20261204-7a0e310a`, `ssb-polars-sf10.0-20261204-f63a1c74` |
| ssb | default | 1.35.2 | 2 | `ssb-polars-sf10.0-20261204-7f08482b`, `ssb-polars-sf10.0-20261204-8b5e7a18` |
| ssb | default | 1.40.1 | 3 | `ssb-polars-sf10.0-20261204-1d40c2c7`, `ssb-polars-sf10.0-20261204-548e7c71`, `ssb-polars-sf10.0-20261204-6c798950` |
| ssb | default | 1.44.2 | 3 | `ssb-polars-sf10.0-20261204-22cf0fb8`, `ssb-polars-sf10.0-20261204-dc6915aa`, `ssb-polars-sf10.0-20261204-de02f6a2` |
| ssb | default | 2.0.0 | 3 | `ssb-polars-sf10.0-20261204-680c27c2`, `ssb-polars-sf10.0-20261204-993127da`, `ssb-polars-sf10.0-20261204-b4aa2842` |
| ssb | default | 2.1.0 | 3 | `ssb-polars-sf10.0-20261204-71acbc29`, `ssb-polars-sf10.0-20261204-79a41622`, `ssb-polars-sf10.0-20261204-d8e8f45e` |
| ssb | in-memory | 2.0.0 | 2 | `ssb-polars-sf10.0-20261204-543e27d8`, `ssb-polars-sf10.0-20261204-cfb0138c` |
| ssb | in-memory | 2.1.0 | 3 | `ssb-polars-sf10.0-20261204-146cd71f`, `ssb-polars-sf10.0-20261204-4f343694`, `ssb-polars-sf10.0-20261204-89f4281e` |
| ssb | streaming | 1.31.0 | 3 | `ssb-polars-sf10.0-20261204-044f8653`, `ssb-polars-sf10.0-20261204-94255487`, `ssb-polars-sf10.0-20261204-a9c39b2f` |
| ssb | streaming | 1.40.1 | 3 | `ssb-polars-sf10.0-20261204-41ee6073`, `ssb-polars-sf10.0-20261204-b18e0a4e`, `ssb-polars-sf10.0-20261204-f3e0f1a2` |
| ssb | streaming | 1.44.2 | 3 | `ssb-polars-sf10.0-20261204-28ea589f`, `ssb-polars-sf10.0-20261204-69ac0fa3`, `ssb-polars-sf10.0-20261204-d37348df` |
| ssb | streaming | 2.0.0 | 3 | `ssb-polars-sf10.0-20261204-1ef1508f`, `ssb-polars-sf10.0-20261204-340ac467`, `ssb-polars-sf10.0-20261204-caf4066e` |
| ssb | streaming | 2.1.0 | 3 | `ssb-polars-sf10.0-20261204-83f344e9`, `ssb-polars-sf10.0-20261204-b38d299a`, `ssb-polars-sf10.0-20261204-d8653445` |
| clickbench | default | 1.31.0 | 3 | `clickbench-polars-sf10.0-20261204-0d97800e`, `clickbench-polars-sf10.0-20261204-2568d9d4`, `clickbench-polars-sf10.0-20261204-6a3fcec0` |
| clickbench | default | 1.35.2 | 3 | `clickbench-polars-sf10.0-20261204-a6138751`, `clickbench-polars-sf10.0-20261204-c047a867`, `clickbench-polars-sf10.0-20261204-d16c01a4` |
| clickbench | default | 1.40.1 | 3 | `clickbench-polars-sf10.0-20261204-3c8f5693`, `clickbench-polars-sf10.0-20261204-8b071a37`, `clickbench-polars-sf10.0-20261204-a9e90a7e` |
| clickbench | default | 1.44.2 | 3 | `clickbench-polars-sf10.0-20261204-364d6cd1`, `clickbench-polars-sf10.0-20261204-6bfda2d5`, `clickbench-polars-sf10.0-20261204-7ba37404` |
| clickbench | default | 2.0.0 | 3 | `clickbench-polars-sf10.0-20261204-888aee1a`, `clickbench-polars-sf10.0-20261204-aa75d45d`, `clickbench-polars-sf10.0-20261204-c31cebae` |
| clickbench | default | 2.1.0 | 3 | `clickbench-polars-sf10.0-20261204-34e58863`, `clickbench-polars-sf10.0-20261204-48bcc471`, `clickbench-polars-sf10.0-20261204-858d8305` |
| clickbench | in-memory | 2.0.0 | 3 | `clickbench-polars-sf10.0-20261204-30acfeea`, `clickbench-polars-sf10.0-20261204-32681c0b`, `clickbench-polars-sf10.0-20261204-50a6ebb6` |
| clickbench | in-memory | 2.1.0 | 3 | `clickbench-polars-sf10.0-20261204-80bc0792`, `clickbench-polars-sf10.0-20261204-b3a9efaa`, `clickbench-polars-sf10.0-20261204-e4073219` |
| clickbench | streaming | 1.31.0 | 3 | `clickbench-polars-sf10.0-20261204-160e9e3d`, `clickbench-polars-sf10.0-20261204-e473cb70`, `clickbench-polars-sf10.0-20261204-fbefb827` |
| clickbench | streaming | 1.40.1 | 3 | `clickbench-polars-sf10.0-20261204-5cbdfe59`, `clickbench-polars-sf10.0-20261204-730cdb49`, `clickbench-polars-sf10.0-20261204-e4f5c695` |
| clickbench | streaming | 1.44.2 | 3 | `clickbench-polars-sf10.0-20261204-321537f1`, `clickbench-polars-sf10.0-20261204-c9f35d37`, `clickbench-polars-sf10.0-20261204-e039209f` |
| clickbench | streaming | 2.0.0 | 3 | `clickbench-polars-sf10.0-20261204-4405c938`, `clickbench-polars-sf10.0-20261204-c30fb660`, `clickbench-polars-sf10.0-20261204-ee8b7afd` |
| clickbench | streaming | 2.1.0 | 3 | `clickbench-polars-sf10.0-20261204-2e32d249`, `clickbench-polars-sf10.0-20261204-742105b4`, `clickbench-polars-sf10.0-20261204-c7a7ea9b` |
| tpch | default | 1.44.2 | 2 | `tpch-polars-sf10.0-20261204-d5a8ad62`, `tpch-polars-sf10.0-20261204-e786172c` |
| tpch | default | 2.0.0 | 3 | `tpch-polars-sf10.0-20261204-808b6377`, `tpch-polars-sf10.0-20261204-baae1f27`, `tpch-polars-sf10.0-20261204-d502a556` |
| tpch | default | 2.1.0 | 3 | `tpch-polars-sf10.0-20261204-2b7f85c9`, `tpch-polars-sf10.0-20261204-3fe73328`, `tpch-polars-sf10.0-20261204-b89b0d8a` |
| tpch | in-memory | 2.1.0 | 3 | `tpch-polars-sf10.0-20261204-6935042a`, `tpch-polars-sf10.0-20261204-8964c56c`, `tpch-polars-sf10.0-20261204-da7836c2` |
| tpch | streaming | 1.31.0 | 3 | `tpch-polars-sf10.0-20261204-00f1d2f5`, `tpch-polars-sf10.0-20261204-683adbf5`, `tpch-polars-sf10.0-20261204-7b7f4641` |
| tpch | streaming | 1.40.1 | 3 | `tpch-polars-sf10.0-20261204-1a013bdb`, `tpch-polars-sf10.0-20261204-74237894`, `tpch-polars-sf10.0-20261204-aa24b8f4` |
| tpch | streaming | 1.44.2 | 3 | `tpch-polars-sf10.0-20261204-74d6fcec`, `tpch-polars-sf10.0-20261204-7f69b0f3`, `tpch-polars-sf10.0-20261204-fccd56af` |
| tpch | streaming | 2.0.0 | 3 | `tpch-polars-sf10.0-20261204-21db81b9`, `tpch-polars-sf10.0-20261204-2d0afaf5`, `tpch-polars-sf10.0-20261204-8a44122f` |
| tpch | streaming | 2.1.0 | 3 | `tpch-polars-sf10.0-20261204-1336a014`, `tpch-polars-sf10.0-20261204-ed0ee446`, `tpch-polars-sf10.0-20261204-f487817c` |
| tpcds | default | 2.0.0 | 3 | `tpcds-polars-sf10.0-20261205-bca4bc7a`, `tpcds-polars-sf10.0-20261206-130937d9`, `tpcds-polars-sf10.0-20261206-6521bc12` |
| tpcds | streaming | 2.0.0 | 1 | `tpcds-polars-sf10.0-20261206-eb051756` |

TPC-DS ids are built from the four `tpcds_sf10_polars_df_2026120*` bundles in `results-data/corpus-inventory.json` on `published-results` (date and the first eight characters of `bundle_sha256`). They are published and served by the deployed Explorer. The streaming run is the round 3 invocation of 2026-12-06 19:26 UTC (`tpcds_sf10_polars_df_20261206_142837_5d01e9ad.json`). It is a single run, so its score has no median.

## Results Explorer chart values (R34)

Median per version and engine from the Explorer snapshot built from these
runs (`identity_medians`). SSB and ClickBench use geometric mean query time in
ms, lower is better; TPC-H uses the power score, higher is better. Run counts
are 3 unless noted.

| Benchmark | Engine | 1.31.0 | 1.35.2 | 1.40.1 | 1.44.2 | 2.0.0 | 2.1.0 |
|---|---|---|---|---|---|---|---|
| SSB | default | 427.30 | 376.82 (2 runs) | 404.19 | 387.16 | 243.62 | 244.92 |
| SSB | streaming | 292.55 | | 292.68 | 285.08 | 247.84 | 244.26 |
| SSB | in-memory | | | | | 425.01 (2 runs) | 433.24 |
| ClickBench | default | 45.15 | 41.11 | 41.63 | 41.55 | 26.65 | 24.34 |
| ClickBench | streaming | 32.49 | | 27.15 | 26.30 | 25.77 | 24.23 |
| ClickBench | in-memory | | | | | 45.73 | 40.03 |
| TPC-H | default | | | | 102,052.62 (2 runs) | 146,498.63 | 163,231.31 |
| TPC-H | streaming | 85,437.91 | | 126,054.32 | 126,611.88 | 139,151.14 | 163,071.29 |
| TPC-H | in-memory | | | | | | 108,820.23 |

TPC-DS has one version with runs, so the Explorer draws no version chart for
it.

## What changed in the post

- Reframed as a study of 1.44.2, 2.0.0 and 2.1.0 with no upgrade advice.
  Polars 2.2.0 (PyPI upload 2026-11-24) is not measured; a follow-up post
  covers it. The joins and group-by memory notes now point at the 2.2.0
  release notes, which list out-of-core joins (#30679) and the group-by
  memory changes (#30405, #30524).
- Findings, methodology and analysis JSON link to core commit `021d737b4a`
  (December analysis) instead of the November commit `3e09d4f43`.
- Chart paragraphs were marked for recapture. The
  chart alt text and the values above come from the Explorer snapshot, which
  the analysis and manifests do not reproduce exactly: geometric means
  recomputed from the replay results differ by up to 3%.
- The charts are recaptured from the deployed Explorer inputs and the markers
  are removed. Alt text uses the deployed version medians: milliseconds to
  three significant figures, power scores to the nearest whole number.
- The TPC-DS 2.0.0 streaming run is described as a published single run.

- Default-engine gain: 36% to 53% on three benchmarks became 48% to 52% on
  SSB and ClickBench (1.9x to 2.1x). TPC-H has no 1.44 default-engine figure.
- Streaming gain: 14% to 29% became 12% to 26%.
- In-memory: "within about 8%" became "no faster, and up to 20% slower",
  with ranges that overlap.
- 2.1 against 2.0: TPC-H is now 12% faster on 2.1 with the defaults.
- TPC-DS: 1.44 streaming and 2.1 no longer have a time. The query 4 timing
  table came from the unpublished run and was removed; the query 4 test on
  its own stays.
