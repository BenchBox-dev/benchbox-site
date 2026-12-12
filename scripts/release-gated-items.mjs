#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { compareVersions } from "./check-blog-publication.mjs";

const REQUIRES_RELEASE = /^requires_release: (\d+\.\d+\.\d+)\s*$/m;
const TAG = /^v(\d+\.\d+\.\d+)$/;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

function show(cwd, ref, file) {
  return JSON.parse(execFileSync("git", ["show", `${ref}:${file}`], { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
}

export function releaseGatedItems({ cwd = process.cwd(), ref, release }) {
  const version = TAG.exec(release)?.[1];
  if (!version) throw new Error(`release ${release} is not of the form vX.Y.Z`);
  const gated = [];
  for (const [id, entry] of Object.entries(show(cwd, ref, "index.json").items)) {
    if (entry.status !== "blocked" || !SAFE_ID.test(id)) continue;
    const required = REQUIRES_RELEASE.exec(show(cwd, ref, `items/${id}.json`).context ?? "")?.[1];
    if (required && compareVersions(required, version) <= 0) gated.push({ id, title: entry.title, required });
  }
  return gated.sort((a, b) => a.id.localeCompare(b.id));
}

function inline(text) {
  return String(text)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[\\`*_{}[\]<>()#+!|~&]/g, (char) => `\\${char}`)
    .replace(/@/g, "@&#8203;")
    .replace(/:\/\//g, ":&#8203;//")
    .replace(/www\./gi, (match) => `${match.slice(0, 3)}&#8203;.`);
}

export function formatGatedItems(items, repo) {
  if (items.length === 0) return "No blocked tracker item waits on this release.";
  return [
    "Blocked tracker items that wait on this release; unblock each one:",
    "",
    ...items.map(({ id, title, required }) => `- [\`${id}\`](https://github.com/${repo}/blob/todo-state/items/${id}.json) (requires ${required}): ${inline(title)}`),
  ].join("\n");
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [ref, release, repo] = process.argv.slice(2);
  process.stdout.write(formatGatedItems(releaseGatedItems({ ref, release }), repo));
}
