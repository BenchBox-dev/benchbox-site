---
tags: [reference, cli, data]
---

<span id="cli-datagen"></span>

# `datagen` - Data Generation

Generate benchmark data files without running queries. To split tables on one machine and load them in the same run, use [`benchbox run --file-layout parts=N`](../../usage/organized-data-generation.md#several-files-for-one-table). To assign specific slices to workers yourself, [generate selected parts](#generate-selected-parts).

For direct control over Parquet files or an Arrow stream in Python, use the
[standalone `benchbox-datagen` library](../../datagen/index.md). Its options are not CLI flags.

## Basic Syntax

```bash
benchbox datagen --benchmark <name> --scale <sf> [OPTIONS]
```

## Options

**Required for generation:** Omit both options when verifying a directory.

- `--benchmark TEXT`: Benchmark name (e.g., `tpch`, `tpcds`, `clickbench`)
- `--scale FLOAT`: Scale factor for data generation

**Optional:**

- `--output PATH`: Output directory for generated data
- `--format [parquet|csv|json|delta|iceberg]`: Data format. Omit it for the generator's delimited output. In BenchBox 0.6.0 this option has no effect.
  - `parquet`: TPC-H, TPC-DS, TPC-DS OBT, SSB, TPC-H Skew, H2ODB, Vector Search, CoffeeShop, ClickBench, synthetic Join Order, AMPLab, TSBS DevOps, synthetic NYC Taxi and FlightData, Read Primitives, Write Primitives, Transaction Primitives, Data Vault, TPC-Havoc and AI Primitives write Parquet directly. Write Primitives and Transaction Primitives also write the CSV files that their bulk-load tests read. TPC-DI generates text inputs; request conversion when you load them with `benchbox run`.
  - `delta`, `iceberg`: Require `--datagen-part`. See [Generate selected parts](#generate-selected-parts).
  - `csv`, `json`: No effect. BenchBox prints a note and writes the default delimited output.
- `--compression CODEC`: Parquet codec with `--format parquet`, `delta` or `iceberg` (`snappy`, `gzip`, `zstd`, `none`; default `zstd`). Otherwise it sets the compression of delimited files.
- `--seed INT`: Random seed for reproducible data generation
- `--verbose, -v`: Enable verbose logging
- `--timeout SECONDS`: Stop data generation after this many seconds (exit code 124). Unset means no limit and `0` also means no limit; a negative or fractional value is a usage error

**Verification commands:**

- `--verify-digests DIR`: Check an existing dataset against its manifest without changing the files. Use the directory containing `_datagen_manifest.json`, not its parent. See [Reuse and repair](../../usage/organized-data-generation.md#reuse-and-repair).
- `--verify-parts DIR`: Check independently generated parts and publish the load manifest. This is a separate step from checking an existing dataset. See [Generate selected parts](#generate-selected-parts).

## Usage Examples

```bash
benchbox datagen --benchmark tpch --scale 0.1 --output ./data/tpch_0.1

benchbox datagen --benchmark tpcds --scale 1 --seed 42 --output ./data/tpcds_1

benchbox datagen --benchmark clickbench --scale 1 --output ./data/clickbench

benchbox datagen --benchmark tpch --scale 0.01 --output ./data --verbose
```

The commands generate TPC-H data at scale factor 0.1, TPC-DS data with a specific seed, ClickBench data, and TPC-H data with verbose logging.

## Generate selected parts

This feature needs BenchBox 0.6.1 or later.
Install the same BenchBox build and its pinned `benchbox-datagen` version on every worker.

Use this workflow when you would otherwise assign a child number to each `dbgen` or `dsdgen` process.
BenchBox writes only the requested parts. Your scheduler starts the workers. Use a shared filesystem
with advisory locks across workers and atomic renames, not an object store.

### Generate, verify and load

Try these commands on one machine. The first two write separate slices of the same dataset.
After both finish, verify the directory once and load it. The local checks do not establish that locks and renames work across machines.

```bash
benchbox datagen --benchmark tpch --scale 0.01 --datagen-part 1/4 --output ./data/tpch_sf001
benchbox datagen --benchmark tpch --scale 0.01 --datagen-part 2-4/4 --output ./data/tpch_sf001
benchbox datagen --verify-parts ./data/tpch_sf001
benchbox run --platform duckdb --benchmark tpch --scale 0.01 --output ./data/tpch_sf001 --phases load --compression none
```

`K/N` selects part K of N. `A-B/N` includes both endpoints. Start at 1 and choose at least two parts.
For four nodes with eight cores each, try 32 parts and give each node eight: `1-8/32`, `9-16/32`,
`17-24/32` and `25-32/32`. Use the directory printed by the generator: it adds the benchmark and scale
suffix if needed. Keep the part stamps alongside the data.

Verification checks the part assignments, generation settings, row totals, file sizes and SHA-256 digests.
Only a complete set gets a load manifest. A normal run refuses unverified or incompatible parts instead
of regenerating over them. Do not combine `--verify-parts` with generation flags.

### Retry a worker

Repeat the same command, or request just the failed part. With the same generator, benchmark, scale,
seed, settings and N, changing the worker assignments preserves file names, sizes and bytes.
For example, part 3 still owns `lineitem.tbl.3` whether you request `3/4` or `2-4/4`.
Matching files retain their modification times. A retry repairs only missing or damaged files owned by the
requested parts. Do not delete stamps or overwrite unrelated files. Verify again before loading.

### Which tables split?

- TPC-H splits all tables except `nation` and `region`. Part 1 writes whole tables without a part suffix.
- TPC-DS splits tables with at least a million source rows. At scale 1 only `customer_demographics`
  and `inventory` split. Part 1 can therefore have much more work.
- SSB keeps `date` whole, `tpch_skew` keeps `nation` and `region` whole, `vector_search` keeps
  `vector_queries` whole and `coffeeshop` splits only `order_lines`.
- `amplab`, `clickbench`, `h2odb`, `joinorder_synthetic`, `tsbs_devops` and synthetic `flightdata`
  split all tables. Only the last two accept `--seed`. FlightData requires scale below 0.1.

See the [generator's split rules](../../datagen/distributed-generation.md#splitting-into-parts).
Parts are uncompressed delimited files. To write them for Delta Lake or Iceberg instead, add `--format delta` or
`--format iceberg` to every command that generates parts, and load with the same `--table-format`. Those parts must be
written to one shared directory. You cannot copy them together, move the verified dataset or use `replace-part-set` on it.

For Delta Lake and Iceberg, the workers write files, not committed tables. Wait until `--verify-parts`
finishes before reading any table. If verification stops partway through, run it again. If it reports a
damaged file, retry that part first. Repair creates a new table version and keeps the older files. If another
tool changed the table metadata, use a fresh directory instead of changing the log or expiring snapshots.
CoffeeShop parts require Iceberg for `order_time`; Delta Lake has no time-of-day type.

Use native generation and default benchmark settings. `benchbox datagen --datagen-part` requires
`--output` and refuses `--format parquet`, `csv` or `json`. For a plain Parquet split on one machine,
use `benchbox run --table-format parquet --file-layout parts=N`. Do not request Zstandard compression
for independent delimited parts. A Parquet codec for Delta Lake or Iceberg does not compress delimited files.

Part mode does not accept `--benchmark-option`, the legacy generator, TPC-DI, TPC-DS OBT, downloads,
dry runs or phases other than generation. TPC-H Skew uses moderate skew, and Vector Search uses
128 dimensions. Part mode does not substitute synthetic data for a download. Check the
[generator catalogue](../../datagen/generators/index.md) for workload-specific scale limits.

### Spark and performance

Assign a logical part number to each task, not to an executor. A retry may run elsewhere. For Spark-managed
Parquet, use the [Arrow recipe](../../datagen/distributed-generation.md#spark) instead.
Spark chooses its own file names and sizes. Compare rows, not file digests, and do not run `--verify-parts`
on Spark output.

Two local Spark executors reproduced the TPC-H rows after task retries. That does not test a network mount.
In separate TPC-DS scale 10 measurements on one 10-core Mac with four parts, one worker took 75 seconds
to generate the files and four took 30 seconds, before verification. The ordinary local writer was faster
on that host. Measure on your storage before choosing a worker count.

### Replace a verified set offline

For different settings, generate and verify a new set in a sibling directory on the same filesystem.
Stop all readers and writers. Record the SHA-256 of the **current** `_datagen_manifest.json` and use it
as `OLD_SHA256` below. The switch keeps the old directory as a backup.

```bash
benchbox replace-part-set ./data/tpch_sf001 --with ./data/incoming --expect-manifest-sha256 "$OLD_SHA256" --readers-stopped
```

If interrupted, keep readers stopped. Use `benchbox replace-part-set ./data/tpch_sf001 --recover complete --readers-stopped`
to finish, or replace `complete` with `rollback` to restore the previous set. Do not remove the recovery
journal or the backup. Verify the active directory before resuming loads.

## Notes for ordinary generation

- Internally invokes `benchbox run --phases generate` with a dummy platform. No database connection is needed.
- `--timeout` is the run time limit described in [Run Time Limit](run.md#run-time-limit). `datagen` hands it to `benchbox run --phases generate`, so when the option is omitted `execution.timeout_seconds` from the config file applies, and an invalid value there is a usage error. At the limit a running `dbgen` or `dsdgen` is ended together with its process group. Generators that start no such program, such as the Python generators of the other benchmarks, are not interrupted and finish first. If the command has not stopped 30 seconds after the limit, BenchBox writes the partial result and exits with code 124. Data left by a generator that was stopped part way is not reused: BenchBox regenerates it on the next run.
- Generated data can be reused across multiple benchmark runs by pointing `--output` to a shared location, or by using `benchbox run --global-cache`.

## Related

- [run](run.md) - Run full benchmarks including data generation
