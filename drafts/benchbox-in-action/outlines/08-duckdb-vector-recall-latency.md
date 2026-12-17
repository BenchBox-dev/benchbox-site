# Outline: Did DuckDB use the index? Checking vector search recall and latency

[Draft](../drafts/08-duckdb-vector-recall-latency.md)

1. **Hook:** a dry run rejected a registered benchmark.
   - `benchbox run ... --benchmark vector_search ... --dry-run` printed `Unknown benchmark: vector_search`.
2. **Trace:** dry-run previews kept their own hard-coded benchmark list.
   - The real run path used the registry. The preview path did not.
   - Fixed on develop in #5051. Not in a release.
3. **Better question:** the fix made the preview work, which raised the real question: did DuckDB use an approximate index, and what did it give up?
4. **Run it:** a short example from the develop checkout.
5. **What to look for:**
   - A verified `HNSW_INDEX_SCAN`.
   - recall@10 against the exact top ten, and latency.
   - A skipped Q5 when VSS is absent, which means unknown recall, not zero.
6. **Evidence:** the one verified development example, with its limits.
7. **Width-aware sizing:** why vector count must change with embedding width.
8. **Engineering decision:** set a recall floor first, then compare latency.
9. **Sources:** link to the worked examples, DuckDB VSS and the registry and index changes.
