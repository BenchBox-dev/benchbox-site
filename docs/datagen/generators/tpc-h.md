---
tags: [reference, data]
---

# TPC-H data generator

Use the generator ID `tpch` to stream the eight [TPC-H benchmark tables](../../benchmarks/tpc-h.md) as Arrow batches or write them as Parquet or pipe-delimited `.tbl` files. The delimited output has no header or trailing pipe.

| Table | Columns | Rows at scale factor 1 | Key |
| --- | ---: | ---: | --- |
| `region` | 3 | 5 | `r_regionkey` |
| `nation` | 4 | 25 | `n_nationkey` |
| `supplier` | 7 | 10,000 | `s_suppkey` |
| `customer` | 8 | 150,000 | `c_custkey` |
| `part` | 9 | 200,000 | `p_partkey` |
| `partsupp` | 5 | 800,000 | `ps_partkey`, `ps_suppkey` |
| `orders` | 9 | 1,500,000 | `o_orderkey` |
| `lineitem` | 16 | 6,001,215 | `l_orderkey`, `l_linenumber` |

Arrow fields are non-nullable: keys and other integer fields are `int64`, text is `utf8`, dates are `date32`, and fixed-point fields are `decimal128(15, 2)`. For example, `l_shipdate` is a date, and `l_quantity` and `l_extendedprice` are decimals.

## Scale and reference differences

The library accepts positive fractional scales, not just the conventional benchmark sizes. `region` and `nation` are fixed. The base counts for `supplier`, `customer`, `part`, and `orders` scale with the requested factor, with integer row counts. `partsupp` is generated from four supplier slots per part, and `lineitem` generates a variable number of lines per order, not a fixed multiple of the scale. Use `row_counts` for exact emitted counts and `table_scales` or `part_ranges` for source-row counts and boundaries; in particular, the source for `lineitem` is orders.

Output is deterministic and the base-table APIs accept neither an explicit `seed` nor nonempty `options`. The delimited reference is BenchBox's `dbgen` output without trailing pipes. At fractional scales where the reference's supplier step would repeat a supplier for a part, the generator adjusts that step to keep the four slots distinct. This changes `partsupp` and the corresponding `lineitem.l_suppkey`, not the rest of `lineitem`. At or above scale `0.01`, affected supplier counts are multiples of three from 102 through 240 (`floor(10000 × scale_factor)`); for 231, 234, 237, and 240 the change occurs only when the part count exceeds 20 times the supplier count. Keep cached outputs from the two behaviors separate at affected scales.

## Write a small dataset

```python
import benchbox_datagen as dg

counts = dg.row_counts("tpch", 0.01)
files = dg.write_tables(
    "tpch", 0.01, "out/tpch", format="tbl", tables=["lineitem"], parts=2,
)
print(counts["lineitem"], [file.path for file in files])
```

Every table except `nation` and `region` splits. Use `parts=1` to stream those two tables; the multipart writer emits each once, with no part suffix. See [distributed generation](../distributed-generation.md) for one-based part selection, [output formats](../output-formats.md) and [data layout](../data-layout.md) for writer controls, or the [Python API](../reference/python-api.md) for signatures.

Base tables, [refresh sets](../reference/refresh-sets.md), and [query generation](../reference/query-generation.md) are separate operations. TPC-H refresh does not accept `rng_seed`; query rendering requires caller-supplied templates and `dists.dss`.
