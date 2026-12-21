---
tags: [reference, data]
---

# H2ODB data generator

Use `h2odb` to generate synthetic New York City taxi trips for the [H2ODB benchmark](../../benchmarks/h2odb.md). This is generated data, not a sample of actual trips. The table follows the legacy BenchBox generator's schema and value distributions, but uses a different random stream; do not expect the same rows for the same seed.

## Table and scale

`trips` has `max(1, floor(10,000,000 * SF))` rows. The minimum of one row differs from legacy truncation at very small positive scales. The scale must be positive and finite, and the row count cannot exceed `2^53`. The default seed is 42; changing it changes values, not row counts. No generator options are accepted other than `None` or an empty dictionary.

All 22 columns are nullable in the Arrow schema, matching the legacy DDL. The following table lists the columns in file order.

| Column | Arrow type | Generated value |
| --- | --- | --- |
| `vendor_id` | `int64` | Uniform 1–2. |
| `pickup_datetime` | `timestamp[us]` | Uniform day from 2015-01-01 through 2019-12-31; weighted hour and uniform minute and second. |
| `dropoff_datetime` | `timestamp[us]` | Pickup plus a uniformly selected 5–120 minutes. |
| `passenger_count` | `int64` | 1–6 with weights 70, 15, 8, 4, 2, 1. |
| `trip_distance` | `decimal128(8, 2)` | `69 * sqrt(dlat^2 + dlon^2)` rounded to two decimals and clamped to 0.10–50.00. |
| `pickup_longitude` | `decimal128(18, 14)` | Uniform on the longitude grid. |
| `pickup_latitude` | `decimal128(18, 14)` | Uniform on the latitude grid. |
| `rate_code_id` | `int64` | Uniform 1–6. |
| `store_and_fwd_flag` | `utf8` | `Y` in 5% of rows, otherwise `N`. |
| `dropoff_longitude` | `decimal128(18, 14)` | Uniform on the longitude grid. |
| `dropoff_latitude` | `decimal128(18, 14)` | Uniform on the latitude grid. |
| `payment_type` | `int64` | Uniform 1–4. |
| `fare_amount` | `decimal128(8, 2)` | `2.50 + 2.50 * trip_distance`, rounded to cents. |
| `extra` | `decimal128(8, 2)` | Uniform pick from 0.00, 0.50, 1.00. |
| `mta_tax` | `decimal128(8, 2)` | 0.50. |
| `tip_amount` | `decimal128(8, 2)` | Fare times a uniform draw from 0.10–0.25, rounded to cents, if `payment_type` is 1; otherwise 0.00. |
| `tolls_amount` | `decimal128(8, 2)` | 0.00, 5.54 or 8.50, with weights 90, 7, 3. |
| `improvement_surcharge` | `decimal128(8, 2)` | 0.30. |
| `total_amount` | `decimal128(8, 2)` | Exact sum of fare, extra, tax, tip, tolls and both surcharges. |
| `pickup_location_id` | `int64` | Uniform 1–263. |
| `dropoff_location_id` | `int64` | Uniform 1–263. |
| `congestion_surcharge` | `decimal128(8, 2)` | 0.00 or 2.50, with weights 70, 30. |

The coordinate grids have six decimal places: longitude −74.2591 to −73.7004, latitude 40.4774 to 40.9176. Distance uses the differences between pickup and dropoff coordinates and rounds halfway cases to even, as do fare and tip. The relative pickup-hour weights, starting at midnight, are `2, 1, 1, 1, 2, 3, 5, 7, 8, 9, 9, 8, 8, 8, 8, 9, 10, 11, 10, 9, 8, 6, 4, 3`. The table has no declared primary or foreign keys, and `key_ranges` is empty.

## Output and parts

The default output is `trips.parquet`, with exact decimal types. With `format="tbl"`, `trips.tbl` uses pipes, no header and LF line endings. Timestamps have whole seconds and use `YYYY-MM-DD HH:MM:SS`. Decimal fields use trimmed float-style text such as `3.5` and `-73.912345`, not fixed-width decimal strings. `trips` splits into parts; the writer bounds buffering for both output formats. See [Output formats](../output-formats.md) and [Distributed generation](../distributed-generation.md).

## Example

Write 100 trips using the [Python API](../reference/python-api.md):

```python
import benchbox_datagen as dg

for file in dg.write_tables("h2odb", 0.00001, "tiny-trips", format="tbl"):
    print(file.path, file.rows)
```
