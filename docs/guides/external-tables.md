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

- Use a separate database or schema for each benchmark. External mode stops when it finds a table or view that it
  cannot show it made. See [What BenchBox Protects](#what-benchbox-protects).
- Check that your source files are complete. See [Source Files](#source-files).

If you ran external mode with an earlier version, you may have to act once:

- **Snowflake:** drop every Iceberg external table that BenchBox made, even if nothing changed. Drop any other external
  table that BenchBox made if it now differs, for example after a scale change. BenchBox now writes a mark in the comment
  of each external table that it creates, and replaces only tables with that mark.
- **Snowflake:** also drop an older table if the column names in its files changed between upper and lower case.
  BenchBox keeps such a table, and its columns can then read as `NULL`.
- **DuckDB, MotherDuck and Hardcharger:** if BenchBox refuses a view that an older version made, run once with
  `--force datagen`. That drops and rebuilds the whole database, so do this only if you can lose it.
- **Saved results:** external results already in your local results database count as native. Run
  `benchbox report import` on their result files again.

AWS Glue tables that version 0.6.0 marked with `benchbox_managed=true` need no action.

## Try It Locally

This command creates views over the generated files and queries them. It needs no cloud account:

```bash
benchbox run --platform duckdb --benchmark tpch --scale 0.01 \
  --table-mode external --phases generate,load,power
```

BenchBox adds `_external` to the names it generates for databases, schemas and database files, so an external run and
a native run never share one. Names that you set yourself are not changed.

## Supported Platforms

"Not verified live" means that the feature has automated tests, but nobody has recorded a passing run on the real
service. Check row counts and a few answers before you rely on those figures.

| Platform | Source files | What you must set | Who puts the files in place | Status |
|----------|--------------|-------------------|-----------------------------|--------|
| DuckDB, DataFusion, Polars | Local files | Nothing | BenchBox generates them | Runs locally |
| MotherDuck | Files that DuckDB can read | MotherDuck credentials | BenchBox generates them | Not verified live |
| Redshift | Parquet, Delta or Iceberg | See [Redshift](#redshift) | You, or BenchBox with `external_table_action=create` | Not verified live |
| Athena | Parquet | `s3_bucket` or `staging_root` | BenchBox uploads them | Not verified live |
| BigQuery | Parquet; Delta and Iceberg also need `biglake_connection` | `storage_bucket` or `staging_root` | BenchBox uploads them | Not verified live |
| Azure Synapse | Parquet | `staging_root` | BenchBox uploads them | Not verified live |
| ClickHouse Cloud | Iceberg, Parquet or delimited text | `s3_staging_url` or `gcs_staging_url` | BenchBox uploads them | Not verified live |
| Snowflake | Parquet, Delta, Iceberg or delimited text | `staging_root`; Iceberg also needs `iceberg_external_volume` and `iceberg_catalog` | You, in `<staging_root>/<database>/<table>/` | Not verified live |
| Trino, Presto | Parquet | `staging_root` | You, in `<staging_root>/<table>/` | Not verified live |
| Glue, EMR Serverless, Athena Spark, Dataproc Serverless | Parquet or Delta | A staging location | BenchBox uploads them | Not verified live |
| Databricks | Parquet | `staging_root`, or the Unity Catalog volume options | BenchBox uploads them | Limited; the design is under review |

Set each option in the third column with `--platform-option`, as the Redshift examples below show. A platform without external
support stops with an error.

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

If a run stops because of an existing table or view, use another database or schema, or drop the object yourself. The
message names it, for example:

```text
External mode will not replace the external table(s) orders: they differ from what this run would create, and
BenchBox cannot show it made them for this benchmark.
```

For an external table that already exists, BenchBox does one of three things. It decides for all tables before it uploads
or changes anything.

| What it finds | What it does |
|---------------|--------------|
| The same files, file format and columns | Keeps the table |
| A difference, and proof that BenchBox made the table for this benchmark | Replaces the table |
| A difference, and no such proof | Stops and changes no table |

A table name or a storage location is not proof. What counts as proof depends on the platform:

| Platform | Proof |
|----------|-------|
| Redshift, Athena, BigQuery, ClickHouse Cloud, Azure Synapse, EMR Serverless, Athena Spark, Dataproc Serverless | The table points at an upload whose `_benchbox.json` file names the same benchmark |
| Snowflake | The BenchBox mark in the table comment, for the same benchmark |
| AWS Glue | The `_benchbox.json` file, or the table parameter `benchbox_managed=true`. A recorded benchmark name must match |
| Trino, Presto, Starburst, Databricks | None. BenchBox keeps identical tables and refuses different ones |

EMR Serverless, Athena Spark and Dataproc Serverless compare the location and the file format, not the columns. Like
AWS Glue, they replace nothing that is not an external table, and stop if they cannot list the existing tables.

Other objects:

- External mode never replaces a table that holds its own data. The run stops and names it.
- It does not replace an existing view on a cloud warehouse. The one exception is ClickHouse Cloud, where BenchBox's
  tables are views. There it follows the rules above, and rewrites a view with your current credentials only when the
  upload is its own. If ClickHouse cannot read a view that BenchBox kept, drop the view and run again.
- On DuckDB, MotherDuck and Hardcharger, a view with a benchmark table's name, such as `orders`, stops the run unless it
  reads files the way BenchBox writes such views, or is a plain file read in a database that BenchBox marked.
- On platforms that support it, `--force datagen` drops the whole target database, in external mode too. Use it only
  on a database that you can lose.

The cloud rules are tested with simulated services only, not verified live.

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

`benchbox report` ranks external results separately from native ones, and labels them with the file format, as in
"DuckDB (external Parquet)". Trends, regression checks and averages in the MCP server do not mix the two.

## List and Delete Uploads

BenchBox never removes uploaded folders by itself, so you pay to store them until you delete them. Do not add files of
your own to them: a run that finds one stops and asks you to remove it.

Each dataset gets its own folder, `<root>/<fingerprint>/`, with a `_benchbox.json` file that lists its contents. A later
run uses the folder again only if the benchmark, scale factor, format, file names and file contents match, and the stored files have
not changed. Changed data goes to a new folder, and the old one stays.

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

- For some stored files BenchBox has no record other than the size. It says so in a warning. If such a file may have
  changed, use `--force upload`.
- All Redshift external tables that BenchBox creates in one run must use the same format.

## See Also

- [Redshift Platform](../platforms/redshift.md)
- [Cloud Storage](cloud-storage.md)
- [Table Formats](table-formats/index.md)
