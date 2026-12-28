#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";

export const STALE_AFTER_DAYS = 45;
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const POST_NAME = /^(\d{4})-(\d{2})-(\d{2})-[a-z0-9][a-z0-9-]*\.md$/;
const DATE_FIELD = /^([A-Za-z]+)\.? (\d{1,2}), (\d{4})$/;
const DEST_SUFFIX = /^\(\s*<?([^)\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const PLAN_NOTE = "Time-sensitive figures";
const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;
const FACTS_VERIFIED = /^(-|never|\d{4}-\d{2}-\d{2})$/;
const NUMBER_PREFIX = /^(\d+)-/;
const DEVELOP_BRANCH_URL = /https?:\/\/github\.com\/BenchBox-dev\/[^/\s)]+\/(?:blob|tree)\/develop\/[^\s)>]*/gi;
const RETIRED_ORG_URL = /(?:https?:\/\/)?github\.com\/(oxbow-analytics\/benchbox|benchbox\/benchbox|joeharris76\/benchbox)(?:\.git)?(?=[/\s?#)"'`]|$)/gi;
const PERSONAL_REPO_MIGRATION_DATE = "2026-08-31";
const V060_RELEASE_DATE = "2026-12-19";
const WITHHELD_NOTE = /\bpublication\s+withheld\b|(?:^|[.;]\s*)(?!not\s+)withheld\b|\b(?:draft|post|article)\s+(?:is\s+)?withheld\b/i;
const INFORMAL_HOLD_NOTE = /(?:^|[.;]\s*)held\b|\b(?:publication|draft|post|article)\s+(?:is\s+)?held\b|(?<!\bnot\s+)\bon\s+hold\b/i;
const DRAFT_FILENAME_LINK = /^(?:\.\/)?\d{2}-[^/]+\.md$/;
const DRAFT_SUBPATH_LINK = /(?:^|\/)drafts\/\d{2}-[^/]+\.md$/;
const ARCHIVED_PATH = /(?:^|\/)archived(?:\/|$)/;
const BLOG_IMAGE_REF = /^(?:\.\/|\/?blog\/)?images\/([^/?#]+)$/;
const RETAINED_ASSET_REASON = /\b(?:no draft links|public URL|unreferenced|retained intentionally|exception)\b/i;
const NEGATED_PUBLIC_URL = /\b(?:not|no)\s+(?:a\s+)?public\s+URL\b/i;
const ASSETS_BLOG_IMAGE = /`blog\/images\/([^`\s/]+)`/g;
const REF_DEF_LINE = /^\s{0,3}\[(?!\^)([^\]]+)\]:\s*<?([^\s>]+)>?/;
const HTML_IMG_TAG = /<img\b[\s\S]*?>/gi;
const HTML_IMG_SRC_ATTR = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i;
const INLINE_PLATFORM_OPTION = /`([^`\n]*--platform-option[^`\n]*)`/g;
const OPTION_PLACEHOLDER = /[<>{}]|\.\.\./;
const OPTION_PLACEHOLDER_KEY = /^[A-Z_]+$/;
const OPTION_SHELL_SAMPLES = ["1", "true", "1.0"];
const QUEUE_REQUIRES_RELEASE = /\b(?:Requires BenchBox|requires_release:)\s+(\d+\.\d+\.\d+)\b/i;
const PRERELEASE_MARKERS = [
  { pattern: /\[(?:TODO|PLACEHOLDER)\b/i, label: "unfinished placeholder marker" },
  { pattern: /\bon `develop`/i, label: "pre-release develop branch reference" },
  { pattern: /\bdevelopment checkout\b/i, label: "development checkout instruction" },
  { pattern: /\bplanned for (?:BenchBox )?\d+\.\d+\.\d+\b/i, label: "pre-release planned-version wording" },
  { pattern: /\bis not shipped\b/i, label: "pre-release unshipped wording" },
  { pattern: /\b\d+\.\d+\.\d+rc\d+\b/i, label: "release-candidate version reference" },
];

const DRAFT_LOCAL_TARGET = /^\.\.\/(?:images|outlines|research|drafts)\//;

export function parseFrontMatter(source) {
  const normalized = source.replace(/\r\n?/g, "\n");
  if (!/^---(?:\n|$)/.test(normalized)) return { front: null, invalid: false };
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(normalized);
  if (!match) return { front: null, invalid: true };
  try {
    const parsed = parseYaml(match[1]);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { front: parsed, invalid: false };
    }
    return { front: null, invalid: true };
  } catch {
    return { front: null, invalid: true };
  }
}

export function frontMatterOf(source) {
  return parseFrontMatter(source).front;
}

export function isoFromPostDate(value) {
  const match = DATE_FIELD.exec(String(value).trim());
  if (!match) return null;
  const word = match[1].toLowerCase();
  const month = MONTH_NAMES.findIndex((name) => name === word || name.slice(0, 3) === word);
  if (month < 0) return null;
  return `${match[3]}-${String(month + 1).padStart(2, "0")}-${match[2].padStart(2, "0")}`;
}

function hasTags(value) {
  if (Array.isArray(value)) return value.some((tag) => String(tag).trim());
  return typeof value === "string" && value.split(",").some((tag) => tag.trim());
}

export function postFindings(posts) {
  const findings = [];
  for (const { name, source } of posts) {
    const file = `blog/${name}`;
    const nameMatch = POST_NAME.exec(name);
    if (!nameMatch) {
      findings.push(`${file}: file name must be YYYY-MM-DD-slug.md`);
      continue;
    }
    const front = frontMatterOf(source);
    if (!front) {
      findings.push(`${file}: missing or invalid front matter`);
      continue;
    }
    if (front.blogpost !== true) findings.push(`${file}: front matter needs blogpost: true`);
    if (typeof front.author !== "string" || !front.author.trim()) findings.push(`${file}: front matter needs author`);
    if (!hasTags(front.tags)) findings.push(`${file}: front matter needs tags`);
    const iso = isoFromPostDate(front.date);
    if (!iso) findings.push(`${file}: date must read Month D, YYYY`);
    else if (iso !== `${nameMatch[1]}-${nameMatch[2]}-${nameMatch[3]}`) {
      findings.push(`${file}: date ${front.date} does not match the file name date`);
    }
  }
  return findings;
}

function versionParts(version) {
  return version.split(".").map(Number);
}

export function compareVersions(left, right) {
  const a = versionParts(left);
  const b = versionParts(right);
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

export function pinnedVersion(root, env = process.env) {
  if (env.DOCS_INPUTS) return null;
  const file = path.join(root, "release-pin", "manifest.json");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  if (typeof manifest.package_version !== "string" || !RELEASE_VERSION.test(manifest.package_version)) {
    throw new Error(`${file}: package_version must read X.Y.Z`);
  }
  return manifest.package_version;
}

export function releaseFindings(posts, available) {
  const findings = [];
  for (const { name, source } of posts) {
    const front = frontMatterOf(source);
    if (!front || !Object.hasOwn(front, "requires_release")) continue;
    const file = `blog/${name}`;
    const required = front.requires_release;
    if (typeof required !== "string" || !RELEASE_VERSION.test(required)) {
      findings.push(`${file}: requires_release must read X.Y.Z`);
    } else if (available !== null && compareVersions(required, available) > 0) {
      findings.push(`${file}: requires_release ${required} is above the pinned release ${available}; merge this post to next, which reaches main with the release`);
    }
  }
  return findings;
}

function queueRows(scheduleSource) {
  const section = /## Upcoming queue\n([\s\S]*?)\n---/.exec(scheduleSource);
  if (!section) return null;
  const rows = section[1].split("\n").filter((line) => line.startsWith("|"));
  const header = rows[0]?.split("|").slice(1, -1).map((cell) => cell.trim()) ?? [];
  const body = rows.slice(2).map((line) => line.split("|").slice(1, -1).map((cell) => cell.trim()));
  return { header, body };
}

function parseIsoCalendarDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return ms;
}

export function queueFindings({ scheduleSource, draftFiles, readDraft, today }) {
  const findings = [];
  const warnings = [];
  const table = queueRows(scheduleSource);
  if (!table) return { findings: ["drafts/PUBLICATION_SCHEDULE.md: no Upcoming queue table"], warnings };
  const column = (name) => table.header.indexOf(name);
  const [article, source, notes, verified] = ["Article", "Source", "Blockers / notes", "Facts verified"].map(column);
  if ([article, source, notes, verified].some((index) => index < 0)) {
    return { findings: ["drafts/PUBLICATION_SCHEDULE.md: queue needs Article, Source, Facts verified and Blockers / notes columns"], warnings };
  }
  const todayDate = new Date(today);
  const todayUtcMs = Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), todayDate.getUTCDate());
  const linked = new Map();
  let unverified = 0;
  for (const row of table.body) {
    const label = row[article];
    const target = /\]\(([^)]+)\)/.exec(row[source] ?? "")?.[1];
    if (!target) {
      findings.push(`queue row "${label}": Source needs a link`);
      continue;
    }
    const file = path.posix.join("drafts", target);
    if (linked.has(file)) findings.push(`queue row "${label}": ${file} is already queued as "${linked.get(file)}"`);
    linked.set(file, label);
    const draft = readDraft(file);
    if (draft === null) {
      findings.push(`queue row "${label}": ${file} does not exist`);
      continue;
    }
    const front = frontMatterOf(draft);
    const held = front?.hold !== undefined;
    const withheld = WITHHELD_NOTE.test(row[notes] ?? "");
    const informallyHeld = !withheld && INFORMAL_HOLD_NOTE.test(row[notes] ?? "");
    if (withheld && !held) findings.push(`queue row "${label}": marked withheld but ${file} has no hold field`);
    if (informallyHeld && !held) {
      findings.push(`queue row "${label}": notes mark row held without Publication withheld and ${file} has no hold field`);
    }
    if (informallyHeld && held) {
      findings.push(`queue row "${label}": ${file} has a hold field; mark the queue row Publication withheld instead of informal held wording`);
    }
    if (held && !withheld && !informallyHeld) {
      findings.push(`${file}: has a hold field but its queue row is not marked withheld`);
    }
    const requiredByNote = QUEUE_REQUIRES_RELEASE.exec(row[notes] ?? "")?.[1];
    if (requiredByNote) {
      const declared = front && Object.hasOwn(front, "requires_release") ? String(front.requires_release) : null;
      if (declared !== requiredByNote) {
        findings.push(`queue row "${label}": notes require BenchBox ${requiredByNote} but ${file} front matter has requires_release ${declared ?? "unset"}`);
      }
    }
    const factsVerified = row[verified];
    if (!FACTS_VERIFIED.test(factsVerified ?? "")) {
      findings.push(`queue row "${label}": Facts verified must be -, never or YYYY-MM-DD`);
      continue;
    }
    let verifiedMs = null;
    if (factsVerified !== "-" && factsVerified !== "never") {
      verifiedMs = parseIsoCalendarDate(factsVerified);
      if (verifiedMs === null) {
        findings.push(`queue row "${label}": Facts verified date ${factsVerified} is not a valid calendar date`);
        continue;
      }
      if (verifiedMs > todayUtcMs) {
        findings.push(`queue row "${label}": Facts verified date ${factsVerified} is in the future`);
        continue;
      }
    }
    if (/time-sensitive/i.test(row[notes])) {
      if (factsVerified === "-") findings.push(`queue row "${label}": time-sensitive rows need a Facts verified date or never`);
      else if (factsVerified === "never") unverified += 1;
      else if (today - verifiedMs > STALE_AFTER_DAYS * 86400000) {
        warnings.push(`queue row "${label}": facts last verified ${factsVerified}; re-verify before publishing`);
      }
    }
  }
  for (const file of draftFiles) {
    if (!linked.has(file)) findings.push(`${file}: draft has no row in the Upcoming queue`);
  }
  if (unverified > 0) warnings.push(`${unverified} time-sensitive queue rows have never had their facts verified`);
  return { findings, warnings };
}

function proseLines(source) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const result = [];
  let fence = null;
  let inFrontMatter = lines[0] === "---" && lines.slice(1).includes("---");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (inFrontMatter) {
      if (index > 0 && line === "---") inFrontMatter = false;
      continue;
    }
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!fence) fence = { marker, len };
      else if (fence.marker === marker && len >= fence.len && /^\s*(`{3,}|~{3,})\s*$/.test(line)) fence = null;
      continue;
    }
    if (!fence) result.push({ line, number: index + 1 });
  }
  return result;
}

