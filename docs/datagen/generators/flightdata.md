---
tags: [reference, data]
---

# FlightData synthetic data

`flightdata` generates domestic flight records for the [FlightData benchmark](../../benchmarks/flightdata.md). The flights follow BenchBox's legacy synthetic fallback, not the Bureau of Transportation Statistics (BTS) records. This generator never downloads BTS data, even above scale factor `0.1`, where the legacy benchmark can take its download path. The airlines and airports lookups are the bundled legacy reference tables.

## Month window and counts

Starting in December 2024 and moving backward, the generator selects `max(1, round(41 * SF))` published months, rounding ties to the nearest even integer. It caps the window at 327 months (about `SF 8`). The window excludes all of 1990–1999 and January–September 1987, so its earliest possible month is October 1987. The count includes at least one month even at a very small positive scale.

Each month has a baseline `daily` flight count drawn from 18,000–25,000 inclusive (5,000–12,000 in 2020 and 12,000–18,000 in 2021). A weekday contributes `daily` rows; a Saturday or Sunday contributes `floor(0.85 * daily)`. Unlike the legacy generator, which draws the baseline from its seeded stream, the library derives it from the year and month alone. Summing the daily counts over the chosen months gives a seed-independent `flights` count. `flight_id` runs from 1 in month-window order and is reported by `key_ranges`.

## Tables and schema

All fields are nullable in Arrow. The fields below are listed in file order; a type in parentheses applies to the preceding field or group.

| Table | Rows | Columns and Arrow types |
| --- | ---: | --- |
| `airlines` | 25 | `code`, `name` (`utf8`) |
| `airports` | 50 | `code`, `name`, `city`, `state` (`utf8`); `latitude`, `longitude` (`float64`) |
| `flights` | Sum over the selected days | `flight_id` (`int64`); `flight_date` (`date32`); `year`, `month`, `day_of_month`, `day_of_week` (`int64`); `reporting_airline` (`utf8`); `flight_number` (`int64`); `origin`, `dest` (`utf8`); `crs_dep_time` (`int64`); `dep_time`, `dep_delay` (`float64`); `crs_arr_time` (`int64`); `arr_time`, `arr_delay` (`float64`); `cancelled` (`int64`); `cancellation_code` (`utf8`); `diverted` (`int64`); `crs_elapsed_time`, `actual_elapsed_time`, `air_time`, `distance`, `carrier_delay`, `weather_delay`, `nas_delay`, `security_delay`, `late_aircraft_delay` (`float64`) |

Each flight draws from ten carriers and thirty origin airports, with a destination different from the origin. Fifteen directed routes have fixed distances; other pairs draw 200–2,500 miles for each flight. Cancellation probability is 3% in December through February and 1.5% otherwise. Cancelled flights have a cancellation code and null actual times, delays, and delay causes. The delay mixture is 22% exponential with a mean of 25 minutes, capped at 300, and otherwise uniform from −10 to 15 minutes. Arrival delay can reflect recovery in flight; diversions occur with probability 0.3%. The five delay causes are supplied only when arrival delay exceeds 15 minutes.

## Generate data

The default seed is `42`. There is no `end_year` option, and the library does not automatically create monthly files like the legacy generator did at 41 months or more. By default there is one file per table: `flights.csv`, `airlines.csv`, and `airports.csv` in CSV mode, or the corresponding `.parquet` files. All three tables support explicit `parts` splitting; those parts are not calendar months. CSV has a header, ISO calendar dates and empty fields for nulls. Actual clock times, scheduled elapsed time and distance print without a decimal point; delay columns, actual elapsed time and air time print with one decimal place.

```python
import benchbox_datagen as dg

counts = dg.row_counts("flightdata", 0.01)
stream = dg.generate_table("flightdata", "airlines", 0.01)
print(counts["flights"], counts["airlines"], type(stream).__name__)
```

See the [Python API](../reference/python-api.md), [distributed generation](../distributed-generation.md), and [output formats](../output-formats.md).
