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
| Glue, EMR Serverless, Athena Spark, Dataproc Serverless | Parquet or Delta | A staging location | BenchBox uploads them | Not verified live |
| Databricks | Parquet | `staging_root`, or the Unity Catalog volume options | BenchBox uploads them | Limited; the design is under review |

Set each option in the third column with `--platform-option`, as the Redshift examples below show. `--table-format` is an ordinary `benchbox run` option. A platform without external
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
Catalog. Use a different `external_schema` for each benchmark and scale factor. BenchBox changes only the tables that
point at its own upload of the same benchmark and scale factor.

External mode on Redshift refuses `--tuning` and `--force datagen`, because it never drops a database. To upload the
data again, use `--force upload`.

Scanning S3 can cost extra on Redshift. See [Amazon Redshift pricing](https://aws.amazon.com/redshift/pricing/).

## What BenchBox Protects

- External mode does not replace a table that may hold data. The run stops and names the table.
- On platforms that support it, `--force datagen` deletes the target database, in external mode too. It stops if the
  database holds other tables or views, unless you add `--platform-option drop_unrelated_tables=true`
  (see [Forced Reruns](../reference/cli/run.md#forced-reruns)). Use it only
  on a database that you can lose.
- On DuckDB, MotherDuck and Hardcharger, a view with a benchmark table's name, such as `orders`, stops the run unless it
  reads files the way BenchBox writes such views, or is a plain file read in a database that BenchBox marked. Use a
  separate database or schema for benchmarks.

## Compare External and Native Results

`benchbox compare` refuses to compare an external run with a native one unless you say that you mean to:

```bash
benchbox compare native.json external.json --allow-heterogeneous-comparison
```

The report shows the change in query times. It does not explain the cause: storage format, file size, caching and
network all differ between the two modes. State the table mode whenever you publish either figure. In the result file,
`config.table_mode` is `external` and `config.external_format` names the file format.

## List and Delete Uploads

When BenchBox uploads files, each dataset gets its own folder, `<root>/<fingerprint>/`, with a `_benchbox.json` file
that lists its contents. A later run uses the same folder again if none of its files changed. BenchBox never
removes these folders by itself, so you pay to store them until you delete them.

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
- If a listed file changed after the upload, nothing in that folder is deleted.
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
- For Snowflake, every staged Parquet file of a table must hold all the benchmark's columns. Otherwise BenchBox refuses
  the table and names the files. Column names are case-sensitive, and extra columns are accepted. Delta tables are not
  checked.
- All Redshift external tables that BenchBox creates in one run must use the same format.

## See Also

- [Redshift Platform](../platforms/redshift.md)
- [Cloud Storage](cloud-storage.md)
- [Table Formats](table-formats/index.md)
