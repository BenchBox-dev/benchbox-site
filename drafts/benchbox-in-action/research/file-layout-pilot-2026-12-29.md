# Evidence: file generation and file layout pilot for BenchBox 0.6.1

Pilot measurements behind two outlines:

- [BenchBox v0.6.1 release overview](../../building-benchbox/outlines/29-v0-6-1-release-overview.md)
- [Sort, split or partition](../outlines/13-sort-split-or-partition.md)

> [!WARNING]
> These numbers come from an unreleased build on a busy laptop. Use them to plan the posts. Do not publish them.
> Measure again on the released 0.6.1 package.

## Compare generation in 0.6.0 and the development build

TPC-H and ClickBench at scale factor (SF) 1, generation only, on an Apple M4 with 10 cores and 16 GB of memory. Runs
alternated between the two versions, three runs each. BenchBox 0.6.0 used `benchbox-datagen` 0.4.11, the newest version
it accepts. The development build was installed from `develop` on 2026-12-29.

| Dataset | 0.6.0 median | Development median | 0.6.0 disk | Development disk |
|---|---:|---:|---:|---:|
| TPC-H, `parquet:zstd` | 3.6 s | 2.6 s | 1,305 MiB | 263 MiB |
| TPC-H, `delta:zstd` | 6.8 s | 4.7 s | 1,273 MiB | 267 MiB |
| ClickBench, `parquet:zstd` | 2.1 s | 1.3 s | 676 MiB | 150 MiB |

At SF 0.01, where almost all the time is start-up, both versions took one to two seconds. SF 1 therefore understates the
difference in writing speed.

BenchBox 0.6.0 wrote 26 text files for TPC-H before it wrote the Parquet or Delta tables, and kept both copies. The
development build wrote no text files.

## Check which commands write text files first

Development build `2434a846`, `benchbox-datagen` 0.5.1, TPC-H:

| Command options | Result | Text files |
|---|---|---:|
| `--table-format parquet` | Works | 0 |
| `--table-format parquet --presort parquet-sorted` | Works | 0 |
| `--table-format parquet --file-layout parts=8` | Works, 8 `lineitem` files | 0 |
| `--table-format parquet --presort parquet-sorted --file-layout parts=8` | Works, 8 `lineitem` files | 0 |
| `--table-format parquet --file-layout partition=lineitem.l_returnflag` | Works, 3 folders | 0 |
| `--table-format delta` or `iceberg` | Works | 0 |
| `--presort delta-sorted` or `iceberg-sorted` | Works, but the seven unsorted tables are written as text first | 7 |
| `--table-format delta` or `iceberg` with `--file-layout parts=N` | Refused | |
| `--file-layout partition=lineitem.month:l_shipdate` | Refused: a partition must be a real column | |

Sorted Delta used 568 MiB at SF 1, against 276 MiB for plain Delta, because the text files stay on disk.

## Compare query times by layout

TPC-H SF 1 on DuckDB 2.0.1, all 22 queries, five timed runs per query, `--table-mode external`, so DuckDB read the
Parquet files directly. Each layout had its own database. Load average was between 8 and 23 during the runs.

| Layout | Time to create | Total query time compared with plain |
|---|---:|---:|
| Plain | 3.0 s | 1.00 |
| Split into 8 parts | 2.6 s | 1.03 |
| Sorted | 3.5 s | 0.87 |
| Sorted and split into 8 parts | 3.7 s | 0.94 |
| Partitioned by `l_returnflag` | 3.4 s | 1.08 |

Queries that changed most in the sorted layout, compared with plain:

| Query | Time compared with plain |
|---|---:|
| Q6 | 0.29 |
| Q14 | 0.40 |
| Q15 | 0.40 |
| Q12 | 0.48 |
| Q20 | 0.49 |
| Q18 | 1.53 |

Q18 was slower in all four runs on sorted data, native and external: 1.5 to 2.0 times.

After loading into DuckDB's own tables (`--table-mode native`), sorting still made Q6 faster (0.40) and Q18 slower
(1.90). The total was 1.15 times the plain total.

Some queries that the layout should not affect moved by up to 70%, and Q4 more than doubled with partitions. Treat any
change that does not repeat across runs as noise.

## Explain the two effects

`--presort parquet-sorted` orders `lineitem` by `l_shipdate`. Plain files keep the generator's order, which follows
`l_orderkey`. Read from the Parquet metadata:

| Layout | `lineitem` row groups | Row groups that can hold 1994 ship dates |
|---|---:|---:|
| Plain | 49 | 49 |
| Split into 8 parts | 56 | 56 |
| Sorted | 49 | 8 |
| Sorted and split | 56 | 9 |
| Partitioned by `l_returnflag` | 51 | 26 |

DuckDB can skip most of a sorted file when a query filters on ship date.

Sorting also scatters each order's rows across the whole file. The grouping step of Q18, run alone with a median of six
runs, took 24.5 ms and 26.4 ms on plain files and 55.7 ms and 51.7 ms on sorted files. This fits the slower Q18. It
does not prove the cause, so capture the query plans in the final run.
