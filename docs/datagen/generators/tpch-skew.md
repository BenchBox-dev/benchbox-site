---
tags: [reference, data]
---

# TPC-H Skew data generator

Use `tpch_skew` to generate [TPC-H Skew benchmark](../../benchmarks/tpch-skew.md) data. It starts with the library's [TPC-H](../../benchmarks/tpc-h.md) stream and replaces selected columns as rows are generated, without intermediate files. Skew changes distributions, not table sizes or schemas. The result is a workload variant, not official TPC-H reference data. In particular, `l_partkey` and `l_suppkey` can be redrawn separately; do not assume their pair matches a row in unchanged `partsupp`.

## Tables, scale and parts

Columns, order, Arrow types and nullability match `tpch` exactly. The Arrow schema uses `int64` for integer columns, `decimal128(15, 2)` for decimals, `date32` for dates and `utf8` for text. Only the `nation` and `region` comments are nullable.

| Table | Columns | Rows at SF 1 |
| --- | ---: | ---: |
| `customer` | 8 | 150,000 |
| `lineitem` | 16 | 6,001,215 |
| `nation` | 4 | 25 |
| `orders` | 9 | 1,500,000 |
| `part` | 9 | 200,000 |
| `partsupp` | 5 | 800,000 |
| `region` | 3 | 5 |
| `supplier` | 7 | 10,000 |

`row_counts`, `table_scales` and `key_ranges` match `tpch` at the requested scale. Use `row_counts` for the exact line count rather than assuming four lines per order. The generator has no separate scale cap and does not materialize the complete dataset. As in `tpch`, `partsupp` and `lineitem` require at least four suppliers: `floor(10,000 * SF) >= 4`.

All tables except `nation` and `region` split into parts. The output formats are Parquet and headerless, pipe-delimited `.tbl`. The delimited `lineitem` quantity has two decimal places (for example, `17.00`), whereas `tpch` writes that field as an integer. This formatting difference remains even with the `none` preset. Each replaced column is sampled independently by block for a given seed (default 42), so writing separate parts does not change their values. See [Distributed generation](../distributed-generation.md) and [Output formats](../output-formats.md).

## Presets and overrides

Omitting `options` (or passing `{}`) selects `moderate`. Set `options={"preset": "heavy"}` to choose a different preset. Other keys override individual fields of the selected preset. If a nonempty dictionary omits `preset`, it starts from the custom configuration: all column skews are 0, `skew_factor` is 0.5, `distribution_type` is `zipfian`, attribute and join skew are enabled, and temporal skew is disabled. `enable_hot_periods` defaults to `False`, `hot_period_intensity` to 0.5, and `concentration_start` and `concentration_end` to 0.7 and 1.0.

The table shows the effective column skews for every preset. A dash means zero. All presets except `none` default to Zipfian for non-date columns, with attribute and join skew enabled. `none` uses `uniform` and disables all three effective switches, leaving the `tpch` values intact. `heavy`, `extreme` and `realistic` enable temporal skew, but only the first two have nonzero effective date options.

