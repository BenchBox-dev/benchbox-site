# Outline: Moving BenchBox Data and Query Generation to Rust

**Reader:** BenchBox users, and people who maintain generated test data or
benchmarks and are deciding whether to own their generator.

**Post type:** Architecture/design.

**Target length:** 1,800-2,300 words.

**Thesis:** BenchBox replaced its bundled C tools, DIGen and Python generators
with one Rust library because each old generator had failed in a different way
(wrong data on one OS, Java, memory walls), and the one library can be checked
against all of them. The move is mostly done; retirement of the old generators
is still to come.

**Evidence:** `../research/benchbox-datagen-native-generation-2026-12-17.md`
(M1-M11, B1-B9, U1-U7, L1-L4). Items the sources do not support are listed at
the end of that note and left out of the post.

**Status the post must keep:** BenchBox 0.6.0 ships `benchbox-datagen>=0.4.5,<0.5`
with output contracts (core #5133); TPC-DI (DIGen removed in #5123), Vector Search
(#5094) and TPC-DS OBT are native-only; retirement of the C tools and remaining
legacy Python generators is still to come.

## Sections

1. **Opening and TL;DR.** What moved, what it replaced, the status.
2. **Why we moved.** (M2-M6, M10) Four failure modes, one fact each:
   wrong TPC-H values from a macOS `dbgen` build; platform differences in
   the shipped binaries; Java for TPC-DI; Python generators and converter at
   120 s and 3 GiB at SF 1. Then the probe that made the move credible: upstream
   Rust crates matched `dbgen` and `dsdgen` byte for byte (M7).
3. **What we built.** (B1-B6) The library in one paragraph; a table of what it
   generates; features (multi-part, byte-capped row groups, compression); how
   data and queries both come from one place (M9).
4. **How we know it is the same data.** (B7, B3, M8) Golden digests, parity
   gates, the oracle strategy for OBT and queries, and the carried patch.
5. **What users get.** (U1-U5, B8, B9) Install; speed in two separate tables;
   TPC-DI numbers; explicit errors; what ranks (U6, U7).
6. **What we learned.** (L1-L3) Short: pinning the version exactly turned
   `develop` red on a hash-only change; output contracts are the fix, in 0.6.0
   final. One paragraph, not a section on its own design.
7. **What is still to come.** (L4, U7) Retirement of each legacy generator,
   with the ADR's conditions; reruns of published results.
8. **Try it.** Commands that work today.

## Voice checks

- "We"; no first person singular; no tracker ids, agent names, rounds, waves.
- No em or en dashes. Define scale factor, golden digest, parity once.
- Never divide a number from one host by a number from another.
