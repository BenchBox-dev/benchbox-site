---
tags: [reference, data]
---

# Join Order synthetic data

`joinorder_synthetic` produces uniformly randomized data for the [Join Order Benchmark](../../benchmarks/join-order.md), with planted matches for its queries. It contains no real IMDb records and does not download the original corpus.

## Tables and schema

The table lists columns in output order. `#` denotes Arrow `int64`; unmarked types are `utf8`. `!` denotes a non-nullable field. The `id` fields are nullable in the schema to match the benchmark declarations, even though the generator assigns IDs. Let `SF` be the scale factor.

| Table | Rows | Columns (`#` integer, `!` non-nullable) |
| --- | ---: | --- |
| `kind_type` | 7 | `id# kind!` |
| `company_type` | 4 | `id# kind!` |
| `info_type` | 24 | `id# info!` |
| `role_type` | 12 | `id# role!` |
| `comp_cast_type` | 4 | `id# kind!` |
| `link_type` | 18 | `id# link!` |
| `title` | `floor(500,000 * SF) + 60` | `id# title! imdb_index kind_id#! production_year# imdb_id# phonetic_code episode_of_id# season_nr# episode_nr# series_years md5sum` |
| `name` | `floor(800,000 * SF) + 60` | `id# name! imdb_index imdb_id# gender name_pcode_cf name_pcode_nf surname_pcode md5sum` |
| `company_name` | `floor(60,000 * SF) + 60` | `id# name! country_code imdb_id# name_pcode_nf name_pcode_sf md5sum` |
| `keyword` | `floor(24,000 * SF) + 60` | `id# keyword! phonetic_code` |
| `char_name` | `floor(600,000 * SF)` | `id# name! imdb_index imdb_id# name_pcode_nf surname_pcode md5sum` |
| `cast_info` | `floor(7,000,000 * SF)` | `id# person_id#! movie_id#! person_role_id# note nr_order# role_id#!` |
| `movie_companies` | `floor(520,000 * SF)` | `id# movie_id#! company_id#! company_type_id#! note` |
| `movie_info` | `floor(3,000,000 * SF)` | `id# movie_id#! info_type_id#! info! note` |
| `movie_info_idx` | `floor(280,000 * SF)` | `id# movie_id#! info_type_id#! info! note` |
| `movie_keyword` | `floor(1,000,000 * SF)` | `id# movie_id#! keyword_id#!` |
| `movie_link` | `floor(6,000 * SF)` | `id# movie_id#! linked_movie_id#! link_type_id#!` |
| `person_info` | `floor(600,000 * SF)` | `id# person_id#! info_type_id#! info! note` |
| `complete_cast` | `floor(30,000 * SF)` | `id# movie_id# subject_id#! status_id#!` |
| `aka_name` | `floor(180,000 * SF)` | `id# person_id#! name! imdb_index name_pcode_cf name_pcode_nf surname_pcode md5sum` |
| `aka_title` | `floor(80,000 * SF)` | `id# movie_id#! title! imdb_index kind_id#! production_year# phonetic_code episode_of_id# season_nr# episode_nr# note md5sum` |

The minimum scale is `0.01`. The maximum is constrained by signed 64-bit IDs, with room for the final block and planted rows. Counts are independent of the seed.

## Planted rows and reference behavior

- The four tables with `+ 60` end in 60 planted rows starting at `floor(base * SF) + 1`. The first 60 rows of `cast_info`, `movie_companies`, `movie_info`, `movie_keyword`, `movie_link`, `complete_cast`, and `aka_name` reference the planted entities according to their row positions. Random links in other rows draw uniformly from the ordinary entity IDs and never select a planted row by chance.
- `person_info.info_type_id` draws from `1..24`. The legacy generator drew from `1..113` despite having only 24 lookup rows. Non-null foreign keys refer to valid rows, including keys in nullable columns.
- `cast_info.person_role_id` is null with probability 30%; fields such as `imdb_index`, `imdb_id`, the phonetic-code variants with `pcode` in their names, and `md5sum` are always null. Probabilities such as 30% use exact integer ratios. Ratings in `movie_info_idx.info` run from 1.0 to 10.0 in tenths; each endpoint has half the weight of an interior value.
- The benchmark queries are ungrouped `MIN(...)` aggregates. Each returns one row even if no records qualify; that row is all `NULL`. A count of one result row is not evidence that there was a match.

## Generate data

The default seed is `42`; the random stream differs from the legacy synthetic generator. There are no generator-specific options. All 21 tables split, including the fixed-size lookups. Delimited output is headerless comma-separated `.csv` with empty fields for nulls; Parquet retains the Arrow types.

```python
import benchbox_datagen as dg

counts = dg.row_counts("joinorder_synthetic", 0.01)
stream = dg.generate_table("joinorder_synthetic", "kind_type", 0.01)
print(counts["kind_type"], type(stream).__name__)
```

See the [Python API](../reference/python-api.md), [distributed generation](../distributed-generation.md), and [output formats](../output-formats.md).
