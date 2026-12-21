---
tags: [reference, data]
---

# TSBS DevOps synthetic data

`tsbs_devops` generates host metadata and time-series metrics for the [TSBS DevOps benchmark](../../benchmarks/tsbs-devops.md). It follows BenchBox's legacy synthetic schema and metric formulas. It neither downloads monitoring data nor reproduces the legacy random stream byte for byte.

## Configure hosts and timestamps

Pass the same `options` dictionary to the metadata and generation calls. The default seed is `42`; changing the seed does not change counts.

| Option | Default | Accepted values and effect |
| --- | --- | --- |
| `num_hosts` | `max(10, floor(100 * SF))` | Positive integer. Replaces the scale-derived host count, including its minimum. |
| `duration_days` | `2` | Integer from 1 through 36,500. Each day contributes 86,400 seconds to the duration. |
| `interval_seconds` | `10` | Integer from 1 through the duration in seconds. Sets the gap between successive samples. |
| `start_time` | `2024-01-01 00:00:00` | A Python `datetime` or a string accepted by `datetime.fromisoformat` after stripping whitespace. A date alone starts at midnight. Timezone and UTC offset are ignored; the wall-clock fields are used as given. All sample timestamps must fit in years 1–9999. |

Invalid options raise `ValueError`; in particular, zero does not mean “use the default” as it did for some legacy settings. The upper scale limit is constrained by the host count and the largest table's row count, with room for the final block boundary.

Let `H` be the host count and `T = floor(duration_days * 86,400 / interval_seconds)` the number of samples per series. By default `T` is 17,280. The first sample is at `start_time`; the last is `T - 1` intervals later. Without a host override, all scales below `0.1` have the same counts as `0.1`, and at scale `1` there are 100 hosts.

## Tables and schema

All fields are nullable in Arrow. In the column lists, `#` denotes `int64`, `$` denotes `float64`, `@` denotes timezone-free `timestamp[us]`, and unmarked fields are `utf8`.

| Table | Rows | Series layout | Ordered columns |
| --- | ---: | --- | --- |
| `tags` | `H` | One row per host | `hostname region datacenter rack os arch team service service_version service_environment` |
| `cpu` | `H * T` | One series per host | `time@ hostname usage_user$ usage_system$ usage_idle$ usage_nice$ usage_iowait$ usage_irq$ usage_softirq$ usage_steal$ usage_guest$ usage_guest_nice$` |
| `mem` | `H * T` | One series per host | `time@ hostname total# available# used# free# cached# buffered# used_percent$ available_percent$` |
| `disk` | `2 * H * T` | Devices `sda` then `sdb` per host | `time@ hostname device reads_completed# reads_merged# sectors_read# read_time_ms# writes_completed# writes_merged# sectors_written# write_time_ms# io_in_progress# io_time_ms# weighted_io_time_ms#` |
| `net` | `2 * H * T` | Interfaces `eth0` then `lo` per host | `time@ hostname interface bytes_recv# bytes_sent# packets_recv# packets_sent# err_in# err_out# drop_in# drop_out#` |

Metric tables are ordered by host, then by device or interface where applicable, then by timestamp within the series. Host names run from `host_0` to `host_{H-1}`. Region, datacenter, and rack cycle with the host index; other tags are drawn from their respective value sets. `key_ranges` is empty because the identifying fields are hostnames and timestamps, with devices or interfaces distinguishing series on the same host.

## Metric behavior and output

CPU and memory have per-host baselines: base CPU load, memory size, and base memory utilization. CPU's daily pattern follows each timestamp's hour of day, so moving the start to another hour changes the pattern from the first sample. Memory's garbage-collection drop remains every 360 samples even when you change the interval; its trend follows position in the series. Cumulative disk and network counters continue from the beginning of their own series, not from the beginning of the output part that contains them.

All five tables split. Request delimited output with `format="tbl"`; for TSBS DevOps this writes comma-separated `.csv` with a header and timestamps printed as `YYYY-MM-DD HH:MM:SS`. CPU and memory doubles are rounded to two decimals before output, so CSV and Parquet agree on the metric values. When using separate benchmark queries, match the query time window and host selection to your generated data. For example, parameters drawn for the default 10-host workload can reference nonexistent hosts if you override `num_hosts` to a smaller value.

```python
import benchbox_datagen as dg

options = {"num_hosts": 2, "duration_days": 1, "interval_seconds": 3600}
files = dg.write_tables(
    "tsbs_devops", 0.01, "tsbs-small", format="tbl", options=options
)
for file in files:
    print(file.table, file.rows)
```

See the [Python API](../reference/python-api.md), [query generation](../reference/query-generation.md), [distributed generation](../distributed-generation.md), and [output formats](../output-formats.md).
