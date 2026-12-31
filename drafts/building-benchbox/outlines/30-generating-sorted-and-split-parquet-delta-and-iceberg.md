---
series: building-benchbox
post_number: 30
requires_release: 0.6.1
type: technical-challenge
tags: [benchbox, benchmarking, data-generation, rust, parquet, delta-lake, iceberg, performance]
status: DRAFTED
updated: 2026-12-31
---

# Outline: Generating sorted and split Parquet, Delta, and Iceberg

Draft: [30-generating-sorted-and-split-parquet-delta-and-iceberg.md](../drafts/30-generating-sorted-and-split-parquet-delta-and-iceberg.md). Codes such as [P119] refer to the source list in Appendix A.

## 1. Settle the brief

**Working title:** Generating sorted and split Parquet, Delta, and Iceberg

**Alternatives:**

- We were generating your data twice
- Why was sorted data faster to write than unsorted data?

**Thesis:** Generation got simpler and faster when the generator wrote the finished files itself, and the best gains came from timing the worst case, following up a result that looked wrong, and deleting code.

**Audience:** BenchBox users who build Parquet, Delta Lake or Iceberg test data, and engineers who maintain fast data tools.

**Post type:** Technical challenge. The style guide defines it as "what we tried (including what didn't work)" [STYLE:574-585].

**Target length:** 1,300 words. The style guide's range is 1,100-2,000 [STYLE:287].

**Number:** 30. Post 28 is a held draft. Draft site PR #574 claims 29 for the v0.6.1 overview [O29:3]. No other branch uses 30.

**Published front matter:**

```yaml
blogpost: true
date: <set on publication; do not guess>
author: Joe Harris
series: building-benchbox
post_number: 30
type: technical-challenge
requires_release: 0.6.1
tags: benchbox, benchmarking, data-generation, rust, parquet, delta-lake, iceberg, performance
meta_description: "BenchBox v0.6.1 generates plain, sorted, clustered, partitioned, or split Parquet, Delta Lake, and Iceberg tables directly in Rust, without text staging."
```

**How it differs from its neighbours:**

| Post | Owns |
|---|---|
| 25, Moving generation to Rust | What the generator covers, and how its output is verified |
| 29, v0.6.1 overview (outline) | What is new, all the options, and time and disk against 0.6.0 |
| BenchBox in Action 13 (outline) | How each layout changes query times |
| **30, this post** | How we got here, what we got wrong, and what others can reuse |

## 2. State the reader's payoff

You will know how to get sorted, split or plain test files in one command, and what each choice costs. You will also get four checks to apply to your own data tools, each learned from a mistake we made.

## 3. Follow this outline (about 1,300 words)

### Opening (110 words)

- **Point:** Post 25 told readers that BenchBox writes Parquet "without reparsing delimited text". That was true but incomplete: 0.6.0 wrote the text files first, then generated the data again as Parquet, and kept both. Version 0.6.1 writes it once.
- **Evidence:** [B25:52]; the second native write in 0.6.0 [C060:296-300]; both copies observed [PILOT:27-28].
- Say in one line that the route included a rejected pull request, a very slow sort and a comparison that measured nothing.

### Ask for the files you want, and get only those (150 words)

- **Point:** For most benchmarks, one command now writes finished Parquet, Delta Lake or Iceberg. No text copy is left behind.
- **Evidence:** [P5271], [P5339], [CL:24-25].
- Show the first command from section 6. Link post 29 for the options and the 0.6.0 comparison (or the layout guide and changelog if post 29 is not yet published).
- Name the exception here: sorted or partitioned Delta and Iceberg runs still write the other tables as text first [T-SORTED]. Recheck at release.

### Fix the generator, not the step after it (170 words)

- **Point:** Our first plan kept the reorganizing work in Python, after the Rust generator. We closed that pull request unmerged after review raised 116 issues.
- The replacement began with the same flaw in two places: Python rewrote one Parquet file to correct a type, and read whole tables into memory for Delta and Iceberg. We stopped and added both features to the generator.
- **Evidence:** [P5037]; [S-PARQ, turns 1-3]; the resulting rule [ADR:485-487]; [P106], [P107].

### Time the largest case before you ship (230 words)

