---
tags: [reference, data]
---

# TPC-DI source-file generator

Use `write_source_files("tpcdi", ...)` to generate the staged inputs for a [TPC-DI workload](../../benchmarks/tpc-di.md). The output is the source tree consumed by an ETL pipeline, not a populated data warehouse. Loading, transformation, and applying the incremental batches are separate steps in your pipeline.

## Directory and record layout

| Path | Contents |
| --- | --- |
| `Batch1/` | Historical inputs: `BatchDate.txt`, `CashTransaction.txt`, `CustomerMgmt.xml`, `DailyMarket.txt`, `Date.txt`, `HR.csv`, `HoldingHistory.txt`, `Industry.txt`, `Prospect.csv`, `StatusType.txt`, `TaxRate.txt`, `Time.txt`, `Trade.txt`, `TradeHistory.txt`, `TradeType.txt`, and `WatchHistory.txt`; also 203 quarterly `FINWIRE` files and source audits. |
| `Batch2/`, `Batch3/` | Incremental inputs: `Account.txt`, `BatchDate.txt`, `CashTransaction.txt`, `Customer.txt`, `DailyMarket.txt`, `HoldingHistory.txt`, `Prospect.csv`, `Trade.txt`, and `WatchHistory.txt`, with source audits. |
| `Batch1_audit.csv`, `Batch2_audit.csv`, `Batch3_audit.csv` | Batch audit records. |
| `Generator_audit.csv`, `digen_report.txt` | Generator-wide audit and run report. |

This is a collection of DIGen-format text, CSV, XML and fixed-width FINWIRE records, not one Arrow schema. The historical customer-management XML and incremental customer and account text files are distinct inputs. Preserve the filenames and batch directories when staging them; filenames such as `Trade.txt` recur across batches. `FileStat.table` is just the file stem, so use `FileStat.path` to distinguish them. There are 476 files at every supported scale. `row_counts("tpcdi", scale_factor)` reports line counts by relative path, not logical records or numbers of rows after ETL. It generates the data to count it but writes no files.

## Scale and reference limits

Use a whole scale factor of at least 3, as with DIGen `-sf`. An invalid scale or nonempty `options` raises `ValueError`. There is no caller-supplied seed or part selection. `threads=None` uses the available CPUs; changing the thread count does not change the generated data. Each file is buffered before writing, so memory use grows with scale. The complete tree takes about 270 MiB at scale 3, 960 MiB at 10, and 9.6 GiB at 100.

The reference is DIGen 1.1.0 with PDGF v2.5. Comparisons at scales 3, 5, 10 and 100 used a reference run with 10 PDGF workers and matched all files after accounting for report differences. `digen_report.txt` names the library rather than PDGF, omits the Java version, and has run-dependent timing, command-line and throughput fields. The Python generator does not require Java or a local DIGen installation.

## Stage the smallest dataset

```python
import benchbox_datagen as dg

files = dg.write_source_files("tpcdi", 3, "out/tpcdi", threads=2)
print(f"Staged {len(files)} files")
```

`table_names`, `generate_table`, `write_tables`, `table_scales` and `key_ranges` reject `tpcdi`. See the [Python API](../reference/python-api.md) for the source-file writer and [output contracts](../reference/output-contracts.md) for checking reference cases across library versions.
