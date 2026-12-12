import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { formatGatedItems, releaseGatedItems } from "./release-gated-items.mjs";

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
};

function store(t, items) {
  const dir = mkdtempSync(path.join(tmpdir(), "release-gated-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: dir, env: ENV, encoding: "utf8" });
  git("init", "-q", "-b", "todo-state");
  mkdirSync(path.join(dir, "items"));
  const index = { schema_version: 4, items: {} };
  for (const { id, status, context } of items) {
    index.items[id] = { claim: null, needs: [], priority: "medium", status, title: `Title of ${id}` };
    writeFileSync(path.join(dir, "items", `${id}.json`), JSON.stringify({ context }));
  }
  writeFileSync(path.join(dir, "index.json"), JSON.stringify(index));
  git("add", "-A");
  git("commit", "-q", "-m", "state");
  return dir;
}

test("lists only blocked items whose required release is the new release or earlier", (t) => {
  const cwd = store(t, [
    { id: "post-on-0-6-0", status: "blocked", context: "Waits on the release.\nrequires_release: 0.6.0" },
    { id: "post-on-0-5-2", status: "blocked", context: "requires_release: 0.5.2\nlater note" },
    { id: "later-release", status: "blocked", context: "requires_release: 0.10.0" },
    { id: "already-open", status: "open", context: "requires_release: 0.6.0" },
    { id: "blocked-otherwise", status: "blocked", context: "Blocked on the owner's review of the v0.6.0 post." },
    { id: "inline-mention", status: "blocked", context: "Set requires_release: 0.6.0 on its own line." },
  ]);
  assert.deepEqual(releaseGatedItems({ cwd, ref: "HEAD", release: "v0.6.0" }), [
    { id: "post-on-0-5-2", title: "Title of post-on-0-5-2", required: "0.5.2" },
    { id: "post-on-0-6-0", title: "Title of post-on-0-6-0", required: "0.6.0" },
  ]);
});

test("refuses a release that is not a vX.Y.Z tag", (t) => {
  const cwd = store(t, []);
  assert.throws(() => releaseGatedItems({ cwd, ref: "HEAD", release: "0.6.0" }), /vX\.Y\.Z/);
});

test("the issue text links each gated item and says so when there are none", () => {
  assert.equal(formatGatedItems([], "o/r"), "No blocked tracker item waits on this release.");
  assert.match(
    formatGatedItems([{ id: "a", title: "Publish a", required: "0.6.0" }], "o/r"),
    /^- \[`a`\]\(https:\/\/github\.com\/o\/r\/blob\/todo-state\/items\/a\.json\) \(requires 0\.6\.0\): Publish a$/m,
  );
});
