---
tags: [reference, data]
---

# CoffeeShop data generator

Use `coffeeshop` to generate the store, product and order-line data for the [CoffeeShop benchmark](../../benchmarks/coffeeshop.md). Fixed seed data and repeating patterns replace random sampling. The `seed` argument is accepted but has no effect. No generator options are accepted other than `None` or an empty dictionary.

## Tables and scale

| Table | Rows | Contents |
| --- | --- | --- |
| `dim_locations` | 1,000 | 500 South, 250 Southeast and 250 West locations, independent of scale. |
| `dim_products` | 26 | 13 products in each of two availability windows: 2022-01-01 through 2023-02-28 and 2023-03-01 through 2024-12-31, independent of scale. |
| `order_lines` | Depends on scale | One to five lines for each order from 2023-01-01 through 2024-12-31. |

For a positive, finite scale factor `SF`, the order count is `N = max(1, round(8,500,000 * SF))`, with ties rounded to even and a maximum of `2^53` rounded orders. Each 100-order cycle has 60 one-line orders, then 30 two-line orders, 5 three-line orders, 4 four-line orders and 1 five-line order. The table therefore has `156 * floor(N / 100)` rows plus the lines from the first `N mod 100` orders of the cycle. At SF 1 there are 8,500,000 orders and 13,260,000 lines.

All columns are nullable in the Arrow schema. The following lists use file order; `text` means Arrow `utf8` and `date` means `date32`.

| Table | Columns |
| --- | --- |
| `dim_locations` | `record_id` (`int64`), `location_id` (text), `city` (text), `state` (text), `country` (text), `region` (text). |
| `dim_products` | `record_id` (`int64`), `product_id` (`int64`), `name` (text), `category` (text), `subcategory` (text), `standard_cost` (`decimal128(8, 2)`), `standard_price` (`decimal128(8, 2)`), `from_date` (date), `to_date` (date). |
| `order_lines` | `order_id` (`int64`), `line_number` (`int64`), `location_record_id` (`int64`), `location_id` (text), `product_record_id` (`int64`), `product_id` (`int64`), `order_date` (date), `order_time` (text), `quantity` (`int64`), `unit_price` (`decimal128(8, 2)`), `total_price` (`decimal128(10, 2)`), `region` (text). |

`order_lines.location_record_id` and `order_lines.product_record_id` reference the dimension tables' `record_id` columns. `key_ranges` reports the minimum and maximum for these four columns, based on the dimension data rather than which records appear in a small fact table.

## Order and price rules

Orders, numbered from 1, are assigned to days, regions and locations by largest-remainder apportionment. Month weights from January through December are `0.82, 0.85, 0.95, 1.00, 1.05, 0.98, 0.90, 0.92, 1.08, 1.15, 1.22, 1.38`, with a linear trend from 0.85 to 1.20 across the period. The region weights are 1.25 for South, 1.10 for Southeast and 0.90 for West; locations within a region have equal weight. Weight sums follow legacy Python 3.12 arithmetic.

Order times follow a fixed cycle. The times and their counts per 100 orders are `06:45` × 4, `07:30` × 14, `08:15` × 16, `09:00` × 8, `11:00` × 6, `12:15` × 10, `14:00` × 8, `16:00` × 12, `18:30` × 12, `20:00` × 6 and `21:15` × 4. Line subcategory and quantity likewise follow fixed patterns: 60 Coffee, 25 Pastries and 15 Tea per 100 lines, and quantities 1 through 5 with counts 55, 30, 10, 4 and 1. Products rotate within each availability window and subcategory.

The price multiplier cycle uses 0.97, 0.99, 1.00, 1.02 and 1.04 with respective counts 5, 10, 20, 10 and 5. Unit price is `round(standard_price * multiplier, 2)` using the legacy binary floating-point rounding; total price is unit price times quantity in exact cents.

## Output and parts

Only `order_lines` splits. The dimension tables are written whole, by the selection containing part 1 when writing selected parts. The default output is Parquet. With `format="tbl"`, the files are `.csv`, comma-separated without headers and with two decimal places for prices. The delimited data matches the legacy output apart from LF in place of CRLF. `order_time` is `HH:MM:SS` text in Arrow and Parquet; cast it to SQL `TIME` when a query needs time semantics. See [Output formats](../output-formats.md) and [Distributed generation](../distributed-generation.md).

## Example

Write the dimensions and a small order set using the [Python API](../reference/python-api.md):

```python
import benchbox_datagen as dg

for file in dg.write_tables("coffeeshop", 0.00001, "tiny-coffeeshop", format="tbl"):
    print(file.table, file.rows)
```
