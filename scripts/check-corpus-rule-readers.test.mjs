import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALLOWLIST_FILE,
  MAX_ALLOWLIST_ENTRIES,
  evaluate,
  isAllowedPath,
  parseAllowlist,
  scanSource,
} from "./check-corpus-rule-readers.mjs";

const SCRIPT = fileURLToPath(new URL("./check-corpus-rule-readers.mjs", import.meta.url));

function kinds(source, file = "explorer/src/pages/Leaderboard.tsx") {
  return scanSource(file, source).map((finding) => finding.kind);
}

function entry(overrides = {}) {
  return { path: "explorer/src/a.ts", pattern: "x", reason: "a reason", ...overrides };
}

test("comparisons and membership tests on stored class fields are found", () => {
  assert.deepEqual(kinds('if (result.compliance_class === "official") rank(result);'), ["stored class field compared"]);
  assert.deepEqual(kinds("const hidden = summary.tpc_metrics?.suppressed && !admin;"), ["stored class field compared"]);
  assert.deepEqual(kinds('const ok = KNOWN.has(row["conformanceClass"]);'), ["stored class field compared"]);
});

test("rule class and lane values are found in comparisons, membership and tables", () => {
  assert.deepEqual(kinds('const ranked = row.corpus_class === "power_only";'), ["rule class or lane value compared"]);
  assert.deepEqual(kinds('if (lanes.includes("nonstandard_scale")) skip();'), ["rule class or lane value compared"]);
  assert.deepEqual(kinds('const WORDS = { full_spec: "Full", power_only: "Power" };'), ["table keyed by rule class or lane values"]);
  assert.deepEqual(kinds('case "throughput_only":'), ["rule class or lane value compared"]);
});

test("one-word values count only beside a class or lane name", () => {
  assert.deepEqual(kinds('if (lane === "throughput") return score;'), ["rule class or lane value compared"]);
  assert.deepEqual(kinds('if (row.corpus_class === "partial") warn();'), ["rule class or lane value compared"]);
  assert.deepEqual(kinds('if (phase === "throughput") return row.throughput_at_size;'), []);
  assert.deepEqual(kinds('if (status === "partial") return "Partial pass";'), []);
  assert.deepEqual(kinds('const fill = estimated ? "none" : color;'), []);
});

test("null and undefined checks, assignments and comments are not counted", () => {
  assert.deepEqual(kinds("if (result.compliance_class === null) return;"), []);
  assert.deepEqual(kinds("const recorded = benchmark.compliance_class ?? null;"), []);
  assert.deepEqual(kinds("recorded_compliance_class: stringOrNull(benchmark.compliance_class),"), []);
  assert.deepEqual(kinds('// if (row.corpus_class === "power_only")'), []);
});

test("the rule's read-model parser, documentation and tests may name the vocabulary", () => {
  assert.equal(isAllowedPath("explorer/src/lib/corpusLabels.ts"), true);
  assert.equal(isAllowedPath("explorer/src/lib/__tests__/corpusLabels.test.ts"), true);
  assert.equal(isAllowedPath("docs/design/results-embeds.md"), true);
  assert.equal(isAllowedPath("explorer/e2e/read-model-21/labels.spec.ts"), true);
  assert.equal(isAllowedPath("explorer/src/lib/localResult.ts"), false);
  assert.equal(isAllowedPath("website/src/lib/results-summary.ts"), false);
});

test("an allowlist entry without a reason is refused", () => {
  const { problems } = parseAllowlist({ entries: [entry({ reason: "  " })] });
  assert.deepEqual(problems, ["allowlist entry 0 (explorer/src/a.ts) has no reason"]);
  assert.deepEqual(parseAllowlist({ entries: [entry({ pattern: "" })] }).problems, ["allowlist entry 0 needs a path and a pattern"]);
  assert.deepEqual(parseAllowlist({}).problems, ["allowlist needs an entries array"]);
});

test("an allowlist longer than the limit is refused", () => {
  const entries = Array.from({ length: MAX_ALLOWLIST_ENTRIES + 1 }, (_, index) => entry({ pattern: `p${index}` }));
  const { problems } = parseAllowlist({ entries });
  assert.equal(problems.length, 1);
  assert.match(problems[0], new RegExp(`has ${MAX_ALLOWLIST_ENTRIES + 1} entries, more than ${MAX_ALLOWLIST_ENTRIES}`));
  assert.deepEqual(parseAllowlist({ entries: entries.slice(1) }).problems, []);
});

test("an allowlist entry covers its finding and is stale once nothing matches it", () => {
  const findings = scanSource("explorer/src/a.ts", 'if (row.corpus_class === "power_only") rank();\n');
  assert.deepEqual(evaluate(findings, [entry({ pattern: '=== "power_only"' })]), []);
  const unmatched = evaluate([], [entry({ pattern: '=== "power_only"' })]);
  assert.deepEqual(unmatched, ['stale allowlist entry 0: explorer/src/a.ts no longer contains "=== \\"power_only\\""']);
  assert.equal(evaluate(findings, [entry({ path: "explorer/src/b.ts", pattern: '=== "power_only"' })]).length, 2);
});

function repository(allowlist) {
  const root = mkdtempSync(path.join(os.tmpdir(), "benchbox-corpus-readers-"));
  execFileSync("git", ["init", "--quiet"], { cwd: root });
  mkdirSync(path.join(root, path.dirname(ALLOWLIST_FILE)), { recursive: true });
  writeFileSync(path.join(root, ALLOWLIST_FILE), JSON.stringify(allowlist));
  mkdirSync(path.join(root, "explorer", "src", "lib"), { recursive: true });
  writeFileSync(path.join(root, "explorer", "src", "lib", "clean.ts"), "export const lanes = (row: { lanes: string[] }) => row.lanes;\n");
  return root;
}

function run(root) {
  return spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: "utf8" });
}

test("a seeded TypeScript reader fails the check on the tree", () => {
  const root = repository({ entries: [] });
  try {
    const clean = run(root);
    assert.equal(clean.status, 0, clean.stdout);
    const seeded = path.join("explorer", "src", "lib", "rankFilter.ts");
    writeFileSync(path.join(root, seeded), 'export const ranked = (row: { corpus_class: string }) => row.corpus_class === "full_spec";\n');
    const failed = run(root);
    assert.equal(failed.status, 1, failed.stdout);
    assert.match(failed.stdout, /explorer\/src\/lib\/rankFilter\.ts:1: rule class or lane value compared/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the check on the tree fails on a stale entry and on a missing allowlist", () => {
  const root = repository({ entries: [entry({ path: "explorer/src/lib/clean.ts", pattern: '"power_only"' })] });
  try {
    const stale = run(root);
    assert.equal(stale.status, 1, stale.stdout);
    assert.match(stale.stdout, /stale allowlist entry 0: explorer\/src\/lib\/clean\.ts/);
    rmSync(path.join(root, ALLOWLIST_FILE));
    const missing = run(root);
    assert.equal(missing.status, 1, missing.stdout);
    assert.match(missing.stdout, /corpus-rule-reader-allowlist\.json is missing/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
