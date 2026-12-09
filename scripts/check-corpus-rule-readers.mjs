#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const ALLOWLIST_FILE = "inventory/corpus-rule-reader-allowlist.json";
export const MAX_ALLOWLIST_ENTRIES = 15;
const CONTRACT_FILE = fileURLToPath(
  new URL("../explorer/test-fixtures/next-read-model/next_read_model_contract.json", import.meta.url),
);
const RULE_COLUMNS = new Set(["corpus_class", "corpus_lanes"]);

function ruleValues() {
  const contract = JSON.parse(readFileSync(CONTRACT_FILE, "utf8"));
  const values = contract.tables.results.added_columns
    .filter((column) => RULE_COLUMNS.has(column.name))
    .flatMap((column) => column.allowed_values);
  if (values.length === 0) throw new Error(`${CONTRACT_FILE} lists no corpus class or lane values`);
  return [...new Set(values)].sort();
}

const RULE_VALUES = ruleValues();
const DISTINCT_VALUES = RULE_VALUES.filter((value) => value.includes("_"));
const SHARED_VALUES = RULE_VALUES.filter((value) => !value.includes("_"));
const STORED_FIELDS = ["compliance_class", "conformance_class", "complianceClass", "conformanceClass"];

const SCANNED_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".cts", ".astro"]);
const ALLOWED_PATHS = [
  /^docs\//,
  /^blog\//,
  /^drafts\//,
  /^release-pin\//,
  /(^|\/)node_modules\//,
  /(^|\/)(tests?|__tests__|e2e|test-fixtures)\//,
  /\.(test|spec)\.[cm]?[jt]sx?$/,
  /^explorer\/src\/types\.ts$/,
  /^explorer\/src\/lib\/corpusLabels\.ts$/,
  /^explorer\/src\/lib\/corpusLabelQueries\.ts$/,
  /^scripts\/check-corpus-rule-readers\.mjs$/,
];

const quoted = (values) => new RegExp(values.map((value) => `['"\`]${value}['"\`]`).join("|"));
const FIELD = new RegExp(
  `\\b(?:${STORED_FIELDS.join("|")})\\b|tpc_?metrics\\??\\.\\??suppressed\\b|\\[['"]suppressed['"]\\]`,
  "i",
);
const TEST = /===?|!==?|\.includes\(|\.has\(|\bcase\b|\bin\b|\bif\s*\(|&&|\|\||\?\s|\[/;
const TABLE_KEY = new RegExp(`(?:^|[{,\\s])(?:${DISTINCT_VALUES.join("|")})\\s*:`);
const OPERAND = String.raw`[\w$.?[\]"']+`;
const NULL_CHECK = new RegExp(
  `${OPERAND}\\s*[!=]==?\\s*(?:null|undefined)\\b|\\b(?:null|undefined)\\s*[!=]==?\\s*${OPERAND}|${OPERAND}\\s*\\?\\?`,
  "g",
);
const DISTINCT = quoted(DISTINCT_VALUES);
const SHARED = quoted(SHARED_VALUES);
const CONTEXT = /class|lane/i;
const COMMENT = /^(\/\/|\*|\/\*)/;

export function isAllowedPath(file) {
  return ALLOWED_PATHS.some((pattern) => pattern.test(file));
}

function lineKind(line) {
  if (TABLE_KEY.test(line)) return "table keyed by rule class or lane values";
  const tested = line.replace(NULL_CHECK, " ");
  if (!TEST.test(tested)) return null;
  if (FIELD.test(tested)) return "stored class field compared";
  if (DISTINCT.test(tested) || (SHARED.test(tested) && CONTEXT.test(tested))) return "rule class or lane value compared";
  return null;
}

export function scanSource(file, source) {
  const findings = [];
  source.split("\n").forEach((raw, index) => {
    const text = raw.trim();
    if (COMMENT.test(text)) return;
    const kind = lineKind(text);
    if (kind !== null) findings.push({ file, line: index + 1, kind, text });
  });
  return findings;
}

export function renderFinding(finding) {
  return `${finding.file}:${finding.line}: ${finding.kind}: ${finding.text}`;
}

export function parseAllowlist(raw) {
  const items = Array.isArray(raw?.entries) ? raw.entries : null;
  if (items === null) return { entries: [], problems: ["allowlist needs an entries array"] };
  const problems = [];
  const entries = items.map((item, index) => {
    const entry = {
      path: typeof item?.path === "string" ? item.path : "",
      pattern: typeof item?.pattern === "string" ? item.pattern : "",
      reason: typeof item?.reason === "string" ? item.reason.trim() : "",
    };
    if (entry.path === "" || entry.pattern === "") problems.push(`allowlist entry ${index} needs a path and a pattern`);
    if (entry.reason === "") problems.push(`allowlist entry ${index} (${entry.path}) has no reason`);
    return entry;
  });
  if (entries.length > MAX_ALLOWLIST_ENTRIES) {
    problems.push(
      `allowlist has ${entries.length} entries, more than ${MAX_ALLOWLIST_ENTRIES}: ` +
        "move the readers to the rule's read model instead of widening the allowlist",
    );
  }
  return { entries, problems };
}

export function evaluate(findings, entries) {
  const problems = [];
  const used = new Set();
  for (const finding of findings) {
    const matched = entries.flatMap((entry, index) =>
      entry.path === finding.file && finding.text.includes(entry.pattern) ? [index] : [],
    );
    if (matched.length === 0) problems.push(renderFinding(finding));
    for (const index of matched) used.add(index);
  }
  entries.forEach((entry, index) => {
    if (!used.has(index)) problems.push(`stale allowlist entry ${index}: ${entry.path} no longer contains ${JSON.stringify(entry.pattern)}`);
  });
  return problems;
}

function gitFiles(root, args) {
  return execFileSync("git", ["-C", root, ...args, "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
}

function worktreeFiles(root) {
  const deleted = new Set(gitFiles(root, ["ls-files", "--deleted"]));
  const tracked = gitFiles(root, ["ls-files"]).filter((file) => !deleted.has(file));
  return [...tracked, ...gitFiles(root, ["ls-files", "--others", "--exclude-standard"])];
}

export function checkTree(root) {
  const allowlistPath = path.join(root, ALLOWLIST_FILE);
  if (!existsSync(allowlistPath)) return [`${ALLOWLIST_FILE} is missing`];
  let raw;
  try {
    raw = JSON.parse(readFileSync(allowlistPath, "utf8"));
  } catch (error) {
    return [`${ALLOWLIST_FILE} is not valid JSON: ${error.message}`];
  }
  const { entries, problems } = parseAllowlist(raw);
  const findings = worktreeFiles(root)
    .filter((file) => SCANNED_EXTENSIONS.has(path.extname(file)) && !isAllowedPath(file))
    .flatMap((file) => scanSource(file, readFileSync(path.join(root, file), "utf8")));
  return [...problems, ...evaluate(findings, entries)];
}

function main() {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const problems = checkTree(root);
  for (const problem of problems) console.log(problem);
  console.log(`corpus rule readers: ${problems.length} findings`);
  return problems.length === 0 ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main());
