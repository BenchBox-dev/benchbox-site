# File layout measurements: BenchBox 0.6.1, TPC-H SF 10 (2027-01-01)

Evidence for [Sort, split or partition](../drafts/13-sort-split-or-partition.md). It replaces the [pilot](file-layout-pilot-2026-12-29.md), which used an unreleased build at SF 1.

## Check the environment

- Apple M4, 10 cores, 16 GB memory, macOS 27, local SSD.
- `benchbox[duckdb]==0.6.1` from PyPI, `benchbox-datagen` 0.5.1, DuckDB 2.0.1, PyArrow 24.0.0, Python 3.12.15.
- DuckDB used its defaults: 10 threads and a 12.7 GiB memory limit. Files were compressed with Zstandard, the BenchBox default.
- Other sessions on the Mac paused heavy work. It was still not empty: CPU idle just before each run was 71% to 88% for the file runs, and about 12 GB of swap was in use from earlier work.

## Repeat the commands

Generate one folder for each layout, then run the queries against it. Replace `LAYOUT` with the options in the table.

```bash
benchbox run --platform duckdb --benchmark tpch --scale 10 --table-format parquet LAYOUT \
  --phases generate --output ./data/NAME --non-interactive
benchbox run --platform duckdb --benchmark tpch --scale 10 --table-format parquet LAYOUT \
  --phases load --table-mode external --output ./data/NAME --non-interactive
benchbox run --platform duckdb --benchmark tpch --scale 10 --table-format parquet LAYOUT \
  --phases power --iterations 5 --table-mode external --output ./data/NAME --non-interactive
```

| Name | `LAYOUT` |
| --- | --- |
| Plain | none |
| Split | `--file-layout parts=8` |
| Sorted | `--presort parquet-sorted` |
| Sorted and split | `--presort parquet-sorted --file-layout parts=8` |
| Partitioned | `--file-layout partition=lineitem.l_shipmode` |

For loaded tables, use `--table-mode native` in both the load and the power command.

## Apply these rules to the results

The rules were fixed before the first result, and tested on made-up data: they raised a false alarm in fewer than 1% of checks.

1. The time of a query in one run is the median of its five timed passes. Each run has one warm-up pass.
2. In each round, a layout's ratio is its time divided by the mean of that round's two plain runs.
3. The noise for a query is the largest difference between the two plain runs in any round.
4. A change counts only if all three rounds point the same way and the smallest of the three changes is larger than both the noise and 5%. Those ratios are in bold.

The tables show the median ratio, then the three rounds.

## Read the results for Parquet files

| Layout | Total of the 22 medians by round, s | Ratio to plain |
| --- | --- | ---: |
| Plain | 7.50, 7.10, 6.68 | 1.03 |
| Plain, second run | 6.62, 6.65, 6.63 | 0.97 |
| Split | 6.99, 6.92, 6.77 | 1.01 |
| Sorted | 6.89, 7.36, 6.55 | 0.98 |
| Sorted and split | 7.93, 7.64, 7.28 | 1.11 |
| Partitioned | 7.94, 8.02, 8.18 | 1.17 |