| Option | Column and replacement domain | `none` | `light` | `moderate` | `heavy` | `extreme` | `realistic` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `customer_nation_skew` | `c_nationkey`, 0–24 | — | 0.2 | 0.5 | 0.8 | 1.0 | 0.7 |
| `customer_segment_skew` | `c_mktsegment`, five segments | — | — | 0.4 | 0.7 | 0.9 | 0.5 |
| `supplier_nation_skew` | `s_nationkey`, 0–24 | — | — | — | 0.6 | 0.9 | — |
| `part_brand_skew` | `p_brand`, 25 brands from `Brand#11` to `Brand#55` | — | 0.2 | 0.5 | 0.8 | 1.0 | 0.8 |
| `part_type_skew` | `p_type`, legacy list of 20 types | — | — | 0.3 | 0.6 | 0.8 | 0.4 |
| `part_container_skew` | `p_container`, legacy list of 25 containers | — | — | — | — | 0.7 | — |
| `order_priority_skew` | `o_orderpriority`, five priorities | — | — | 0.3 | 0.5 | 0.7 | — |
| `shipmode_skew` | `l_shipmode`, seven ship modes | — | 0.15 | 0.4 | 0.7 | 0.9 | 0.6 |
| `returnflag_skew` | `l_returnflag`, `N`, `R`, `A` | — | — | — | — | — | — |
| `customer_order_skew` | `o_custkey`, 1 through `max(1, floor(150,000 * SF))` | — | 0.2 | 0.5 | 0.8 | 1.0 | 0.7 |
| `part_popularity_skew` | `l_partkey`, 1 through `max(1, floor(200,000 * SF))` | — | 0.2 | 0.5 | 0.8 | 1.0 | 0.8 |
| `supplier_volume_skew` | `l_suppkey`, 1 through `max(1, floor(10,000 * SF))` | — | — | 0.4 | 0.7 | 0.9 | 0.6 |
| `order_date_skew` | `o_orderdate`, date formula below | — | — | — | 0.6 | 0.8 | — |
| `ship_date_seasonality` | `l_shipdate`, date formula below | — | — | — | — | — | — |

A zero leaves the column unchanged. `enable_join_skew` gates `o_custkey`, `l_partkey` and `l_suppkey`. `enable_attribute_skew` gates `o_orderpriority`, `l_shipmode` and `l_returnflag`. `enable_temporal_skew` gates `o_orderdate` and `l_shipdate`. The `customer`, `supplier` and `part` options act on their own, regardless of these switches. Unlisted columns and the complete `nation`, `region` and `partsupp` tables retain their TPC-H values. Under `moderate`, `supplier` also remains unchanged. Those four tables match the base delimited output byte for byte in single-file output.

The library accepts these legacy fields, but they do not change the generated data: `skew_factor`, `supplier_region_skew`, `order_status_skew`, `partsupp_skew`, `lineitem_per_order_skew`, `order_recency_skew`, `enable_hot_periods`, `hot_period_intensity`, `concentration_start` and `concentration_end`. In particular, `skew_factor` is not a multiplier for the individual skews. All numeric options must be in `[0, 1]`, with `concentration_start <= concentration_end`. The `enable_*` options take Booleans. Unknown options or invalid values raise `ValueError`.

## Distributions

`distribution_type` controls replacements of keys and text fields with positive skew `s`:

- `zipfian`: sample a Zipf rank with exponent `2 * s`. The legacy floating-point rank projection can map adjacent ranks to the same key at some domain sizes.
- `normal`: draw `x` from a normal distribution with mean 0.5 and standard deviation `max(0.05, 0.5 * (1 - s))`, then clamp `x` to `[0, 1]`.
- `exponential`: draw `w` at rate `0.5 + 4.5 * s` and set `x = w / (w + 1)`.
- `uniform`: draw `x` uniformly. This replaces an enabled column with a uniform draw; it does not preserve the original TPC-H values as the `none` preset does.

For the last three choices, `floor(x * n)` selects an index clamped to the `n` values of the domain. Date replacements ignore `distribution_type`: draw `w` at exponential rate `0.5 + 4 * s`, set `x = w / (w + 1)`, then add `floor((1 - x) * 2556)` days to `1992-01-01`. Replacing dates does not recompute related fields. The legacy rules are reproduced, not the legacy random stream.

## Example

Write a small orders table with the moderate preset but a stronger priority skew. Use the same options to inspect and generate that dataset with the [Python API](../reference/python-api.md).

```python
import benchbox_datagen as dg

scale = 0.001
options = {"preset": "moderate", "order_priority_skew": 0.75}
print(dg.row_counts("tpch_skew", scale, options=options)["orders"])
dg.write_tables("tpch_skew", scale, "tiny-skew", tables=["orders"], options=options)
```
