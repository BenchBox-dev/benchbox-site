---
blogpost: true
date: [TODO: set on publication]
author: Joe Harris
series: benchbox-in-action
post_number: 13
type: technical-challenge
requires_release: 0.6.1
hold: "Publication withheld until Joe approves the draft and sets a date. Publish after Two top 100 queries."
tags: [benchmarking, benchbox, parquet, file-layout, partitioning, tpc-h, duckdb]
meta_description: "Sorting Parquet files by date made 8 of 22 TPC-H queries up to six times faster and 4 slower, yet total time barely moved. Here is how to choose a layout."
---

# Sort, split or partition: what speeds up queries?

Sorting one table by date made 8 of 22 queries faster, the best of them about six times as fast. It also made 4 queries slower, and the total time barely moved.

Both sets of files held the same rows. Only the order changed. So there is no fastest layout, only a choice about which queries should be fast.

**TL;DR**: Sort by the column your most important queries filter on, then check the queries that group or join on a different key. Partition on a column with few values that your queries name. Splitting one large file into eight made no query faster, because DuckDB already reads a large file in parallel.

![Bar chart of 22 TPC-H query times on Parquet files sorted by ship date, compared with unsorted files. Eight queries are faster: Q14 and Q15 about 6 times, Q6 4.3 times, Q20 2.9 times, Q12 2 times, Q7 1.8 times, and Q3 and Q10 1.3 times. Four are slower: Q18 takes 2.6 times as long, Q4 1.5 times, Q21 1.3 times and Q1 1.2 times. Ten show no clear change.](../images/layout_sorted_vs_plain.png)

---

## Build each layout with one option

We generated the TPC-H tables at scale factor 10 (60 million rows in the largest table, `lineitem`) in five layouts. BenchBox 0.6.1 needs one extra option for each, or two to combine them. This command makes the sorted one:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 10 \
  --table-format parquet --presort parquet-sorted \
  --phases generate,load,power --iterations 5 \
  --table-mode external --output ./layouts/sorted