| Query | Plain, ms | Noise | Split | Sorted | Sorted and split | Partitioned |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Q1 | 342 | 11% | 1.00 (0.99, 1.00, 1.05) | **1.23** (1.18, 1.30, 1.23) | 0.94 (0.94, 0.98, 0.94) | 1.05 (1.00, 1.05, 1.07) |
| Q2 | 83 | 13% | 0.89 (0.85, 0.89, 0.94) | 0.99 (0.93, 1.01, 0.99) | 0.99 (0.97, 1.07, 0.99) | 0.96 (0.93, 0.96, 1.03) |
| Q3 | 328 | 6% | 0.88 (0.88, 0.85, 0.95) | **0.75** (0.75, 0.81, 0.72) | **0.61** (0.64, 0.55, 0.61) | 1.08 (1.06, 1.08, 1.10) |
| Q4 | 144 | 14% | 1.04 (0.99, 1.04, 1.06) | **1.45** (1.40, 1.63, 1.45) | **1.30** (1.47, 1.25, 1.30) | **1.37** (1.35, 1.44, 1.37) |
| Q5 | 335 | 18% | 0.90 (0.90, 0.91, 0.90) | 0.92 (0.89, 1.03, 0.92) | 0.91 (0.91, 0.98, 0.90) | 1.13 (1.06, 1.13, 1.13) |
| Q6 | 142 | 7% | 0.92 (0.89, 0.94, 0.92) | **0.23** (0.22, 0.24, 0.23) | **0.22** (0.23, 0.22, 0.20) | 1.04 (1.01, 1.21, 1.04) |
| Q7 | 337 | 15% | 0.97 (0.94, 0.97, 0.97) | **0.56** (0.56, 0.61, 0.54) | **0.57** (0.57, 0.57, 0.56) | 1.11 (1.10, 1.11, 1.19) |
| Q8 | 437 | 21% | 0.95 (0.90, 0.97, 0.95) | 1.07 (1.03, 1.07, 1.11) | 1.13 (1.13, 1.16, 1.10) | 1.21 (1.08, 1.21, 1.24) |
| Q9 | 797 | 14% | 0.96 (0.96, 0.96, 0.95) | 1.06 (1.06, 1.11, 1.01) | 1.12 (1.18, 1.09, 1.12) | 1.03 (0.99, 1.03, 1.05) |
| Q10 | 370 | 11% | 0.94 (0.94, 0.96, 0.94) | **0.79** (0.74, 0.80, 0.79) | **0.78** (0.83, 0.75, 0.78) | 1.11 (1.07, 1.11, 1.15) |
| Q11 | 76 | 6% | 1.05 (1.14, 0.93, 1.05) | 1.01 (0.97, 1.03, 1.01) | 1.01 (0.92, 1.01, 1.08) | 0.99 (0.89, 0.99, 1.10) |
| Q12 | 169 | 23% | 0.92 (0.88, 0.92, 1.00) | **0.49** (0.47, 0.56, 0.49) | **0.48** (0.51, 0.45, 0.48) | **0.50** (0.49, 0.50, 0.57) |
| Q13 | 554 | 9% | 1.05 (1.05, 0.99, 1.07) | 0.99 (0.98, 1.11, 0.99) | 1.06 (1.06, 1.05, 1.09) | 1.02 (1.02, 0.99, 1.10) |
| Q14 | 279 | 10% | 0.96 (0.96, 0.89, 0.97) | **0.17** (0.15, 0.17, 0.17) | **0.14** (0.15, 0.14, 0.14) | 1.04 (1.00, 1.04, 1.07) |
| Q15 | 227 | 12% | 1.05 (1.05, 1.08, 1.01) | **0.17** (0.17, 0.18, 0.17) | **0.16** (0.19, 0.16, 0.16) | 1.09 (1.09, 1.07, 1.12) |
| Q16 | 81 | 13% | 0.98 (1.02, 0.98, 0.94) | 1.01 (1.01, 1.07, 1.00) | 1.01 (1.12, 0.95, 1.01) | 1.02 (1.03, 0.98, 1.02) |
| Q17 | 393 | 14% | 0.90 (0.88, 0.90, 0.94) | 0.95 (0.95, 1.05, 0.95) | 1.02 (1.01, 1.03, 1.02) | 0.98 (0.95, 0.98, 1.01) |
| Q18 | 446 | 14% | 0.88 (0.85, 0.88, 0.88) | **2.56** (2.56, 2.91, 2.47) | **2.90** (2.90, 3.13, 2.86) | **2.21** (2.03, 2.21, 2.24) |
| Q19 | 327 | 17% | 0.93 (0.91, 0.93, 0.99) | 0.98 (0.89, 0.98, 0.99) | 1.06 (1.06, 0.99, 1.06) | **0.19** (0.19, 0.17, 0.20) |
| Q20 | 300 | 10% | 0.95 (0.98, 0.94, 0.95) | **0.35** (0.35, 0.38, 0.35) | **0.34** (0.38, 0.34, 0.34) | 0.99 (0.99, 0.98, 1.03) |
| Q21 | 614 | 19% | **1.50** (1.44, 1.62, 1.50) | **1.30** (1.28, 1.50, 1.30) | **2.24** (2.24, 2.39, 2.18) | **1.98** (1.85, 1.98, 2.21) |
| Q22 | 100 | 10% | 0.97 (0.96, 0.97, 0.97) | 0.99 (0.97, 1.01, 0.99) | 0.99 (0.99, 0.96, 1.05) | 0.98 (0.95, 0.98, 1.03) |

## Read the results for loaded DuckDB tables

| Layout | Total of the 22 medians by round, s | Ratio to plain |
| --- | --- | ---: |
| Plain | 1.86, 3.25, 1.99 | 0.94 |
| Plain, second run | 2.44, 2.74, 2.25 | 1.06 |
| Split | 1.88, 2.48, 2.01 | 0.87 |
| Sorted | 2.66, 4.41, 3.36 | 1.47 |
| Partitioned | 2.55, 5.80, 2.71 | 1.28 |

