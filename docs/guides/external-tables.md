---
tags: [intermediate, guide, external-tables, cloud-storage]
---

<!-- Copyright 2026 Joe Harris / BenchBox Project. Licensed under the MIT License. -->

# External Table Mode

By default, BenchBox loads data into the platform's own tables (`--table-mode native`). With `--table-mode external`,
the platform queries files where they are, through external tables or views. Use it to measure how fast an engine reads
Parquet, Delta or Iceberg files, not how fast it reads its own storage.

External and native results answer different questions. An external query includes the work of reading the files, and
an external run has no native load to time.

## Before You Run

- Use a separate database or schema for each benchmark and each scale factor. Otherwise a run at scale factor 1 can
  replace your tables from scale factor 1000. A normal run stops when it finds a table or view that it cannot show it
  made. See [What BenchBox Protects](#what-benchbox-protects).
- Check that your source files are complete. See [Source Files](#source-files).
- Do not point `--force` at anything you want to keep. See [Forced Replacement](#forced-replacement).

### Upgrading from 0.6.1 or Earlier

A table that already matches the run is kept, except an unmarked Snowflake external table or a CSV table on managed
Spark or Glue. A table that differs can now stop the run. Drop it yourself, or use `--force` where the platform allows
it.

- **Snowflake:** BenchBox now writes a mark in the comment of each external table that it creates, and reuses or
  replaces only tables with that mark. Drop every external table that 0.6.1 or earlier made, once, even if nothing
  changed. A run stops and names the tables that you still need to drop. `--force` also replaces the benchmark-named
  ones.
- **AWS Glue:** older versions marked tables `benchbox_managed=true` without the benchmark's name. If such a table
  differs, BenchBox replaces it only when the `_benchbox.json` file in its folder names the same benchmark. Otherwise
  drop the table once.

If you upgrade from 0.6.0 or earlier:

- **DuckDB:** if BenchBox refuses a view that it made, run once with `--force`. That deletes and rebuilds the database.
- **MotherDuck and Hardcharger:** drop such a view yourself. `--force` does not do it there.
- **Saved results:** external results already in your local results database count as native. Run
  `benchbox report import` on their result files again to label them external.

## Try It Locally

This command creates views over the generated files and queries them. It needs no cloud account:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --table-mode external --phases generate,load,power
```

BenchBox adds `_external` to the names it generates for databases, schemas and database files, so an external run and
a native run never share one. Names that you set yourself are not changed.

## Supported Platforms

For [Vector Search](../benchmarks/vector-search.md#platform-support) on DuckDB
and MotherDuck, use `--table-mode native`. External CSV and Parquet views
do not preserve the fixed-width vectors these queries require.

"Not verified live" means that the feature has automated tests, but nobody has recorded a passing run on the real
service. Check row counts and a few answers before you rely on those figures.

| Platform | Source files | What you must set | Who puts the files in place | Status |
|----------|--------------|-------------------|-----------------------------|--------|
| DuckDB, Polars | Local files | Nothing | BenchBox generates them | Runs locally |
| DataFusion | Local Parquet files | `--table-format parquet`; with the default delimited files, queries fail with `No field named ...` | BenchBox generates them | Runs locally |
| MotherDuck | Files that DuckDB can read | MotherDuck credentials | BenchBox generates them | Not verified live |
| Hardcharger | Parquet, Delta, Iceberg, DuckLake or delimited text | Connection options; the server must be able to read the files. See [Hardcharger](../platforms/hardcharger.md#table-formats-and-table-modes) | BenchBox generates them | Tested on a local server |
| Redshift | Parquet, Delta or Iceberg | See [Redshift](#redshift) | You, or BenchBox with `external_table_action=create` | Not verified live |
| Athena | Parquet | `s3_bucket` or `staging_root` | BenchBox uploads them | Not verified live |
| BigQuery | Parquet; Delta and Iceberg also need `biglake_connection` | `storage_bucket` or `staging_root` | BenchBox uploads them | Not verified live |
| Azure Synapse | Parquet | `staging_root` | BenchBox uploads them | Not verified live |
| ClickHouse Cloud | Iceberg or Parquet; add `--table-format parquet` or `iceberg` | `s3_staging_url` or `gcs_staging_url` | BenchBox uploads them | Not verified live |
| Snowflake | Parquet, Delta or Iceberg | `staging_root`; Iceberg also needs `iceberg_external_volume` and `iceberg_catalog` | You, in `<staging_root>/<database>/<table>/` | Not verified live |
| Trino, Presto | Parquet | `staging_root` | You, in `<staging_root>/<table>/` | Not verified live |
| Glue, EMR Serverless, Athena Spark, Dataproc Serverless | Parquet, Delta or CSV | A staging location | BenchBox uploads them | Not verified live |
| Databricks | Parquet | `staging_root`, or the Unity Catalog volume options | BenchBox uploads them | Limited; the design is under review |

Set each option in the third column with `--platform-option`, as the Redshift examples below show. `--table-format` is an ordinary `benchbox run` option. A platform without external
support stops with an error.

## Snowflake Source Files

Snowflake external mode does not read text files such as `.tbl` or `.csv`. The run stops before it creates, stages or
drops anything. Pass `--table-format parquet` to convert the data, and stage the Parquet files yourself.

Before a `--force` run drops tables, BenchBox checks the staging folder. If it cannot read the folder, or a table has no
files there, the run stops, names the folder and the table, and keeps the old tables. None of this is verified live.

## CSV Tables on Managed Spark and Glue

Pass `--table-format csv` to register CSV files. BenchBox cannot compare the settings of an existing CSV table, so it
creates CSV tables again on every run. If it cannot show that it made such a table, the run stops instead.

The tables declare your column names, types, delimiter and header setting. The load stops if a row does not match its
table. BenchBox refuses files with a trailing delimiter. It refuses before uploading if it cannot tell how the files are
laid out. AWS Glue accepts only comma-delimited UTF-8 files with no header and no null marker. None of this is verified
live.

## Redshift

BenchBox can use external tables that you already have, or create them for you.

### Attach to Existing Tables

This is the default. BenchBox checks the tables in your external schema, counts their rows and runs the queries. It
uploads nothing and changes nothing.

```bash
benchbox run --platform redshift --benchmark tpch --scale 1 \
  --table-mode external --phases power \
  --platform-option external_schema=lake_tpch
```

Before you run it:

1. Create the external schema in Redshift, and give your user permission to use it.
2. Make sure that the schema holds every table of the benchmark, under its usual name, such as `lineitem`.
3. Set `--scale` to the scale factor of the data in those tables.

If you leave out `external_schema`, BenchBox uses your native schema name plus `_external`. If a table is missing, the
run stops and names it.

### Create the Tables

With `external_table_action=create`, BenchBox uploads the files to S3 and registers them in the AWS Glue Data Catalog:

```bash
benchbox run --platform redshift --benchmark tpch --scale 1 \
  --table-mode external --phases generate,load,power \
  --platform-option external_table_action=create \
  --platform-option external_schema=benchbox_tpch_sf1 \
  --platform-option staging_root=s3://my-bucket/benchbox \
  --platform-option iam_role=arn:aws:iam::123456789012:role/RedshiftS3Access
```

The IAM role must be attached to the cluster or workgroup, and must be able to read the bucket and use the Glue Data
Catalog. Use a different `external_schema` for each benchmark and scale factor. BenchBox replaces a table there only if
it points at a BenchBox upload of the same benchmark. A run at another scale factor in the same schema replaces those
tables.

External mode on Redshift refuses `--tuning` and `--force datagen`, because it never drops a database. To upload the
data again, use `--force upload`.

Scanning S3 can cost extra on Redshift. See [Amazon Redshift pricing](https://aws.amazon.com/redshift/pricing/).

### Missing Query Figures

This applies to every Redshift run, in either table mode. If you plan to submit a result, check it first. Every measured
query needs a trusted query ID, or validation fails and names the query. Throughput, maintenance, refresh and write
operations are exempt. A result with no server timing at all must be run again.

BenchBox reads server timing from Redshift's query history. When it cannot tell which history record belongs to a query,
it reports the server timing of that query as unavailable rather than guess. None of this is verified live.

## Azure Synapse

Synapse external mode is not verified on a live pool.

- To let BenchBox remove its old objects, give its user `CONTROL` on the database. Without it, BenchBox removes nothing
  and logs the `DROP` commands for you to check and run.
- Text columns that have no length are created as `VARCHAR(8000)`.

After a successful load, BenchBox removes objects that it no longer needs:

- external data sources named `BENCHBOX_EXTERNAL_SOURCE_...` that no external table uses
- database scoped credentials named `BENCHBOX_EXTERNAL_..._CRED_...` that no data source uses

It removes either one only when its credential is more than 24 hours old. It never removes objects with other names.

## What BenchBox Protects

A normal run does not replace a table or view that it cannot show it made. It stops and names it. Use another database
or schema, or drop the object yourself. For example:

```text
External mode will not replace the external table(s) orders: they cannot be confirmed to match what this run would
create, and BenchBox cannot show it made them for this benchmark.
```

The message also gives the cause, such as a missing `_benchbox.json` file or an expired login.

For an external table that already exists, BenchBox does one of three things. It decides for all tables before it creates
or replaces any.

| What it finds | What it does |
|---------------|--------------|
| The same files, format, columns and read settings, such as partitioning, connection, file filters and row handling | Keeps the table |
| A difference, and proof that BenchBox made the table for this benchmark | Replaces the table |
| A difference, and no such proof | Stops and changes no table |

On ClickHouse Cloud and BigQuery, "columns" means the benchmark's column names. BenchBox does not compare their types
there, and it keeps a table or view that has extra columns. On BigQuery, it does not compare partitioning options either.
Databricks does not compare partitions when a source is a cloud folder.

Column order counts as a difference where the platform reads that file format by position, for example Parquet files on
Presto, Redshift and Azure Synapse. Platforms that match columns by name accept another order.

On Snowflake, BenchBox compares the settings recorded in its mark, not the table's current settings. If you change or
recreate a table and keep its comment, BenchBox does not notice. Drop the table before the next run.

On a Databricks `hive_metastore` schema, BenchBox cannot tell external tables from others. A second external run there
stops on the tables of the first. Drop them before you run again.

A table name or a storage location is not proof. What counts as proof depends on the platform:

| Platform | Proof |
|----------|-------|
| Redshift, Athena, BigQuery, ClickHouse Cloud, Azure Synapse, EMR Serverless, Athena Spark, Dataproc Serverless | The table points at an upload whose `_benchbox.json` file names the same benchmark |
| Snowflake | The BenchBox mark in the table comment, for the same benchmark. BenchBox refuses every table without a mark, even one that looks the same |
| AWS Glue | The `_benchbox.json` file, or the table parameters `benchbox_managed=true` and `benchbox_benchmark`. The benchmark must match |
| Trino, Presto, Starburst, Databricks | None. BenchBox keeps identical tables and refuses different ones |

Managed Spark services follow the same rule in native loads. They also stop if they cannot list the existing tables.

Other objects:

- External mode does not replace a table that holds its own data, unless you use `--force`.
- It does not replace an existing view on a cloud warehouse. The exception is ClickHouse Cloud, where BenchBox's tables
  are views. It rewrites a view with your current credentials only when the upload is its own. When the run has both
  keys, BenchBox refuses a view over an upload folder whose `_benchbox.json` file is gone, because it cannot read the
  keys that the view holds. If ClickHouse cannot read a view that BenchBox kept, drop the view and run again.
- On DuckDB, MotherDuck and Hardcharger, a view with a benchmark table's name, such as `orders`, stops the run unless it
  reads files the way BenchBox writes such views, or is a plain file read in a database that BenchBox marked.
- On BigQuery and Snowflake, a table or view whose name differs from a benchmark table's only in upper and lower case also
  stops the run. So does Azure Synapse, if the database's collation is case-sensitive.

These rules are tested with simulated cloud services only, not verified live.

### Forced Replacement

`--force` can replace external tables that have benchmark table names, even if BenchBox cannot show that it made them.
It generates the data again and, on most platforms, deletes the target database or schema before the run. Snowflake
drops only the benchmark's tables. The run still stops if the database holds other tables or views, unless you add
`--platform-option drop_unrelated_tables=true` (see [Forced Reruns](../reference/cli/run.md#forced-reruns)). Use it only
on a database that you can lose.

Exceptions:

- **Redshift:** external mode rejects `--force`. It never deletes a database there.
- **Managed Spark services and MotherDuck:** they reject `--force`. Drop the tables yourself.
- **Databricks:** `--force` checks the type of each table first and never empties an external table. A native run empties
  the benchmark's managed tables, and stops if one of them is external. An external run stops if one of them is managed.
  Drop the tables that it names yourself.
- **Hardcharger:** `--force` does not delete the database.

> [!WARNING]
> **Trino and Presto:** `--force` drops the old schema first. BenchBox cannot check your staging folder before that, so
> it finds missing or unreadable files only after the old tables are gone. Use a separate schema.

## Source Files

If a run stops on a source file, generate the data again, or remove the bad entry from the list. BenchBox checks the
files before it creates, drops or changes a database, so a rebuild with a missing file leaves a good database alone.

- In both table modes, a run stops when a listed source file is missing or empty, or is listed twice. The message names
  the table and the file.
- External mode also stops when a table mixes kinds of data, for example two file formats, because some of the listed
  files would be left out. Keep one Delta table, one Iceberg table, or files of one format that are named the same way.
- Two links that point to the same file are not detected.

For Snowflake and AWS Glue, every Parquet file of a table must hold all the benchmark's columns. Otherwise BenchBox
refuses the table and names the files. Snowflake column names are case-sensitive. Extra columns are accepted. Delta
tables are not checked, and AWS Glue cannot check benchmarks that do not list the columns of each table, such as
ClickBench.

## Compare External and Native Results

`benchbox compare` refuses to compare an external run with a native one, or two external runs that read different file
formats, unless you say that you mean to:

```bash
benchbox compare native.json external.json --allow-heterogeneous-comparison
```

The report shows the change in query times. It does not explain the cause: storage format, file size, caching and
network all differ between the two modes. State the table mode whenever you publish either figure. In the result file,
`config.table_mode` is `external` and `config.external_format` names the file format.

The results site ranks external results separately from native ones. `benchbox report` does the same, and labels them
with the file format, as in "DuckDB (external Parquet)". Trends, regression checks and averages in the MCP server do not mix the two.

## List and Delete Uploads

When BenchBox uploads files, each dataset gets its own folder, `<root>/<fingerprint>/`, with a `_benchbox.json` file
that lists its contents. A later run uses the same folder again if none of its files changed. BenchBox never
removes these folders by itself, so you pay to store them until you delete them. Do not
add files of your own to a folder: a run that finds one stops and asks you to remove it.

List the uploaded datasets, then delete one by its fingerprint:

```bash
benchbox uploads s3://my-bucket/benchbox/datasets
benchbox uploads s3://my-bucket/benchbox/datasets --delete 0123456789abcdef
```

Give the folder that directly contains the dataset folders. Redshift, Athena, Synapse, BigQuery and ClickHouse Cloud
add `datasets` to your staging location. The managed Spark platforms use the staging location itself.

- Nothing is deleted without `--delete`, which takes one fingerprint and can be repeated.
- BenchBox asks you to confirm. Scripts must pass `--yes`.
- Only the files listed in `_benchbox.json` are deleted. Other files are reported and left in place.
- If a listed file changed after the upload, nothing in that folder is deleted. Move or remove the file, or upload the
  dataset again.
- If a delete stops part way, run the same command again to finish it.

External tables that use a deleted folder stop working, so drop them or point them at other files yourself. Do not delete a dataset
while a benchmark is using it. The command is tested on local folders and a simulated S3 service, but not on live cloud
storage.

You can also set an expiry rule on the bucket. Limit it to the staging prefix, and choose an age longer than you keep
using a dataset. A rule counts the age of each file separately, so it can remove part of a dataset. A table over that
folder can then return too few rows until the next load uploads the data again.

## Known Limits

- Before BenchBox uses an upload again, it compares each file's size and the version mark that the storage service
  keeps: the ETag on Amazon S3 and Azure, the generation on Google Cloud Storage. DBFS and Databricks volumes have only
  a modification time, so a change that keeps both the size and that time is missed. Use `--force upload` there.
- All Redshift external tables that BenchBox creates in one run must use the same format.

## See Also

- [Redshift Platform](../platforms/redshift.md)
- [Cloud Storage](cloud-storage.md)
- [Table Formats](table-formats/index.md)