```

| Layout | Options after `--table-format parquet` | `lineitem` files | Time to create |
| --- | --- | ---: | ---: |
| Plain, in order number sequence | none | 1 | 10.5 s |
| Split | `--file-layout parts=8` | 8 | 10.9 s |
| Sorted by ship date | `--presort parquet-sorted` | 1 | 19.5 s |
| Sorted and split | both | 8 | 18.4 s |
| Partitioned by ship mode | `--file-layout partition=lineitem.l_shipmode` | 7 | 16.1 s |

Sorting nearly doubled the time to create the files. All five layouts took about the same space, 2.7 to 2.8 GiB. Use a separate `--output` folder for each, so that one layout never reuses another's database.

## Sort by the column your queries filter on

A Parquet file is stored in blocks of rows called row groups, here up to 122,880 rows each. Each block records the lowest and highest value of every column. If a query wants one month and a block holds only other months, DuckDB skips that block.

In the plain files, every one of the 489 blocks could hold any ship date, so nothing could be skipped. Sorting put neighbouring dates together:

| Query | What it filters on | Blocks read, plain | Blocks read, sorted | Data read | Time |
| --- | --- | ---: | ---: | ---: | ---: |
| Q14 | One month of ship dates | 489 | 7 | 794 to 18 MB | 279 to 47 ms |
| Q6 | One year of ship dates | 489 | 75 | 474 to 58 MB | 142 to 33 ms |
| Q12 | One year of receipt dates | 489 | 81 | 455 to 108 MB | 169 to 84 ms |

Q12 never mentions the ship date. It gained because goods are received soon after they are shipped, so sorting by one date nearly sorts the other. Look for columns like that in your own data: one sort can serve several filters.

## Check the queries that group by something else

Q18 looks for very large orders. It adds up the quantity for each of 15 million orders, and it took 2.6 times as long on sorted files: 1,141 ms instead of 446 ms.

The plain files keep the rows of one order next to each other. Sorting by ship date scatters them. The query plans show what that costs. DuckDB grouped the same 60 million rows into the same 15 million orders, but that step used 4.4 seconds of processor time instead of 1.8.

Partitioning by ship mode scatters orders too, and the same step used 4.5 seconds. Q4 and Q21 also match rows by order number, and both were slower on every layout that broke orders apart.

Q1 took 1.2 times as long on sorted files. It reads almost every row, so it had little to gain from sorting, but we did not find out why it lost time.

## Skip splitting if one machine reads the files

Splitting alone changed almost nothing. Of 22 queries, 21 showed no clear change and one, Q21, took 1.5 times as long.

DuckDB shares out work by row group, not by file. Its own guide says that one file with ten row groups can use ten threads as fully as ten files can.[^files] Our single file already had 489.

Adding the split to the sort did not help either. The same eight queries gained, and the total was 11% above plain.

## Partition on a column your queries name

Partitioning writes one folder for each value, and a query that names a value opens only that folder. Two queries ask for particular ship modes. Q19 became 5.2 times as fast and Q12 twice as fast.

Every other query still opens all seven folders. Q4, Q18 and Q21 took 1.4 to 2.2 times as long, and the total rose by 17%.

Choose a column with few values. Ship date has about 2,500, which would mean about 2,500 folders.

## Expect the effect to survive loading

Loading the files into DuckDB's own tables does not reset the order. DuckDB keeps the rows in the sequence it reads them and skips blocks in the same way.

After loading, six queries were still clearly faster on sorted data, and Q14 still read 7 of 489 blocks. Q18 got worse: it took 3.1 to 4.3 times as long as on plain data. Everything else runs faster once loaded, so that one query weighs more, and the sorted total ended up 23% to 58% above plain.

Partitioning behaved the same way. Q12 and Q19 stayed faster and Q18 stayed slower, even though the folders were gone.

## Choose a layout from your own filters

- **Sort** by the column that your slowest, most frequent queries filter on. Then time the queries that group or join on another key.
- **Partition** when most queries name one value of a column that has few values.
- **Keep the plain order** when most queries group or join on the key the files already follow.
- **Split** when another tool needs several files. Do not expect it to speed up DuckDB on one machine.

To try this on another engine, change `--platform` in the command above and compare the layouts again. Engines differ in how they skip blocks and share out work, so these results are evidence for DuckDB only.

Totals hide all of this. The sorted total was within 2% of plain, while single queries ranged from six times as fast to 2.6 times as long. Compare layouts query by query.

## Reproduce the run and check limitations

- **Environment:** BenchBox 0.6.1 from PyPI with DuckDB 2.0.1, on an Apple M4 with 10 cores and 16 GB of memory, January 1, 2027. Files are on the local SSD, compressed with Zstandard.
- **Method:** three rounds, each with the layouts in a different order. Each run had one warm-up and five timed passes of all 22 queries. We ran the plain layout twice in every round.
- **What counts as a change:** the result had to point the same way in all three rounds and be larger than both 5% and the difference between that query's two plain runs, which ranged from 6% to 23%. Smaller changes are reported as "no clear change".
- **Loaded tables:** the sorted and split layout was not loaded. Other work on the Mac disturbed the second of the three rounds, so we give ranges there, not exact figures.
- **Answers:** all 22 queries returned the same answers on every layout.
- **Local files only:** repeated runs read much of the data from memory. Skipping blocks could matter more on remote storage, which we did not test.
- **Not an official result:** these queries are derived from TPC-H. They do not comply with the TPC-H specification and must not be compared with official TPC-H results.

The [measurement note](https://github.com/BenchBox-dev/benchbox-site/blob/next/drafts/benchbox-in-action/research/file-layout-measurements-2027-01-01.md) has every query, round and command.

## Sources

- [Organized data generation](../usage/organized-data-generation.md): every layout option and the platforms that accept it
- [TPC-H benchmark guide](../benchmarks/tpc-h.md)

[^files]: [File formats](https://duckdb.org/docs/2.0/guides/performance/file_formats), DuckDB performance guide, accessed January 2027