- **Point:** Our first Rust sort gave correct output in little memory, and was very slow. H2ODB at scale factor 10 took about 19 minutes sorted and 1 minute unsorted. It also wrote 36 GB of temporary files.
- **Why:** it wrote many small sorted pieces, then merged them on one thread.
- **What we missed:** the pull request said its checks did not cover timing. A small test had already come close to a whole benchmark's time limit, and nobody compared the two.
- **Fix:** larger pieces and one parallel merge. The same case then took 61 seconds, the same as unsorted, with identical output bytes.
- **Be exact about who was affected:** BenchBox 0.6.0 never used this sort. It was in the standalone library, versions 0.4.7 to 0.4.9.
- **State the remaining cost:** sorted TPC-H still takes about twice as long as unsorted.
- **Evidence:** [P67], [P115], [RAW-049], [CERT:36,40], [S-PARQ, turn 29].

### Follow up the result that looks wrong (240 words, with the chart)

- **Point:** After that fix, sorted ClickBench took half as long as unsorted. Sorting is extra work, so the plain path had to be at fault.
- **Cause:** each earlier memory problem had been given its own Parquet writer. We had four. The newest was parallel and used bounded memory, but only sorted data used it. The slow plain path had passed review because it still beat the old Python generator.
- **Fix:** use that writer everywhere and delete the other three. The change added 500 lines and removed 939. Six datasets became 1.5 to 3.2 times as fast, again with identical bytes.
- **Balance:** the faster runs used more memory. TPC-H and TPC-DS changed by 8% or less. TSBS DevOps became about 4% slower.
- **Say what made it safe:** post 25's fixed output checks let us replace the sort and the writers without changing anyone's data.
- **Evidence:** [CERT:34], [P119], [REV-PERF:86-92].

### Split files first; add workers only when you need them (170 words)

- **Point:** We first built splitting for several workers. Most people only wanted several files. One option now does that in an ordinary run.
- On one machine, four workers were slower than the ordinary command: 24.1 seconds plus 3.6 to verify, against 20.6.
- Use workers to spread work across machines or retry one share. We have not tested it across real machines.
- **Cause worth sharing:** we used the word "parts" for files, for workers and for sorted layouts, so rules for one leaked into the others.
- **Evidence:** [P5167], [P5510], [GUIDE:55-57], [T-PARTS], [REV-MULTI, "Five whys"].

### Check that both sides of a comparison did the work (130 words)

- **Point:** An early test appeared to show large gains for native sorted output. The older generator's runs had written no Parquet at all, in all nine cases, and used a different processor. We withdrew the claim before release.
- **Now:** a comparison fails unless both sides hold equal rows and values. Speed tests alternate versions on one machine.
- **Evidence:** [P5028], [RAW-LEGACY], [P5319], [P119].
- Close with the limit on our own figures: they compare library versions, not BenchBox releases.

### Try it on your own benchmark (100 words)

- Two commands: sorted, then split. Link the layout guide, post 29 (when published) and the changelog.
- One sentence closes post 26's promise: TPC-DI source files can now be sorted, clustered or split, for non-standard runs [B26:83], [ORG-GUIDE].
- End on the commands, with no summary.

## 4. Keep these four lessons

| Lesson | Event behind it | Source |
|---|---|---|
| Time the worst case against its limit before release | Correct, low-memory sort took 1,114 s against 62 s unsorted | [RAW-049], [S-PARQ, turn 29] |
| A surprising result is a lead | Sorted beat unsorted, which exposed single-core writers | [CERT:34], [P119] |
| Fix a limit once, in one place | Four Parquet writers became one: faster, with 439 fewer lines | [P119], [REV-PERF:86-92] |
| Check that a benchmark produced something | Nine baseline cases wrote zero bytes | [P5028], [RAW-LEGACY] |

A fifth, lesser lesson: split files before you split work [T-PARTS].

## 5. Publish only these numbers

"Hosted" means GitHub's 4-core Linux runners. SF is scale factor.