| Query | Plain, ms | Noise | Split | Sorted | Partitioned |
| --- | ---: | ---: | ---: | ---: | ---: |
| Q1 | 130 | 32% | 1.03 (0.88, 1.17, 1.03) | 0.64 (0.64, 0.59, 0.82) | 1.13 (0.93, 1.33, 1.13) |
| Q2 | 14 | 98% | 0.89 (0.89, 0.89, 0.93) | 1.02 (1.02, 0.86, 1.08) | 1.00 (0.90, 1.15, 1.00) |
| Q3 | 70 | 30% | 0.84 (0.84, 0.79, 1.01) | 0.76 (0.76, 0.67, 1.02) | 1.25 (1.07, 1.33, 1.25) |
| Q4 | 56 | 42% | 0.93 (0.89, 0.93, 1.03) | 0.99 (0.99, 0.98, 1.28) | 1.10 (0.93, 1.21, 1.10) |
| Q5 | 67 | 24% | 0.98 (0.94, 1.20, 0.98) | 1.13 (1.04, 1.24, 1.13) | 1.07 (1.07, 1.29, 1.04) |
| Q6 | 29 | 28% | 0.91 (0.97, 0.86, 0.91) | **0.16** (0.19, 0.15, 0.16) | 1.05 (0.94, 1.60, 1.05) |
| Q7 | 71 | 23% | 0.87 (0.93, 0.83, 0.87) | **0.69** (0.66, 0.69, 0.72) | 1.03 (1.03, 1.57, 0.94) |
| Q8 | 68 | 60% | 0.91 (0.94, 0.72, 0.91) | 1.37 (1.43, 1.32, 1.37) | 1.27 (1.27, 2.30, 1.27) |
| Q9 | 277 | 33% | 0.87 (0.87, 0.69, 0.98) | 1.27 (0.99, 1.27, 1.46) | 1.02 (0.93, 1.66, 1.02) |
| Q10 | 139 | 23% | 0.78 (0.71, 0.82, 0.78) | 1.25 (1.25, 1.18, 1.52) | 1.29 (1.29, 2.15, 1.16) |
| Q11 | 12 | 33% | 0.98 (0.98, 0.89, 1.11) | 1.05 (1.05, 0.99, 1.31) | 1.09 (0.95, 1.54, 1.09) |
| Q12 | 66 | 26% | 0.92 (0.94, 0.82, 0.92) | **0.40** (0.40, 0.45, 0.37) | **0.48** (0.48, 0.68, 0.43) |
| Q13 | 335 | 34% | 0.87 (0.87, 0.86, 1.00) | 1.32 (1.01, 1.43, 1.32) | 1.10 (1.01, 1.56, 1.10) |
| Q14 | 71 | 58% | 0.77 (0.91, 0.75, 0.77) | **0.42** (0.48, 0.41, 0.42) | 0.99 (0.99, 1.30, 0.89) |
| Q15 | 44 | 30% | 0.94 (0.94, 0.78, 1.01) | **0.34** (0.34, 0.33, 0.51) | 1.14 (0.91, 1.82, 1.14) |
| Q16 | 72 | 23% | 0.82 (0.87, 0.79, 0.82) | 1.00 (1.00, 0.90, 1.01) | 0.96 (0.96, 1.04, 0.96) |
| Q17 | 65 | 28% | 0.85 (0.95, 0.82, 0.85) | 0.95 (1.15, 0.95, 0.95) | 0.98 (0.90, 1.88, 0.98) |
| Q18 | 286 | 58% | 0.83 (0.83, 0.72, 0.90) | **3.98** (3.10, 3.98, 4.34) | **2.75** (2.46, 3.82, 2.75) |
| Q19 | 50 | 29% | 0.91 (0.88, 0.91, 1.04) | 1.28 (1.01, 1.28, 1.28) | **0.30** (0.27, 0.36, 0.30) |
| Q20 | 70 | 35% | 0.88 (0.88, 0.71, 0.97) | **0.61** (0.61, 0.46, 0.62) | 1.17 (0.93, 1.36, 1.17) |
| Q21 | 161 | 31% | 0.96 (0.89, 0.96, 1.07) | 1.38 (1.38, 1.30, 1.89) | 1.30 (1.26, 2.55, 1.30) |
| Q22 | 47 | 27% | 0.93 (0.89, 0.94, 0.93) | 1.00 (1.04, 0.79, 1.00) | 1.13 (0.85, 1.37, 1.13) |

