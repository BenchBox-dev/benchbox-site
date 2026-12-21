---
tags: [reference, data]
---

# NYC Taxi synthetic data

`nyctaxi` generates the four trip tables for the [NYC Taxi benchmark](../../benchmarks/nyctaxi.md) and supplies the bundled `taxi_zones` lookup. Trips follow BenchBox's synthetic fallback, not records downloaded from the Taxi and Limousine Commission (TLC). The library does not fetch TLC Parquet files and always makes all five tables available. For a yellow-only workload, load only `taxi_zones` and `trips`.

## Month window and row counts

For scale factor `SF`, let `rate = min(1, SF / 10)`. A trip table gets a budget of `max(minimum, floor(monthly * rate * 100))` rows per covered month, multiplied by the number of covered months. Pickup months are drawn uniformly within that window, so the actual count of pickups in any given month can differ from the budget and the rows are not sorted by time.

| Table | `monthly` | `minimum` | Coverage in 2019 | Rows at `SF = 1` |
| --- | ---: | ---: | --- | ---: |
| `taxi_zones` | — | — | Static lookup | 265 |
| `trips` (yellow taxi) | 10,000 | 100 | January–December | 1,200,000 |
| `green_trips` | 2,000 | 50 | January–December | 240,000 |
| `hvfhv_trips` (high-volume for-hire) | 25,000 | 100 | February–December | 2,750,000 |
| `fhv_trips` (for-hire) | 1,000 | 25 | January–December | 120,000 |

February is the first month the TLC published high-volume for-hire data. Counts are independent of the seed and saturate at `SF = 10`. Each trip table numbers `trip_id` from zero. `key_ranges` reports those IDs and `taxi_zones.location_id` from 1 to 265, but not the trip location columns: a small trip table need not cover every zone.

## Schema

Columns are listed in file order. Type markers denote Arrow types: `#` is `int64`, `$` is `float64`, `@` is `timestamp[us]` without a timezone, and unmarked columns are `utf8`. All fields are nullable in Arrow.

| Table | Columns |
| --- | --- |
| `taxi_zones` | `location_id# borough zone service_zone` |
| `trips` | `trip_id# vendor_id# pickup_datetime@ dropoff_datetime@ passenger_count$ trip_distance$ pickup_location_id# dropoff_location_id# rate_code_id$ store_and_fwd_flag payment_type# fare_amount$ extra$ mta_tax$ tip_amount$ tolls_amount$ improvement_surcharge$ congestion_surcharge$ airport_fee$ total_amount$` |
| `green_trips` | `trip_id# vendor_id# pickup_datetime@ dropoff_datetime@ store_and_fwd_flag rate_code_id$ pickup_location_id# dropoff_location_id# passenger_count$ trip_distance$ fare_amount$ extra$ mta_tax$ tip_amount$ tolls_amount$ ehail_fee$ improvement_surcharge$ total_amount$ payment_type# trip_type# congestion_surcharge$` |
| `hvfhv_trips` | `trip_id# hvfhs_license_num dispatching_base_num originating_base_num request_datetime@ on_scene_datetime@ pickup_datetime@ dropoff_datetime@ pickup_location_id# dropoff_location_id# trip_miles$ trip_time# base_passenger_fare$ tolls$ bcf$ sales_tax$ congestion_surcharge$ airport_fee$ tips$ driver_pay$ shared_request_flag shared_match_flag access_a_ride_flag wav_request_flag wav_match_flag` |
| `fhv_trips` | `trip_id# dispatching_base_num affiliated_base_number pickup_datetime@ dropoff_datetime@ pickup_location_id# dropoff_location_id# sr_flag` |

## Value rules

Pickups use a per-type hour list and draw a minute and a day from 1 to 28. Trip duration is an offset plus an exponential draw, truncated to whole minutes. Distance, where present, is an exponential draw in miles with a 0.1-mile minimum.

| Service | Duration offset and exponential mean, in minutes | Distance mean, in miles | Pickup and drop-off zones |
| --- | --- | ---: | --- |
| Yellow | 10, 15 | 3 | Popular zones |
| Green | 8, 12 | 2.5 | Outer borough zones |
| High-volume for-hire | 8, 18 | 4.5 | Uniform from 1 to 262 |
| For-hire | 12, 18 | — | Uniform from 1 to 262 |

Yellow and green metered fares are `2.50 + 2.50 * miles + 0.35 * minutes`. An extra is drawn below 2.00 for yellow or 1.00 for green; a 15% tip is charged on 70% or 65% of trips, respectively. Tolls occur with probability 10%, with the amount drawn below 5.00 for yellow or 4.00 for green. The total is `1.2 * fare` for yellow and `1.18 * fare` for green, not a sum of the separately generated fees.

High-volume base fare is `2.50 + 1.80 * miles + 0.30 * minutes`; a multiplier from 1.5 to 2.5 applies on 15% of trips. `bcf` is 2.5% of base fare, `sales_tax` is 8.9%, and `driver_pay` is 60%. Licenses `HV0003`, `HV0005`, `HV0002`, and `HV0004` have weights 55%, 30%, 10%, and 5%. Request time precedes pickup by `floor(2 + Exponential(mean=5))` minutes, on-scene time equals pickup time, and `trip_time` is in seconds. Monetary fields are rounded to two decimals in both CSV and Parquet.

## Generate data

The default seed is `42`; the random stream differs from the legacy synthetic fallback. The legacy `year`, `months`, and `taxi_types` overrides are not library options. To select a subset of tables, call `generate_table` for each one you need. All five tables split into parts, not by month. CSV uses a header with `trip_id` first for trip tables, `YYYY-MM-DD HH:MM:SS` timestamps, and two decimal places for money. The `float64` passenger and rate code fields print without a decimal point.

```python
import benchbox_datagen as dg

counts = dg.row_counts("nyctaxi", 0.00001)
stream = dg.generate_table("nyctaxi", "trips", 0.00001)
print(counts["trips"], type(stream).__name__)
```

See the [Python API](../reference/python-api.md), [query generation](../reference/query-generation.md), [distributed generation](../distributed-generation.md), and [output formats](../output-formats.md).