| Value | Exact conditions | Source | Safe to publish? |
|---|---|---|---|
| 116 issues | Problems and claims mapped when PR #5037 closed | [P5037] | Yes |
| 1,114 s sorted, 62 s plain (medians of 3) | H2ODB SF 10, library 0.4.9, hosted EPYC 9V74, Zstandard | [RAW-049]; PR gives 1,089-1,197 and 60 s [P115] | Yes. Call it a library figure |
| 36 GB | Peak temporary space, same runs | [RAW-049], [P115] | Yes |
| 61.1 s sorted, 60.9 s plain | H2ODB SF 10, 0.4.10, hosted EPYC 9V74, medians of 3 | [CERT:36] | Yes |
| 31.7 s sorted, 62.8 s plain | ClickBench SF 10, 0.4.10, hosted, medians of 3 | [CERT:34] | Yes |
| 51.3 s sorted, 27.6 s plain | TPC-H SF 10, 0.4.10, hosted, medians of 3 | [CERT:40] | Yes |
| ClickBench 64.66 to 20.02 s | SF 10, plain Parquet, 0.4.10 to 0.4.11, alternating runs on hosted Linux, medians of 3 | [P119] | Yes, as library versions |
| H2ODB 65.26 to 27.22 s | Same | [P119] | Yes, same label |
| AMPLab 25.50 to 10.63 s | Same | [P119] | Yes, same label |
| Vector Search 34.29 to 18.81 s | Same | [P119] | Yes, same label |
| Synthetic NYC Taxi 28.29 to 16.66 s | Same | [P119] | Yes, but BenchBox normally downloads real taxi data |
| Synthetic FlightData 94.65 to 63.34 s | Same | [P119] | Yes, but BenchBox downloads real data from SF 0.1 |
| 1.5 to 3.2 times as fast | Calculated from those six rows | [P119] | Yes. The changelog says "1.5 to 3" |
| At most 8%; TSBS DevOps 14.13 to 14.62 s | The other native benchmarks; TSBS at SF 10 over 8 extra pairs | [P119] | Yes |
| 4 writers to 1; +500/-939 lines | Whole PR, including tests and docs | [P119] | Yes |
| 20.6 s; 24.1 s + 3.6 s | TPC-H SF 10 text, 0.4.6, one 10-core Mac, 1 ordinary run against 4 workers plus verification | [T-PARTS], [GUIDE:55-57] | Yes. Say "one machine" |
| 9 cases, 0 bytes | Python generator, SF 1, 12 December | [P5028], [RAW-LEGACY] | Yes |

Appendix B lists numbers to keep out, including two measurements that partly fill the 0.6.0 gap.

## 6. Use one chart and three commands

- **Chart:** paired bars for the six datasets, 0.4.10 beside 0.4.11, with the seconds labelled. Put the library versions and hardware in the caption.
- **Small table:** H2ODB sorted and unsorted, before and after the new sort (4 numbers).
- **Commands:** all three worked on a development build [PILOT:36-38]. Rerun them on the released package.

```bash
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet --presort parquet-sorted
benchbox run --platform duckdb --benchmark tpch --scale 1 --table-format parquet --file-layout parts=8
```

No architecture diagram. The before and after fits in one sentence.

## 7. Leave these out

| Leave out | Why |
|---|---|
| Any general "faster than 0.6.0" claim | No publishable measurement exists (Appendix B) |
| What the generator covers, TPC-DI against DIGen, vector sizing, parity | Post 25 covers them, and coverage is unchanged |
| Query speed by layout | It belongs to the layout post |
| Z-order, Hilbert, Delta and Iceberg commit details | Few readers need them. Link the guide |
| Exact money | A separate story, and pandas and Dask still use floating point [CL:16] |
| File protection, manifests, digests and output-contract rules | Internal detail |
| CI queues, review tools, trackers and percent complete | No value to readers |
| Multi-machine speed | Never tested across machines [GUIDE:55-57] |

## 8. Follow Joe's decisions (31 December, UTC)

1. **Process:** use "we" throughout. One line says that AI agents wrote much of the code and independent reviews caught several of these mistakes.
2. **Post 25:** the opening corrects it. The fix to the live post should merge first.
3. **Timings:** do not wait for post 29's timing of 0.6.0 against released 0.6.1. Use the library figures, labelled as such.

## 9. Meet these conditions before publishing

