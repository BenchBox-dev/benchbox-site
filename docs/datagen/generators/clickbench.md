---
tags: [reference, data]
---

# ClickBench data generator

Use `clickbench` to generate the synthetic `hits` table used by the [ClickBench benchmark](../../benchmarks/clickbench.md). The table follows the legacy BenchBox generator, not the public ClickBench dataset. It preserves the legacy column order, value domains and per-column distributions but uses a different random stream.

## Table and scale

`hits` has 105 non-nullable columns and `max(1, floor(1,000,000 * SF))` rows. The minimum of one differs from legacy truncation at very small positive scales. Scale must be positive and finite; row counts above `2^64 - 1 - 16,384` are rejected. The default seed is 42, and seed changes do not change the row count. No generator options are accepted other than `None` or an empty dictionary.

All SQL `BIGINT`, `INTEGER` and `SMALLINT` fields use Arrow `int64`; all `TEXT` and `VARCHAR` fields use `utf8`. The complete column order is below. `S` means `utf8`, `T` means `timestamp[us]` and `D` means `date32`; unmarked fields are `int64`. Spelling and case are part of the schema.

```text
WatchID JavaEnable Title:S GoodEvent EventTime:T EventDate:D CounterID
ClientIP RegionID UserID CounterClass OS UserAgent URL:S Referer:S IsRefresh
RefererCategoryID RefererRegionID URLCategoryID URLRegionID ResolutionWidth
ResolutionHeight ResolutionDepth FlashMajor FlashMinor FlashMinor2:S NetMajor
NetMinor UserAgentMajor UserAgentMinor:S CookieEnable JavascriptEnable IsMobile
MobilePhone MobilePhoneModel:S Params:S IPNetworkID TraficSourceID SearchEngineID
SearchPhrase:S AdvEngineID IsArtifical WindowClientWidth WindowClientHeight
ClientTimeZone ClientEventTime:T SilverlightVersion1 SilverlightVersion2
SilverlightVersion3 SilverlightVersion4 PageCharset:S CodeVersion IsLink
IsDownload IsNotBounce FUniqID OriginalURL:S HID IsOldCounter IsEvent IsParameter
DontCountHits WithHash HitColor:S LocalEventTime:T Age Sex Income Interests
Robotness RemoteIP WindowName OpenerName HistoryLength BrowserLanguage:S
BrowserCountry:S SocialNetwork:S SocialAction:S HTTPError SendTiming DNSTiming
ConnectTiming ResponseStartTiming ResponseEndTiming FetchTiming
SocialSourceNetworkID SocialSourcePage:S ParamPrice ParamOrderID:S ParamCurrency:S
ParamCurrencyID OpenstatServiceName:S OpenstatCampaignID:S OpenstatAdID:S
OpenstatSourceID:S UTMSource:S UTMMedium:S UTMCampaign:S UTMContent:S UTMTerm:S
FromTag:S HasGCLID RefererHash URLHash CLID
```

## Row rules

Integer draws are uniform over the legacy field ranges, and text draws pick uniformly from the legacy value lists, including repeated empty-string entries. Several fields are deliberately related:

- `EventTime`, `ClientEventTime` and `LocalEventTime` are the same whole second, uniformly drawn from July 2013. `EventDate` is its date.
- `RefererRegionID` and `URLRegionID` repeat `RegionID`, and `OriginalURL` repeats `URL`.
- `WindowClientWidth` and `WindowClientHeight` repeat `ResolutionWidth` and `ResolutionHeight`.
- `MobilePhone` equals `IsMobile`; `MobilePhoneModel` is populated only for mobile rows.

The legacy composite key `(CounterID, EventDate, UserID, EventTime, WatchID)` is overwhelmingly likely to be unique, but uniqueness is not guaranteed by construction. There are no foreign keys, and `key_ranges` is empty.

## Output and parts

The default file is `hits.parquet`. The table splits into parts, and writing uses bounded buffering for both output formats. With `format="tbl"`, the file is named `hits.csv` even though the separator is `|`. There is no header, empty strings are written as `""`, timestamps use `YYYY-MM-DD HH:MM:SS`, and dates use `YYYY-MM-DD`. Lines end with LF rather than the legacy writer's CRLF. When querying Parquet in an engine that folds unquoted identifiers, such as DataFusion, quote mixed-case names like `"EventTime"`. See [Output formats](../output-formats.md) and [Distributed generation](../distributed-generation.md).

## Example

Write 100 hits with the [Python API](../reference/python-api.md):

```python
import benchbox_datagen as dg

for file in dg.write_tables("clickbench", 0.0001, "tiny-hits", format="tbl"):
    print(file.path, file.rows)
```
