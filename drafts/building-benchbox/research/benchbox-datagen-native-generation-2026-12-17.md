# Research: moving BenchBox data and query generation to benchbox-datagen

Notes for post 24 in `building-benchbox`. Checked 2026-12-17. Core is
`BenchBox-dev/benchbox` (develop); the library is `BenchBox-dev/benchbox-datagen`
(`dg#` below). "ADR" is `docs/internal/adr/adr-benchbox-datagen.md` on core
`origin/develop`. "CL" is `CHANGELOG.md` on core `origin/develop`. Maintainer-only
paths are cited here, not linked from the post.

## Why BenchBox moved

| # | Fact | Source |
|---|---|---|
| M1 | The library replaces the bundled TPC C binaries (`dbgen`, `dsdgen`, `qgen`, `dsqgen`), the C compilation pipeline and the pure-Python synthetic generators. | ADR Status |
| M2 | "Maintaining precompiled C binaries across platforms has proved fragile": an `-O2` undefined-behavior regression in macOS `dbgen` invalidated published TPC-H results. | ADR Context |
| M3 | macOS `dbgen` had written non-canonical supplier and customer addresses, so TPC-H Q2, Q10, Q15 and Q20 returned different values; TPC-DS data generated on Windows before `dsdgen` options were passed was always scale factor 1. Caches regenerate. | CL 0.4.2 (2026-10-05), "Cached TPC-H and TPC-DS data regenerates once" |
| M4 | Bundled Linux and Windows `dbgen` emitted a stray trailing delimiter that macOS did not, so `.tbl` column counts differed by platform until fixed. | CL 0.3.1 (2026-07-09) |
| M5 | TPC-DS below SF 1 needed patched `dsdgen` binaries bundled with BenchBox. | CL 0.3.1 |
| M6 | Legacy Python generators and the Parquet converter hit wall-time and memory walls. N=1 baselines on a macOS arm64 dev Mac, 10 CPUs, 16 GiB, `parallel=1`: SF 1 generation `h2odb` 120.62 s; `tpcds` 55.71 s; `tpch_skew` 43.56 s; `tpch` 12.88 s. Peak RSS: `joinorder_synthetic` 3,133 MiB, `amplab` 1,423 MiB. The converter failed outright for 4 benchmarks (`tsbs_devops`, `vector_search`, `coffeeshop`, `joinorder_synthetic`). | ADR "Empirical Baselines" (2026-11-23) |
| M7 | Upstream `tpcgen-cli` 4.0.0 (the crates the library builds on) was byte-identical to `dbgen` for 8 TPC-H tables at SF 0.01, 0.1, 1 and to `dsdgen` for 24 TPC-DS tables at SF 1. Same Mac, SF 1: TPC-H 12.88 s (`dbgen`) vs 3.39 s at 1 thread (3.8x) and 1.34 s at 10 threads (9.6x); TPC-DS 55.71 s (`dsdgen`) vs 5.13 s (10.9x) and 0.91 s (61.2x). | ADR "Empirical Validation Probes" |
| M8 | TPC-DS fractional scales differed from the patched `dsdgen` in upstream (17 of 24 tables at SF 0.01), so a carried patch of 73 lines (limit 200) supplies row counts; upstream PRs tpcgen-rs#677 and #679. | ADR decision 1; dg#5 |
| M9 | "The C compilation pipeline retires only if every TPC binary goes, so query generation moves to the library as well." Library ports `qgen` and `dsqgen`; C tools are the oracle until retirement; a frozen conformance corpus replays in CI with no C binary. | ADR Status, decision 8 |
| M10 | TPC-DI: DIGen 1.1.0 needed Java; the native port is checked file-for-file against a DIGen reference run; users need no Java and no TPC download. Library TPC-DI CI runs with Java off PATH on all eight wheel platforms (dg#64). | ADR decision 1; dg#64 |
| M11 | Library development window: first merged PR dg#1 on 2026-11-26; PyPI 0.1.0 2026-11-30, 0.2.0 12-04, 0.3.0 12-06, 0.4.0 12-08, 0.4.1 and 0.4.2 12-11, 0.4.3 12-12, 0.4.4 12-16. | `gh pr list`; PyPI JSON |

## What was built

| # | Fact | Source |
|---|---|---|
| B1 | Rust workspace of three crates (core, writers, PyO3 module); MIT licensed; abi3 Python wheels. PyPI 0.4.4 has 8 wheels: macOS x86_64 and arm64, Linux glibc (glibc 2.28) and musl on x86_64 and aarch64, Windows AMD64 and ARM64, plus an sdist. | ADR decision 1; PyPI JSON for 0.4.4 |
| B2 | Benchmarks: TPC-H (any SF), TPC-DS (SF 0.009 and up; below 0.009 raises ValueError), SSB, TPC-DI, `tpcds_obt`, and synthetic `amplab`, `clickbench`, `coffeeshop`, `flightdata`, `h2odb`, `joinorder_synthetic`, `nyctaxi`, `tpch_skew`, `tsbs_devops`, `vector_search`. Refresh sets for TPC-H and TPC-DS are byte-identical to `dbgen -U` and `dsdgen -update`. | library README; dg#51 |
| B3 | TPC-DS OBT (715 columns full, 424 minimal) is computed directly from the TPC-DS algorithms: no join, no intermediate files, no database. Checked with a two-way `EXCEPT ALL` against the old join-based build: 0 rows. | dg#47; ADR decision 9 |
| B4 | TPC-DI is a port of DIGen 1.1.0 written in stages, each byte-identical to DIGen (dg#31 to #36: HR and reference tables, Prospect, CustomerMgmt, FINWIRE, trade and market files), with the whole output tree in dg#37. | dg PR list |
| B5 | Output features: Parquet row groups of 122,880 rows with a byte cap for wide vectors (dg#63; 128 MiB cap), multi-part files (`lineitem.tbl.3`), gzip or zstd compression while writing (dg#54), identical bytes at any thread count. | README; dg#54; dg#63 |
| B6 | Determinism for synthetic generators: blocks of 65,536 rows, one ChaCha8 stream per block, so any thread count gives the same bytes; golden per-table SHA-256 digests frozen. | README; ADR decision 6 |
| B7 | Parity gates: SHA-256 of delimited TPC-H and TPC-DS tables vs `dbgen`/`dsdgen` at one thread and default threads; `EXCEPT ALL` on Parquet; TPC-H SF 0.01, 0.1 and TPC-DS SF 0.01, 0.1, 1 on pull requests, SF 10 on version bumps; thread invariance; SF 10 delimited SHA-256 equal to `dbgen`/`dsdgen` (2026-12-02). | ADR "Mandatory Validation Gates", decision 4 |
| B8 | Hosted-Linux timing budgets: TPC-H and TPC-DS SF 1 at most 5 s, SF 10 at most 60 s delimited and 40 s Parquet; Vector Search on Linux 10 s / 8 s at SF 1 and 95 s / 80 s at SF 10. | core #5081; core #5104; ADR budgets table |
| B9 | Library CI wheel timings, SF 1 delimited / Parquet on hosted `ubuntu-latest`: TPC-H 2.44 / 2.51 s and TPC-DS 2.8-3.1 s on Intel Xeon runners; TPC-H 3.47-3.57 / 3.64-3.66 s and TPC-DS 4.30-4.65 s on AMD EPYC 7763 runners. Different host class from M6/M7. | core #5081 body |

## Why it is useful

| # | Fact | Source |
|---|---|---|
| U1 | `pip install` pulls the wheel; no compiler and no Java for TPC-DI. In the 0.6.0 release candidate, installing `benchbox` includes `benchbox-datagen` and the `native-datagen` extra is gone; `--datagen-backend legacy` selects the old generators; `tpcds_obt` has no legacy path. | CL 0.6.0rc1 "Before you upgrade" |
| U2 | TPC-DI, published 0.3.0 wheel vs DIGen 1.1.0, same 4-CPU Linux x86-64 runner per scale, median of 3: SF 3 3.02 s vs 11.01 s; SF 10 7.97 s vs 18.49 s; SF 100 122.95 s vs 146.82 s; native peak RSS 175.61, 451.22 and 4,501.10 MiB. Runners differ between scales. | dg#64 |
| U3 | TPC-DI SF 100 on a macOS M4, median of 3: 0.2.0 was slower than DIGen (71.72 s vs 57.12-57.57 s); after dg#43 it was 43.43-50.36 s. At SF 10 on the same Mac: 3.90-4.22 s vs DIGen 8.30-9.00 s. | dg#43 |
| U4 | Vector Search SF 1 hosted Linux, library 0.4.4, delimited: 7.53 s and 219 MiB peak RSS at 128 dimensions; output is 1.31-1.34 GB at widths 1, 2, 7, 128 and 1,536 (1,309,879,575 to 1,342,847,031 bytes). On 0.4.3 at SF 1, width 1 wrote 4.96 GB and 128,000,000 vectors against 1.34 GB at 128; 0.4.4 writes 34,599,983 vectors at width 1. (The CI artifact counts 100 extra query rows.) | CI run 49896986180 artifact `datagen-wheel-options-vector_search-49896986180`; dg#72; core #5021, #5104 |
| U5 | Unsupported native options now fail with an error that names the option instead of switching to a legacy generator; explicit `--datagen-backend legacy` still works. Vector Search is native-only; the NumPy generator is removed. | core #5094 (merged 2026-12-17) |
| U6 | Ranking: a result whose queries came from a `benchbox-datagen` version without parity evidence is held with "Not ranked: queries generated by a benchbox-datagen version without parity evidence". Rankings use verified versions. | `benchbox/core/results/corpus_rule.py` on develop (line 188); ADR decision 10 frozen verdict tables |
| U7 | Native SSB differs from legacy SSB, so results are rerun once; native OBT results are rerun once. | CL 0.6.0rc1 "Rerun baselines"; ADR decisions 6 and 9 |

## Lessons and what is still to come

| # | Fact | Source |
|---|---|---|
| L1 | Pinning 0.4.4 (core #5021, merged 2026-12-16) turned develop red: run 49896694351 had 28 failed tests (20 + 5 + 3 across three jobs), all TPC-DS OBT. Row counts and data checksums were identical; the version stamps, the query-generation hash and the SF 0.1 data identity hash differed. Fixed forward in core #5109 (merged 2026-12-17). SF 1 was regenerated locally because the hosted job exceeds the 6-hour limit. | `gh run view 49896694351 --log-failed`; core #5109 |
| L2 | Every bump touched about 11 files that name the version plus stamped references. | ADR decision 10 |
| L3 | Decision 10 (core #5111, merged 2026-12-17): key on output contracts exported by the library (case-to-digest manifests that patch releases never change); pin `>=0.4.5,<0.5`. Library PRs #77 (contract API) and #78 (released manifests) are open; library 0.4.5 is not on PyPI (latest 0.4.4). Core `develop` still pins `==0.4.4`. | ADR decision 10; core #5111; dg#77, #78; PyPI |
| L4 | Still to come: retirement of the C tools and the compile pipeline, DIGen and Java discovery, and the legacy Python generators, each after its own evidence (ADR decision 7). DIGen removal is the follow-up named in decision 7. | ADR decision 7 |

## Conflicts and unverified items

- **6.4 hours.** The brief and the owner's message give about 6.4 hours for the SF 1 reference. No primary source gives the figure; the ADR and core #5109 say the job "exceeds the 6-hour limit". The post says that and gives no figure. Run 49912255005's `row-counts (1)` job was cancelled after 5 h 50 min (21:43 to 03:33 UTC).
- **Hash only.** The brief says only the OBT query-generation hash changed. #5109 says stamps, the query-generation hash and the SF 0.1 data identity hash changed. The post follows #5109.
- **Native ranks with legacy.** No source states it as such. U6 is what the code says. The post describes the evidence rule, not a cohort claim.
- **rc1 library version.** The brief says 0.6.0rc1 ships on library 0.4.4. The changelog entry for 0.6.0rc1 says 0.4.2, `develop` pins `==0.4.4`, and no 0.6 release exists on GitHub or PyPI. The post says "release candidate on develop" and names no library version for it.
- **8 wheels.** Confirmed from PyPI for 0.4.4 and ADR decision 4.
- **Legacy retirement order.** "DIGen removal gates 0.6.0 final" and "dsdgen goes once native TPC-DS multi-part output lands" come from the owner's message. The ADR names retirement conditions (decision 7) but neither sequence. The post says retirement is still to come and states the ADR's conditions only.
- **Speed.** Legacy baselines (M6) are N=1 on a dev Mac; hosted CI numbers (B9) are a different host class. The post keeps them in separate tables and never divides one by the other.
