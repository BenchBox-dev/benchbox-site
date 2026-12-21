---
tags: [reference, data]
---

# TPC-DS data generator

Use `tpcds` for the 24 relational tables of the [TPC-DS benchmark](../../benchmarks/tpc-ds.md). The generator does not expose `dbgen_version` as a table. It streams Arrow batches or writes Parquet or headerless pipe-delimited `.tbl` files with no trailing pipe.

| Table | Columns | Rows at scale factor 1 |
| --- | ---: | ---: |
| `call_center` | 31 | 6 |
| `catalog_page` | 9 | 11,718 |
| `catalog_returns` | 27 | 144,067 |
| `catalog_sales` | 34 | 1,441,548 |
| `customer` | 18 | 100,000 |
| `customer_address` | 13 | 50,000 |
| `customer_demographics` | 9 | 1,920,800 |
| `date_dim` | 28 | 73,049 |
| `household_demographics` | 5 | 7,200 |
| `income_band` | 3 | 20 |
| `inventory` | 4 | 11,745,000 |
| `item` | 22 | 18,000 |
| `promotion` | 19 | 300 |
| `reason` | 3 | 75 |
| `ship_mode` | 6 | 20 |
| `store` | 29 | 12 |
| `store_returns` | 20 | 287,514 |
| `store_sales` | 23 | 2,880,404 |
| `time_dim` | 10 | 86,400 |
| `warehouse` | 14 | 5 |
| `web_page` | 14 | 60 |
| `web_returns` | 24 | 71,763 |
| `web_sales` | 34 | 719,384 |
| `web_site` | 26 | 30 |

The Arrow schema uses `int64` for surrogate keys and other integers, `decimal128(15, 2)` for fixed-point values, `date32` for date columns and `utf8` for text. A date key such as `ss_sold_date_sk` is an integer that references `date_dim`, not an Arrow date. Columns declared `NOT NULL` in the BenchBox schema are non-nullable; nullable columns can contain nulls even in a small dataset. `inventory` is at the date, item, and warehouse grain. The sales and returns facts are separate for store, web, and catalog.

## Fractional scales and part boundaries

Base generation accepts `0.009 <= scale_factor < 1` and whole scales at or above `1`. Smaller scales and values such as `1.5` raise `ValueError`. Below 1, the patched `dsdgen` model keeps `catalog_page`, `date_dim`, `household_demographics`, `income_band`, `ship_mode`, and `time_dim` at their scale-1 counts. The other tables use source counts of `max(1, floor(SF1 source rows × scale_factor))`. For example, at `0.01`, `date_dim` still has 73,049 rows, `customer_demographics` has 19,208 and `store` has one.

Sales and returns can emit a variable number of rows from their source rows: at `0.01`, `store_sales` has 2,400 source rows and 28,810 emitted rows. Use `table_scales` for source counts and `row_counts` for emitted counts. `key_ranges` omits the three returns tables because their emitted ticket or order numbers are a data-dependent subset of the corresponding sales domain.

A table splits only when it has at least 1,000,000 **source** rows at that scale. At scale 1, only `customer_demographics` and `inventory` split. The store and catalog sales and returns tables also split at scale 10; web sales and returns split from scale 100. A multipart write emits unsplittable tables once without a suffix. See [distributed generation](../distributed-generation.md) for selecting parts.

Base generation is deterministic and accepts no explicit `seed` or nonempty `options`. Its delimited reference is the patched `dsdgen -TERMINATE n`, including the subscale model, not unmodified TPC kit output at arbitrary fractional scales. Refresh sets have a different scale range and accept `rng_seed`; see [refresh sets](../reference/refresh-sets.md). [Query generation](../reference/query-generation.md) uses caller-supplied templates, dialect and distribution index; the library's `active_locations` counts are one each for cities, counties and states below scale 1.

## Write one small fact table

```python
import benchbox_datagen as dg

files = dg.write_tables("tpcds", 0.01, "out/tpcds", tables=["store_sales"])
print(files[0].path, files[0].rows)
```

See the [Python API](../reference/python-api.md) and [output formats](../output-formats.md), or use the [one big table generator](tpc-ds-obt.md) for a single denormalized dataset.