- [ ] BenchBox 0.6.1 is on PyPI. The candidate changelog carries a date, but nothing is released. Promise no date.
- [ ] Post 25's correction is live, and our opening quote ("without reparsing delimited text") still accurately reflects its original or updated text.
- [ ] If post 29 is published by then, link it. Otherwise keep links pointing to the layout guide and changelog.
- [ ] The three commands run on the released package and leave no text files for TPC-H, and `docs/usage/organized-data-generation.md` reflects standalone `--file-layout parts=N` (PR #570 merged).
- [ ] Sorted Delta and Iceberg are rechecked. A fix is committed locally but not pushed, and waits for the release PRs [T-SORTED].
- [ ] The list of benchmarks that still convert from text is taken from the released package.
- [ ] The bundled library version is confirmed. The candidate requires 0.5.1, while the speed figures are for 0.4.11.
- [ ] Memory wording is rechecked. Version 0.5.0 and later bound it more tightly [P123].
- [ ] The final changelog still agrees on which platforms load partitioned Parquet. Cite the organized data generation guide (`docs/usage/organized-data-generation.md`) for TPC-DI input layouts rather than the changelog.

---

# Appendix A: Sources opened

| Code | Source |
|---|---|
| B25, B26 | benchbox-site `origin/next`: `blog/2026-12-21-moving-generation-to-benchbox-datagen.md`, `blog/2026-12-22-rebuilding-tpc-di-in-benchbox.md` |
| ORG-GUIDE | benchbox-site `origin/next`: `docs/usage/organized-data-generation.md` |
| STYLE | benchbox-site `origin/next`: `drafts/STYLE_GUIDE.md` |
| O29, PILOT | benchbox-site branch `docs/blog-v061-outlines` (draft PR #574): `drafts/building-benchbox/outlines/29-v0-6-1-release-overview.md`, `drafts/benchbox-in-action/research/file-layout-pilot-2026-12-29.md` |
| CL | BenchBox `origin/chore/release-0.6.1-candidate:CHANGELOG.md` |
| C060 | BenchBox `v0.6.0:benchbox/core/runner/conversion.py` |
| ADR, GUIDE | BenchBox `origin/develop`: `docs/internal/adr/adr-benchbox-datagen.md`, `docs/operations/part-set-datagen.md` |
| CERT | BenchBox `origin/develop:_project/analysis/organized-datagen-certification-0.4.10/RESULTS.md`; processor from `cells/linux-h2odb-sf10.json` |
| P5028, P5037, P5167, P5271, P5319, P5339, P5510 | BenchBox pull requests. The 116 issues are in the 26 December comment on #5037 |
| P67, P106, P107, P115, P119, P123 | benchbox-datagen pull requests |
| RAW-049 | `comparison.json` from [run 51368061146](https://github.com/BenchBox-dev/BenchBox/actions/runs/51368061146) |
| RAW-LEGACY | `organized.json` from [run 48925948125](https://github.com/BenchBox-dev/BenchBox/actions/runs/48925948125) |
| T-PARTS, T-SORTED | Tracker items `datagen-part-set-performance`, `sorted-open-tables-stage-delimited-files-20261230` |
| REV-MULTI | Adversarial review note `2026-12-27-212938-multipart-datagen-adversarial-review.md` |
| S-PARQ | Investigation session 01a29a7c-3e95-713e-848d-671db52e8de7 |
| REV-PERF | `datagen-adversarial-review.md` from that investigation |
| S-TPCGEN | Investigation session 01a212e7-4419-7163-b10b-e18d7eaa1a02 |

Link only the public PRs, the changelog and the guide from the post. Sessions, tracker items and review files are internal evidence.

# Appendix B: Numbers to keep out

| Value | Why it matters | Why not to publish it |
|---|---|---|
| TPC-H Parquet, SF 1: 3.6 to 2.6 s, 1,305 to 263 MiB. Delta: 6.8 to 4.7 s, 1,273 to 267 MiB. ClickBench: 2.1 to 1.3 s, 676 to 150 MiB [PILOT:20-22] | **A direct 0.6.0 comparison.** BenchBox 0.6.0 ran library 0.4.11, the newest it accepts, against a development build | Its own note says "Do not publish": unreleased build, busy laptop. It also does not test the original 0.4.5 library |
| H2ODB SF 10 sorted in Python: 707 s median, 2,582 MiB ([run 48925945565](https://github.com/BenchBox-dev/BenchBox/actions/runs/48925945565)) | **The closest figure for 0.6.0's sorting route.** `sorting.py` and the H2ODB code are unchanged from that commit to v0.6.0. Same processor model and sort key as the 1,114 s and 61.1 s runs. It suggests our first Rust sort was slower than the Python it replaced | Library 0.4.1, uncompressed output and a different test script. PR #5028 says the run supports no speed claim |
| "2.6-31 times faster" for native sorted output | The claim we withdrew [S-TPCGEN, turn 146] | It is false, and only the session records the figure. Describe it without the number |
| H2ODB memory 112 to 395 MiB [P119] | The cost of the faster writer | True for 0.4.11 only. A separate 0.5.0 run shows a 239 MiB median ([run 52355459922](https://github.com/BenchBox-dev/BenchBox/actions/runs/52355459922)). Say "more memory" |
| Sorted Delta 568 MiB, plain Delta 276 MiB, SF 1 [PILOT:46] | Size of the known defect | Pilot figure, and the defect may be fixed first |
| 0.4.11 and 0.5.0 budget runs side by side | Tempting as a newer comparison | Different processors. ClickBench 0.4.11 at SF 10 took 10.8 s in one hosted run and 20.02 s in another |

# Appendix C: What post 25 claimed or left open

| Post 25 said | Now | Use in post 30 |
|---|---|---|
| Parquet is written "without reparsing delimited text" [B25:52] | True, but 0.6.0 also wrote and kept the text. Correction PR updates the live post | The opening |
| Only standalone Python writes Parquet with no staging files | `benchbox run` now does too, for most benchmarks | Second section |
| Library range `>=0.4.5,<0.5` [B25:17,131] | The candidate requires `>=0.5.1,<0.6` | Release check only |
| Patch releases never change existing output [B25:131] | Held through the new sort and writer. The later change to taxi amounts shipped as 0.5.0 | One sentence on why the speed work was safe |
| Sorted TPC-DI data is refused by name [B25:132], "lifted in v0.6.1" [B26:83] | Sorting, clustering and splitting work for non-standard runs. Partitioning is not listed | One closing sentence |
| Real NYC Taxi data is downloaded; FlightData is synthetic only below SF 0.1 | Unchanged | Label those two speed rows "synthetic" |
| Asked which output option readers wanted next | No reader requests found | Do not imply that readers asked |

**An important detail:** 0.6.0 accepts any 0.4 library from 0.4.5, so a new 0.6.0 installation can already receive 0.4.11 and its faster writer. The faster writer is therefore not exclusive to 0.6.1. Writing the data once is.

# Appendix D: Timeline

| Date (UTC) | Event | Source |
|---|---|---|
| 12 Dec | PR #5037 opens. Early comparison runs | [P5037], [RAW-LEGACY] |
| 15 Dec | PR #5028 merges with the speed claim withdrawn | [P5028] |
| 19 Dec | v0.6.0 tagged | git tag |
| 21 Dec | First Rust sort released in library 0.4.7. Python read-back spotted and stopped | [P67], [S-PARQ, turns 1-3] |
| 23 Dec | H2ODB takes 1,114 s sorted | [RAW-049] |
| 24 Dec | New sort (0.4.10) and single writer (0.4.11) released. PR #5271 merges | [P115], [P119], [P5271] |
| 26 Dec | PR #5037 closes unmerged | [P5037] |
| 28 Dec | Split files in one ordinary run | [P5510] |
| 30 Dec | BenchBox requires library 0.5.1 | PR #5585 |

# Appendix E: Corrections to the brief

- **"No measurement of 0.6.0 is known":** two partial ones exist (Appendix B). Neither supports a public speed claim.
- **"Released users probably never had the slow sort":** confirmed for BenchBox 0.6.0, which sorted in Python and passed no layout to the library (`v0.6.0:benchbox/utils/native_datagen.py:131-141`). Direct users of library 0.4.7-0.4.9 could have met it.
- **Post 29's outline bans "times faster" figures from generator versions.** That suits a release overview. This post uses them with labels, so the two do not conflict.
- **Not checked:** No commands from the plan have been run against a released 0.6.1 wheel yet, and 0.6.1's final contents still need to be confirmed on PyPI.