Other work started on the Mac during the second round: CPU idle before its runs fell to 44% to 76%, against 71% to 84% in the other rounds. The round is kept. A change counts only if the smallest of the three rounds is larger than the noise, so a disturbed round can hide a real change but cannot create one. It does make the median ratios and totals less exact, so the post gives the range for Q18 and describes the totals by rounds 1 and 3. Sorted and split was not loaded.

## Compare what each layout costs to create

Three rounds in different orders. Times cover the whole command, including BenchBox's own start-up.

| Layout | Time by round, s | Median, s | Size, GiB | Parquet files | `lineitem` files |
| --- | --- | ---: | ---: | ---: | ---: |
| Plain | 12.1, 10.4, 10.5 | 10.5 | 2.77 | 8 | 1 |
| Split | 12.1, 10.9, 9.9 | 10.9 | 2.79 | 50 | 8 |
| Sorted | 20.3, 19.5, 17.1 | 19.5 | 2.72 | 8 | 1 |
| Sorted and split | 18.4, 21.3, 17.4 | 18.4 | 2.71 | 15 | 8 |
| Partitioned | 18.6, 16.1, 15.2 | 16.1 | 2.81 | 14 | 7 |

On its own, `parts=8` splits every large table. Combined with the sort, it splits only `lineitem`. Sorting and partitioning change only `lineitem`.

## Compare the blocks and bytes read

From DuckDB query profiles on the Parquet files, one profiled pass for each query. Row groups are those of `lineitem`, summed when a query reads the table more than once. DuckDB did not report row groups for a partitioned scan that opened only some folders.

| Query | Plain: groups | Plain: MB | Sorted: groups | Sorted: MB | Partitioned: groups | Partitioned: MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Q1 | 489 of 489 | 508 | 482 of 489 | 397 | 490 of 490 | 515 |
| Q3 | 489 of 489 | 677 | 264 of 489 | 327 | 490 of 490 | 748 |
| Q4 | 489 of 489 | 362 | 489 of 489 | 401 | 490 of 490 | 414 |
| Q6 | 489 of 489 | 474 | 75 of 489 | 58 | 490 of 490 | 469 |
| Q7 | 489 of 489 | 886 | 150 of 489 | 374 | 490 of 490 | 931 |
| Q10 | 489 of 489 | 681 | 244 of 489 | 422 | 490 of 490 | 744 |
| Q12 | 489 of 489 | 455 | 81 of 489 | 108 | not reported | 172 |
| Q14 | 489 of 489 | 794 | 7 of 489 | 18 | 490 of 490 | 756 |
| Q15 | 489 of 489 | 648 | 19 of 489 | 25 | 490 of 490 | 649 |
| Q18 | 978 of 978 | 575 | 978 of 978 | 805 | 980 of 980 | 633 |
| Q19 | 489 of 489 | 749 | 489 of 489 | 748 | not reported | 113 |
| Q20 | 489 of 489 | 774 | 75 of 489 | 177 | 490 of 490 | 789 |
| Q21 | 1467 of 1467 | 1405 | 1467 of 1467 | 2226 | 1470 of 1470 | 1591 |

From the file statistics alone, 489 of 489 plain row groups could hold a 1994 ship date, against 75 of 489 sorted ones. `lineitem` has 2,526 different ship dates, and goods are received at most 30 days after they ship.

## Explain why Q18 slows down

Processor time in the step that groups `lineitem` by order number, in seconds: the median of five profiled passes. Each layout reads 59,986,052 rows and produces 15,000,000 groups, and nothing was written to disk.

| Layout | Parquet files | Loaded tables |
| --- | ---: | ---: |
| Plain | 1.77 | 1.28 |
| Split | 1.89 | 1.33 |
| Sorted | 4.41 | 6.30 |
| Sorted and split | 5.20 | not run |
| Partitioned | 4.51 | 5.00 |

## Know the limits

- One engine version, one machine and local files. Repeated passes read much of the data from memory.
- DataFusion 56.0.0 was planned as a second engine but has no result. It used 7.7 GiB at SF 10 and was stopped by a memory guard on this Mac. A smaller run at SF 5 could not start the same day.
- All 22 answers matched across layouts, on the files and on the loaded tables.
- The cause of Q1's slowdown on sorted files was not found.
- These queries are derived from TPC-H. The results do not comply with the TPC-H specification and must not be compared with official TPC-H results.
