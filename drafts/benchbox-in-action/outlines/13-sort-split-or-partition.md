# Post outline: Sort, split or partition: what speeds up queries?

- **Series:** `benchbox-in-action`, post 13
- **Audience:** data engineers who decide how to lay out Parquet files.
- **Type:** `technical-challenge` (1,200 to 1,600 words)
- **Release gate:** `requires_release: 0.6.1`
- **Thesis:** Layout moves time between queries. Sorting by date made date filters much faster and made a query that
  groups by order slower, so the total hardly changed. Choose a layout from the filters you run most.
- **Draft:** [13-sort-split-or-partition.md](../drafts/13-sort-split-or-partition.md).
- **Evidence:** [SF 10 measurements, 2027-01-01](../research/file-layout-measurements-2027-01-01.md). The thesis held:
  sorting made 8 queries faster and 4 slower, and the total stayed within 2% of plain. Pilot figures below come from
  the [pilot](../research/file-layout-pilot-2026-12-29.md) and are not in the draft.
- **Difference from post 12:** [Two top 100 queries](../drafts/12-two-top-100-queries.md) explains how one query skips
  data. This post measures the effect on a whole workload, including the queries that get slower.

## Open with one query that wins and one that loses

- Show Q6 and Q18 on plain and sorted files. In the pilot, Q6 took 0.29 times as long and Q18 took 1.53 times as long.
- Say that both read the same rows, and only their order changed.
- Chart: all 22 queries as bars around 1.0, sorted against plain. Readers should get the point from this chart alone.

## Build each layout with one command

| Layout | Options added to `--table-format parquet` | What it tests |
|---|---|---|
| Plain | none | The order the generator writes, by order number |
| Split | `--file-layout parts=8` | Reading many files at once, in the same order |
| Sorted | `--presort parquet-sorted` | Skipping parts of a file by ship date |
| Sorted and split | both | Whether the two effects add up |
| Partitioned | `--file-layout partition=lineitem.l_shipmode` | Skipping whole folders by value |

- Explain that splitting alone does not help a query skip data. It changes only how many files are read in parallel.
- Say why the partition column is ship mode and not ship date. A partition must be a real column, and ship date has
  about 2,500 values. That would create far too many folders.
- Give the time and disk space to create each layout beside the query results, so readers see the whole cost.

## Show which queries gain and which lose

- Group the 22 queries by what they filter and group on: ship date, ship mode, order number, or none of these.
- Report the total, but don't lead with it. In the pilot, the sorted total was 13% lower on files and 15% higher after
  loading into DuckDB tables.
- Show the queries that did not change. They are most of the workload.

## Explain why the same sort helps and hurts

- **Why it helps:** in the pilot, 49 of 49 row groups in plain files could hold 1994 ship dates. In sorted files, 8 of
  49 could. DuckDB can skip the rest.
- **Why it hurts:** plain files keep each order's rows together. Sorting by date scatters them, so grouping by order has
  more work to do. Confirm this with query plans before stating it as the cause.
- Define a row group in one sentence at first use.

## Check whether the layout survives loading

- Compare queries that read the files directly (`--table-mode external`) with queries on loaded DuckDB tables
  (`--table-mode native`).
- In the pilot, the row order survived loading: Q6 stayed faster and Q18 stayed slower. File count and folders should
  matter much less after loading. Test that.

## Choose a layout from your own filters

- Sort by the column your slowest, most frequent queries filter on.
- Split when loading or reading in parallel is the limit, and measure it, because more files are not always faster.
- Partition when most queries name one value of a column that has few values.
- Keep the plain order when most queries group or join on the key it already follows.
- Run the two commands again on your own engine. These results are for DuckDB.

## Measure it this way

1. TPC-H SF 10 on the released 0.6.1 package, on an idle machine. Name the exact DuckDB version.
2. Three rounds in a different order each time, with five timed runs of each query.
3. Run the plain layout twice in every round. Report a change only when it is larger than the difference between the two
   plain runs. Pilot noise reached 70% on some queries.
4. Capture query plans outside the timed runs for Q6, Q12, Q14 and Q18. Record the rows read.
5. Record time, disk space and file count for each layout.
6. Check that all 22 queries return the same answers for every layout.
7. Repeat plain, sorted and split on DataFusion, which ran all 22 queries on each at SF 0.01. If the pattern differs,
   say so in the opening.

## Stop or change the post if the evidence changes

- If Q18 is no slower at SF 10, drop the "one loses" opening and lead with the date filters.
- If no layout changes more than a few queries beyond the noise, publish that as the finding.
- If splitting shows no clear effect, say so plainly and keep its section. Many readers will expect it to help.

## Meet these conditions before drafting

- [x] BenchBox 0.6.1 is released and the DuckDB measurements above are complete.
- [x] Site pull request #570 is merged, because the post links the layout guide.
- [x] Polars and pandas: the draft makes no claim about them. The 0.6.1 layout guide says both accept sorted and
      partitioned Parquet.
- [ ] Post 12 is published, so this post can link to it.