export function draftFrontMatterFindings(drafts) {
  const findings = [];
  for (const { file, source } of drafts) {
    if (ARCHIVED_PATH.test(file)) continue;
    const { front, invalid } = parseFrontMatter(source);
    if (invalid) {
      findings.push(`${file}: invalid front matter YAML`);
      continue;
    }
    if (!front) {
      findings.push(`${file}: missing front matter`);
      continue;
    }
    if (front.blogpost !== true) findings.push(`${file}: front matter needs blogpost: true`);
    if (!Object.hasOwn(front, "date") || front.date === null || String(front.date).trim() === "") {
      findings.push(`${file}: front matter needs date`);
    }
    if (typeof front.author !== "string" || !front.author.trim()) findings.push(`${file}: front matter needs author`);
    if (typeof front.type !== "string" || !front.type.trim()) findings.push(`${file}: front matter needs type`);
    if (!hasTags(front.tags)) findings.push(`${file}: front matter needs tags`);
    if (typeof front.meta_description !== "string" || !front.meta_description.trim()) {
      findings.push(`${file}: front matter needs non-empty meta_description`);
    }
    if (Object.hasOwn(front, "status")) findings.push(`${file}: front matter must not include status`);
    if (Object.hasOwn(front, "title")) findings.push(`${file}: front matter must not include title`);
    if (!proseLines(source).some(({ line }) => /^#\s+\S/.test(line))) {
      findings.push(`${file}: draft must include an H1 (# Title) heading`);
    }
  }
  return findings;
}

export function draftReleaseFindings(drafts, { reportInvalid = true } = {}) {
  const findings = [];
  for (const { file, source } of drafts) {
    if (ARCHIVED_PATH.test(file)) continue;
    const { front, invalid } = parseFrontMatter(source);
    if (invalid) {
      if (reportInvalid) findings.push(`${file}: invalid front matter YAML`);
      continue;
    }
    if (!front || !Object.hasOwn(front, "requires_release")) continue;
    const required = front.requires_release;
    if (typeof required !== "string" || !RELEASE_VERSION.test(required)) {
      findings.push(`${file}: requires_release must read X.Y.Z`);
    }
  }
  return findings;
}

function normalizePostNumber(value) {
  const text = String(value).trim();
  return /^\d+$/.test(text) ? String(Number(text)) : text;
}

function findClosingBackticks(text, start, count) {
  let index = start;
  while (index < text.length) {
    if (text[index] !== "`") {
      index += 1;
      continue;
    }
    let end = index;
    while (end < text.length && text[end] === "`") end += 1;
    if (end - index === count) return end;
    index = end;
  }
  return -1;
}

function findClosingBracket(text, openIndex) {
  let depth = 0;
  let index = openIndex;
  while (index < text.length) {
    const ch = text[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === "`") {
      let end = index;
      while (end < text.length && text[end] === "`") end += 1;
      const close = findClosingBackticks(text, end, end - index);
      index = close > 0 ? close : end;
      continue;
    }
    if (ch === "[") depth += 1;
    else if (ch === "]") {
      depth -= 1;
      if (depth === 0) return index;
    }
    index += 1;
  }
  return -1;
}

function normalizeRefLabel(label) {
  return label.trim().replace(/\s+/g, " ").toLowerCase();
}

function scanLineTargets(line, number, includeImages, refDefs, results) {
  let index = 0;
  while (index < line.length) {
    const ch = line[index];
    if (ch === "\\") {
      index += 2;
      continue;
    }
    if (ch === "`") {
      let end = index;
      while (end < line.length && line[end] === "`") end += 1;
      const close = findClosingBackticks(line, end, end - index);
      index = close > 0 ? close : end;
      continue;
    }
    const isImage = ch === "!" && line[index + 1] === "[";
    if (isImage || ch === "[") {
      const openIndex = isImage ? index + 1 : index;
      const closeBracket = findClosingBracket(line, openIndex);
      if (closeBracket > openIndex) {
        const label = line.slice(openIndex + 1, closeBracket);
        const destMatch = DEST_SUFFIX.exec(line.slice(closeBracket + 1));
        if (destMatch) {
          const rawTarget = destMatch[1];
          if (isImage || label.trim().length > 0) {
            if (!isImage || includeImages) {
              results.push({ rawTarget, target: rawTarget.split("#")[0], number });
            }
          }
          scanLineTargets(label, number, includeImages, refDefs, results);
          index = closeBracket + 1 + destMatch[0].length;
          continue;
        }
        if (line[closeBracket + 1] === "[") {
          const refClose = findClosingBracket(line, closeBracket + 1);
          if (refClose > closeBracket + 1) {
            const refKey = normalizeRefLabel(line.slice(closeBracket + 2, refClose) || label);
            const rawTarget = refDefs.get(refKey);
            if (rawTarget && (isImage || label.trim().length > 0) && (!isImage || includeImages)) {
              results.push({ rawTarget, target: rawTarget.split("#")[0], number });
            }
            scanLineTargets(label, number, includeImages, refDefs, results);
            index = refClose + 1;
            continue;
          }
        } else if (refDefs.size > 0 && (isImage || label.trim().length > 0)) {
          const rawTarget = refDefs.get(normalizeRefLabel(label));
          if (rawTarget && (!isImage || includeImages)) {
            results.push({ rawTarget, target: rawTarget.split("#")[0], number });
            index = closeBracket + 1;
            continue;
          }
        }
      }
    }
    index += 1;
  }
}

function scanHtmlImages(lines, results) {
  if (lines.length === 0) return;
  const spans = [];
  let joined = "";
  for (const { line, number } of lines) {
    const start = joined.length;
    const visible = stripInlineCode(line);
    joined += `${visible}\n`;
    spans.push({ start, end: joined.length, number });
  }
  if (!joined.includes("<img")) return;
  for (const match of joined.matchAll(HTML_IMG_TAG)) {
    const srcMatch = HTML_IMG_SRC_ATTR.exec(match[0]);
    if (!srcMatch) continue;
    const rawTarget = srcMatch[1] ?? srcMatch[2] ?? srcMatch[3];
    if (!rawTarget) continue;
    const offset = match.index ?? 0;
    const span = spans.find((entry) => offset >= entry.start && offset < entry.end);
    const number = span ? span.number : lines[0].number;
    results.push({ rawTarget, target: rawTarget.split("#")[0], number });
  }
}

function stripHtmlCommentsPreserveLines(source) {
  return source.replace(HTML_COMMENT, (comment) => comment.replace(/[^\n]/g, ""));
}

function extractMarkdownTargets(source, { includeImages = true } = {}) {
  const results = [];
  const cleaned = stripHtmlCommentsPreserveLines(source.replace(/\r\n?/g, "\n"));
  const lines = proseLines(cleaned);
  const refDefs = new Map();
  for (const { line } of lines) {
    const defMatch = REF_DEF_LINE.exec(line);
    if (defMatch) refDefs.set(normalizeRefLabel(defMatch[1]), defMatch[2]);
  }
  const contentLines = [];
  for (const entry of lines) {
    if (REF_DEF_LINE.test(entry.line)) continue;
    contentLines.push(entry);
    scanLineTargets(entry.line, entry.number, includeImages, refDefs, results);
  }
  if (includeImages) scanHtmlImages(contentLines, results);
  return results;
}

function hasMarkdownLinkTarget(source, expectedTarget) {
  return extractMarkdownTargets(source, { includeImages: false }).some(({ target }) => target === expectedTarget);
}

export function seriesFindings({ posts, drafts, plans }) {
  const findings = [];
  const postNumbers = new Map();
  const addPostNumber = (series, number, file) => {
    const key = `${series}#${normalizePostNumber(number)}`;
    const list = postNumbers.get(key) ?? [];
    list.push(file);
    postNumbers.set(key, list);
  };
  for (const { name, source } of posts) {
    const front = frontMatterOf(source);
    if (front?.series && front.post_number !== undefined && front.post_number !== null) {
      addPostNumber(String(front.series), front.post_number, `blog/${name}`);
    }
  }
  const filePrefixes = new Map();
  const missingPlanSeries = new Set();
  for (const { file, source } of drafts) {
    const parts = file.split("/");
    const seriesDir = parts[1];
    const baseName = parts[3];
    const front = frontMatterOf(source);
    const series = front?.series ? String(front.series) : seriesDir;
    const hasPostNumber = front && front.post_number !== undefined && front.post_number !== null;
    if (hasPostNumber) {
      addPostNumber(series, front.post_number, file);
    }
    const prefix = NUMBER_PREFIX.exec(baseName)?.[1];
    if (prefix) {
      const key = `${seriesDir}#${Number(prefix)}`;
      const list = filePrefixes.get(key) ?? [];
      list.push(baseName);
      filePrefixes.set(key, list);
    }
    const plan = plans.get(seriesDir);
    if (plan) {
      if (!hasMarkdownLinkTarget(plan.source, `../drafts/${baseName}`)) {
        findings.push(`${file}: draft is not linked from ${plan.file}`);
      }
    } else if (prefix || hasPostNumber) {
      missingPlanSeries.add(seriesDir);
    }
  }
  for (const seriesDir of [...missingPlanSeries].sort()) {
    findings.push(`drafts/${seriesDir}/outlines/series-plan.md: missing series plan for numbered drafts in ${seriesDir}`);
  }
  for (const [key, files] of postNumbers) {
    if (files.length > 1) {
      const [series, number] = key.split("#");
      findings.push(`${series} post_number ${number} is used by multiple posts: ${files.join(", ")}`);
    }
  }
  for (const [key, names] of filePrefixes) {
    if (names.length > 1) {
      const [seriesDir, number] = key.split("#");
      findings.push(`drafts/${seriesDir}/drafts: filename prefix ${number} is used by multiple drafts: ${names.join(", ")}`);
    }
  }
  return findings;
}

export function draftLinkFindings(file, source, exists) {
  const findings = [];
  const base = path.posix.dirname(file);
  for (const { rawTarget, target, number } of extractMarkdownTargets(source, { includeImages: true })) {
    if (!target || target.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    const normalizedTarget = path.posix.normalize(target);
    const localCandidate = path.posix.normalize(path.posix.join(base, normalizedTarget));
    const candidates = DRAFT_LOCAL_TARGET.test(normalizedTarget)
      ? [localCandidate]
      : [
          localCandidate,
          path.posix.normalize(path.posix.join("docs/blog", normalizedTarget)),
          path.posix.normalize(path.posix.join("blog", normalizedTarget)),
        ];
    if (!candidates.some((candidate) => exists(candidate))) {
      findings.push(`${file}:${number}: link ${rawTarget} does not resolve`);
    }
  }
  return findings;
}

function stripInlineCode(line) {
  let out = "";
  let index = 0;
  while (index < line.length) {
    const ch = line[index];
    if (ch === "\\") {
      out += line.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (ch === "`") {
      let end = index;
      while (end < line.length && line[end] === "`") end += 1;
      const close = findClosingBackticks(line, end, end - index);
      if (close > 0) {
        index = close;
        continue;
      }
      out += line.slice(index, end);
      index = end;
      continue;
    }
    out += ch;
    index += 1;
  }
  return out;
}

export function retiredOrgUrlFindings(file, source, { allowHistoricalPersonalRepo = false } = {}) {
  if (ARCHIVED_PATH.test(file)) return [];
  const findings = [];
  const cleaned = stripHtmlCommentsPreserveLines(source.replace(/\r\n?/g, "\n"));
  for (const { line, number } of proseLines(cleaned)) {
    const visible = stripInlineCode(line);
    for (const match of visible.matchAll(RETIRED_ORG_URL)) {
      const slug = match[1].toLowerCase();
      if (allowHistoricalPersonalRepo && slug === "joeharris76/benchbox") continue;
      findings.push(`${file}:${number}: link ${match[0]} uses retired GitHub org; use BenchBox-dev/BenchBox`);
    }
  }
  return findings;
}

export function draftFilenameLinkFindings(file, source, { draftFiles = [] } = {}) {
  if (ARCHIVED_PATH.test(file)) return [];
  const findings = [];
  const base = path.posix.dirname(file);
  const activeDraftSet = new Set(draftFiles);
  const activeDraftNames = new Set(draftFiles.map((draftPath) => path.posix.basename(draftPath)));
  for (const { rawTarget, target, number } of extractMarkdownTargets(source, { includeImages: false })) {
    if (!target || target.startsWith("/") || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    const normalized = path.posix.normalize(target);
    const resolved = path.posix.normalize(path.posix.join(base, normalized));
    const isDraftTarget =
      DRAFT_FILENAME_LINK.test(target) ||
      DRAFT_SUBPATH_LINK.test(target) ||
      activeDraftSet.has(resolved) ||
      (!normalized.includes("/") && activeDraftNames.has(normalized));
    if (isDraftTarget) {
      findings.push(`${file}:${number}: link ${rawTarget} targets a draft filename that breaks on publication`);
    }
  }
  return findings;
}

export function documentedBlogImageExceptions(assetsSource) {
  const exceptions = new Set();
  if (!assetsSource) return exceptions;
  for (const line of assetsSource.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((cell) => cell.trim());
    if (cells.length < 3) continue;
    const [, decision, reason] = cells;
    if (decision.toLowerCase() !== "keep") continue;
    if (NEGATED_PUBLIC_URL.test(reason)) continue;
    if (!RETAINED_ASSET_REASON.test(reason)) continue;
    for (const match of reason.matchAll(ASSETS_BLOG_IMAGE)) {
      exceptions.add(match[1]);
    }
  }
  return exceptions;
}

export function orphanBlogImageFindings({ blogImages, posts, assetsSource = "" }) {
  const referenced = new Set();
  for (const { source } of posts) {
    for (const { target } of extractMarkdownTargets(source, { includeImages: true })) {
      const match = BLOG_IMAGE_REF.exec(target);
      if (match) referenced.add(match[1]);
    }
  }
  const exceptions = documentedBlogImageExceptions(assetsSource);
  const findings = [];
  for (const name of [...blogImages].sort()) {
    if (!referenced.has(name) && !exceptions.has(name)) {
      findings.push(`blog/images/${name}: image is not referenced by any published post in blog/`);
    }
  }
  return findings;
}

function listBlogImages(root) {
  const dir = path.join(root, "blog", "images");
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => entry.name)
    .sort();
}

export function mutableDevelopLinkFindings(file, source) {
  const findings = [];
  for (const { line, number } of proseLines(source)) {
    for (const match of line.matchAll(DEVELOP_BRANCH_URL)) {
      findings.push(`${file}:${number}: link ${match[0]} targets mutable develop branch; pin a release tag, commit SHA, or site doc page`);
    }
  }
  return findings;
}

export function prereleaseFindings(file, source) {
  const findings = [];
  for (const { line, number } of proseLines(source)) {
    for (const { pattern, label } of PRERELEASE_MARKERS) {
      const match = pattern.exec(line);
      if (match) {
        findings.push(`${file}:${number}: published post contains ${label} (${match[0]})`);
      }
    }
  }
  return findings;
}

export function linkFindings(file, source, exists) {
  const findings = [];
  const base = path.posix.dirname(file);
  for (const { rawTarget, target, number } of extractMarkdownTargets(source, { includeImages: true })) {
    if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    if (!exists(path.posix.normalize(path.posix.join(base, target)))) {
      findings.push(`${file}:${number}: link ${rawTarget} does not resolve`);
    }
  }
  return findings;
}

export function planFindings(file, source) {
  if (/\$\d/.test(source) && !source.includes(PLAN_NOTE)) {
    return [`${file}: states prices but lacks a "${PLAN_NOTE}" note pointing to the queue`];
  }
  return [];
}

function listDraftFiles(root) {
  const files = [];
  for (const series of readdirSync(path.join(root, "drafts"), { withFileTypes: true })) {
    const dir = path.join(root, "drafts", series.name, "drafts");
    if (!series.isDirectory() || !existsSync(dir)) continue;
    for (const entry of readdirSync(dir)) {
      if (entry.endsWith(".md")) files.push(`drafts/${series.name}/drafts/${entry}`);
    }
  }
  return files.sort();
}

function listPlans(root) {
  return readdirSync(path.join(root, "drafts"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `drafts/${entry.name}/outlines/series-plan.md`)
    .filter((file) => existsSync(path.join(root, file)));
}

function splitShellWords(command) {
  const words = [];
  let current = "";
  let quote = null;
  for (let index = 0; index < command.length; index += 1) {
    const ch = command[index];
    if (quote) {
      if (ch === quote) quote = null;
      else if (ch === "\\" && quote === '"' && index + 1 < command.length) {
        index += 1;
        current += command[index];
      } else current += ch;
      continue;
    }
    if (ch === "'" || ch === '"') quote = ch;
    else if (/\s/.test(ch)) {
      if (current) {
        words.push(current);
        current = "";
      }
    } else current += ch;
  }
  if (current) words.push(current);
  return words;
}

function optionAlternatives(assignment) {
  const split = assignment.indexOf("=");
  const key = assignment.slice(0, split);
  const value = assignment.slice(split + 1);
  if (!value.includes("|")) return [[key, value]];
  return value.replace(/^[[\]]+|[[\]]+$/g, "").split("|").map((choice) => [key, choice]);
}

function parseOptionCommand(command) {
  const tokens = splitShellWords(command);
  let platform = null;
  let pairs = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    const following = tokens[index + 1] ?? "";
    if (token === "--platform") platform = following;
    else if (token.startsWith("--platform=")) platform = token.slice("--platform=".length);
    else if (token === "--platform-option" && following.includes("=")) pairs = pairs.concat(optionAlternatives(following));
    else if (token.startsWith("--platform-option=") && token.split("=").length >= 3) {
      pairs = pairs.concat(optionAlternatives(token.slice("--platform-option=".length)));
    }
  }
  pairs = pairs.filter(([key]) => !(OPTION_PLACEHOLDER_KEY.test(key) || OPTION_PLACEHOLDER.test(key)));
  if (platform !== null && OPTION_PLACEHOLDER.test(platform)) platform = null;
  return pairs.length === 0 ? null : { platform, pairs };
}

function extractOptionCommands(source) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const commands = [];
  let fence = null;
  let fenceLines = [];
  let fenceStart = 0;
  let inFrontMatter = lines[0] === "---" && lines.slice(1).includes("---");
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (inFrontMatter) {
      if (index > 0 && line === "---") inFrontMatter = false;
      continue;
    }
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const len = fenceMatch[1].length;
      if (!fence) {
        fence = { marker, len };
        fenceLines = [];
        fenceStart = index + 2;
      } else if (fence.marker === marker && len >= fence.len && /^\s*(`{3,}|~{3,})\s*$/.test(line)) {
        const joined = [];
        for (let offset = 0; offset < fenceLines.length; offset += 1) {
          let buf = fenceLines[offset];
          const startLine = fenceStart + offset;
          while (buf.endsWith("\\") && offset + 1 < fenceLines.length) {
            offset += 1;
            buf = `${buf.slice(0, -1)} ${fenceLines[offset]}`;
          }
          joined.push({ text: buf, number: startLine });
        }
        for (const entry of joined) {
          if (entry.text.includes("--platform-option")) commands.push(entry);
        }
        fence = null;
      }
      continue;
    }
    if (fence) {
      fenceLines.push(line);
    } else if (line.includes("--platform-option")) {
      for (const match of line.matchAll(INLINE_PLATFORM_OPTION)) {
        commands.push({ text: match[1], number: index + 1 });
      }
    }
  }
  return commands;
}

function optionValueValid(spec, raw) {
  const text = raw.trim();
  let value = raw;
  switch (spec.value_kind) {
    case "boolean": {
      const lowered = text.toLowerCase();
      if (["true", "1", "yes", "y", "on"].includes(lowered)) value = true;
      else if (["false", "0", "no", "n", "off"].includes(lowered)) value = false;
      else return { ok: false, message: `invalid boolean value '${raw}'` };
      break;
    }
    case "integer":
    case "port": {
      if (!/^[+-]?\d+(_\d+)*$/.test(text)) return { ok: false, message: `invalid integer value '${raw}'` };
      value = Number(text.replace(/_/g, ""));
      if (spec.value_kind === "port" && (value < 1 || value > 65535)) return { ok: false, message: `invalid port '${raw}'` };
      break;
    }
    case "number": {
      if (typeof spec.default !== "number") break;
      if (!/^[+-]?(\d+(_\d+)*\.?\d*|\.\d+)([eE][+-]?\d+)?$|^[+-]?(inf|infinity|nan)$/i.test(text)) {
        return { ok: false, message: `invalid number '${raw}'` };
      }
      value = Number(text.replace(/_/g, ""));
      break;
    }
    default:
      break;
  }
  if (spec.choices !== null && Array.isArray(spec.choices) && spec.choices.length > 0) {
    const shown = String(value);
    if (!spec.choices.includes(shown) && !spec.choices.some((choice) => choice.toLowerCase() === shown.toLowerCase())) {
      return { ok: false, message: `invalid value '${raw}' (allowed: ${spec.choices.join(", ")})` };
    }
  }
  return { ok: true, value };
}

export function loadDocContracts(root, env = process.env) {
  const candidates = [];
  if (env.DOCS_INPUTS) candidates.push(path.join(env.DOCS_INPUTS, "doc-contracts.json"));
  candidates.push(path.join(root, "release-pin", "doc-contracts.json"));
  for (const file of candidates) {
    if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  }
  return null;
}

export function platformOptionFindings(file, source, contracts) {
  if (!contracts || ARCHIVED_PATH.test(file)) return [];
  const platforms = contracts.platform_options?.platforms;
  if (!platforms) return [];
  const aliasIndexMap = contracts.platform_options.alias_index ?? {};
  const manifestAliases = contracts.platform_manifest?.aliases ?? {};
  const execution = contracts.execution ?? {};
  const selectorPlatforms = new Set(
    "removed_options" in execution
      ? (execution.deployment_selector_platforms ?? [])
      : Object.keys(execution.deployment_alias_keys ?? {}),
  );
  const removedFor = (platform) =>
    "removed_options" in execution
      ? (execution.removed_options ?? []).filter((entry) => entry.platform === platform).map((entry) => entry.key)
      : (execution.deprecated_option_aliases ?? []).filter((entry) => entry.platform === platform).map((entry) => entry.key);
  const normalizePlatform = (raw) => {
    const lowered = raw.toLowerCase();
    const mapped = manifestAliases[lowered] ?? lowered;
    if (!mapped.includes(":")) return mapped;
    const base = mapped.split(":")[0];
    const resolved = manifestAliases[base] ?? base;
    return selectorPlatforms.has(resolved) ? resolved : mapped;
  };
  const checkPlatform = (platform, pairs) => {
    const specs = platforms[platform];
    if (!specs || Object.keys(specs).length === 0) return `platform '${platform}' does not accept platform-specific options`;
    const aliasIndex = aliasIndexMap[platform] ?? {};
    const removed = new Set(removedFor(platform));
    for (const [typed, rawValue] of pairs) {
      const lowered = typed.toLowerCase();
      if (removed.has(lowered)) return `option '${typed}' for platform '${platform}' was removed or deprecated`;
      const canonical = lowered in specs ? lowered : (aliasIndex[lowered] ?? lowered);
      if (!(canonical in specs)) {
        return `unknown --platform-option '${typed}' for platform '${platform}'`;
      }
      if (OPTION_PLACEHOLDER.test(rawValue)) continue;
      let value = rawValue;
      if (value.includes("$")) {
        const sample = OPTION_SHELL_SAMPLES.find((candidate) => optionValueValid(specs[canonical], candidate).ok);
        if (sample !== undefined) value = sample;
      }
      const parsed = optionValueValid(specs[canonical], value);
      if (!parsed.ok) return `${parsed.message} for option '${canonical}'`;
    }
    return null;
  };
  const findings = [];
  const allPlatforms = Object.keys(platforms).sort();
  for (const { text, number } of extractOptionCommands(source)) {
    const example = parseOptionCommand(text);
    if (!example) continue;
    if (example.platform !== null) {
      const resolved = normalizePlatform(example.platform);
      const error = checkPlatform(resolved, example.pairs);
      if (error) findings.push(`${file}:${number}: ${error}`);
    } else if (!allPlatforms.some((candidate) => checkPlatform(candidate, example.pairs) === null)) {
      findings.push(`${file}:${number}: --platform-option ${example.pairs.map(([k, v]) => `${k}=${v}`).join(", ")} is not valid for any BenchBox platform`);
    }
  }
  return findings;
}

export function checkPublication(root, today = Date.now(), available = null, { contracts = loadDocContracts(root) } = {}) {
  const read = (file) => (existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), "utf8") : null);
  const exists = (file) => existsSync(path.join(root, file));
  const blogDir = path.join(root, "blog");
  const posts = readdirSync(blogDir)
    .filter((name) => name.endsWith(".md") && name !== "index.md")
    .sort()
    .map((name) => ({ name, source: readFileSync(path.join(blogDir, name), "utf8") }));
  const draftFiles = listDraftFiles(root);
  const findings = [...postFindings(posts), ...releaseFindings(posts, available)];
  const warnings = [];
  for (const { name, source } of posts) {
    const file = `blog/${name}`;
    const nameMatch = POST_NAME.exec(name);
    const postIso = nameMatch ? `${nameMatch[1]}-${nameMatch[2]}-${nameMatch[3]}` : null;
    const allowHistoricalPersonalRepo = postIso !== null && postIso < PERSONAL_REPO_MIGRATION_DATE;
    findings.push(
      ...mutableDevelopLinkFindings(file, source),
      ...prereleaseFindings(file, source),
      ...retiredOrgUrlFindings(file, source, { allowHistoricalPersonalRepo }),
      ...draftFilenameLinkFindings(file, source, { draftFiles }),
    );
    if (postIso !== null && postIso >= V060_RELEASE_DATE) {
      findings.push(...platformOptionFindings(file, source, contracts));
    }
  }
  findings.push(
    ...orphanBlogImageFindings({
      blogImages: listBlogImages(root),
      posts,
      assetsSource: read("drafts/ASSETS.md") ?? "",
    }),
  );
  const scheduleFile = "drafts/PUBLICATION_SCHEDULE.md";
  const scheduleSource = read(scheduleFile) ?? "";
  const drafts = draftFiles.map((file) => ({ file, source: read(file) ?? "" }));
  const queue = queueFindings({ scheduleSource, draftFiles, readDraft: read, today });
  findings.push(
    ...queue.findings,
    ...linkFindings(scheduleFile, scheduleSource, exists),
    ...draftFrontMatterFindings(drafts),
    ...draftReleaseFindings(drafts, { reportInvalid: false }),
  );
  warnings.push(...queue.warnings);
  const plans = new Map();
  for (const plan of listPlans(root)) {
    const source = read(plan);
    plans.set(plan.split("/")[1], { file: plan, source });
    findings.push(...linkFindings(plan, source, exists), ...planFindings(plan, source));
  }
  findings.push(...seriesFindings({ posts, drafts, plans }));
  for (const { file, source } of drafts) {
    findings.push(
      ...draftLinkFindings(file, source, exists),
      ...retiredOrgUrlFindings(file, source),
      ...platformOptionFindings(file, source, contracts),
    );
    warnings.push(
      ...mutableDevelopLinkFindings(file, source),
      ...draftFilenameLinkFindings(file, source, { draftFiles }),
    );
  }
  return { findings, warnings };
}

function main() {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const { findings, warnings } = checkPublication(root, Date.now(), pinnedVersion(root));
  for (const warning of warnings) console.log(`warning: ${warning}`);
  for (const finding of findings) console.log(finding);
  console.log(`blog publication: ${findings.length} findings, ${warnings.length} warnings`);
  return findings.length === 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main());
