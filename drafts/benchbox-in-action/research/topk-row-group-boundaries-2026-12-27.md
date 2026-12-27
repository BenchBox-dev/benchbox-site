# Evidence: TPC-H SF 1 `lineitem` DuckDB row-group boundaries and `row_group_pruner`

Provenance record for the row-group numbers cited in
`drafts/benchbox-in-action/drafts/12-two-top-100-queries.md` and
`docs/advanced/limit-topk-sampling.md`.

## Row-group boundary verification (`pragma_storage_info`)

Verified independently on 2026-12-27 via DuckDB `pragma_storage_info('lineitem')` on
TPC-H scale factor 1 (`6,001,215` rows in `lineitem`, ordered by `l_orderkey`):

```sql
INSTALL tpch; LOAD tpch;
CALL dbgen(sf=1);

SELECT
  row_group_id,
  MIN(CAST(regexp_extract(stats, 'Min: ([0-9]+)', 1) AS BIGINT)) AS rg_min,
  MAX(CAST(regexp_extract(stats, 'Max: ([0-9]+)', 1) AS BIGINT)) AS rg_max,
  SUM(count) AS rows
FROM pragma_storage_info('lineitem')
WHERE column_name = 'l_orderkey' AND segment_type != 'VALIDITY'
GROUP BY row_group_id
ORDER BY row_group_id
LIMIT 5;
```

Observed output (`duckdb v1.5.5`, Apple M4):

| `row_group_id` | `rg_min` (`l_orderkey`) | `rg_max` (`l_orderkey`) | Rows in group |
| ---: | ---: | ---: | ---: |
| 0 | 1 | 122,308 | 122,880 |
| 1 | 122,308 | 245,474 | 122,880 |
| 2 | 245,475 | 368,898 | 122,880 |
| 3 | 368,899 | 491,329 | 122,880 |
| 4 | 491,329 | 613,731 | 122,880 |

- First row group (`row_group_id = 0`) ends at `l_orderkey = 122,308`.
- Third row group (`row_group_id = 2`) starts at `l_orderkey = 245,475`.
- Because `row_group_id = 0` alone holds 122,880 rows (more than 100), DuckDB's
  `row_group_pruner` optimizer can rule out `row_group_id >= 2` before reading them.

## Row-group count (49 vs. 53) and `row_group_pruner` toggle

- Direct `CALL dbgen(sf=1)` packs `6,001,215` rows into `49` full-size (`122,880`-row)
  row groups (`48 * 122,880 + 102,975 = 6,001,215`).
- The BenchBox `read_primitives` SF 1 DuckDB 2.0.1 load (core PR #5241, commit
  `c3155348250804e9978abda0e81d34cd2f28f136`, parallel `COPY` from generated `.tbl`
  files across 8 threads) produced `53` row groups, with `sampling_topn` reading
  `245,760` rows (2 row groups) and skipping the remaining 51.
- Disabling DuckDB's `row_group_pruner` optimizer (`SET disabled_optimizers = 'row_group_pruner'`)
  on that 53-group table on 2026-12-23 produced:
  - Default (`row_group_pruner` enabled): 1, 2, 2, and 2 row groups read at 1, 4, 8, and 10 threads.
  - With `row_group_pruner` disabled: 1, 4, 8, and 9 to 10 row groups read at 1, 4, 8, and 10 threads.
