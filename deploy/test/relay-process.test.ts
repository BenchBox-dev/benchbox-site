import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { execGhClient } from "../relay-cli.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const workflow = parse(readFileSync(join(root, ".github/workflows/deploy.yml"), "utf8"));

const stub = `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (process.env.GH_FLAKY && fs.existsSync(process.env.GH_FLAKY)) {
  fs.rmSync(process.env.GH_FLAKY);
  process.stderr.write('GraphQL: Something went wrong while executing your query. Please include \`ABCD\` in your report.\\n');
  process.exit(1);
}
const state = JSON.parse(fs.readFileSync(process.env.GH_STATE, 'utf8'));
state.calls.push(args);
const option = (name) => args[args.indexOf(name) + 1];
const [resource, action] = args;
let result = '';
if (resource === 'label') {
  if (process.env.FAIL_LABEL === 'true') process.exit(17);
} else if (action === 'list') {
  const issues = state.issues.filter(issue => issue.open && issue.label === option('--label'));
  result = args.includes('--jq') ? String(issues[0]?.number || '') : JSON.stringify(issues);
} else if (action === 'create') {
  const issue = { number: 100 + state.issues.length, label: option('--label'), body: option('--body'), comments: [], open: true };
  state.issues.push(issue);
  result = 'https://github.com/BenchBox-dev/BenchBox/issues/' + issue.number;
} else {
  const issue = state.issues.find(issue => issue.number === Number(args[2]));
  if (action === 'view') result = JSON.stringify(issue);
  else if (action === 'comment') issue.comments.push({ body: option('--body') });
  else if (action === 'close') { issue.open = false; issue.comments.push({ body: option('--comment') }); }
  else process.exit(18);
}
fs.writeFileSync(process.env.GH_STATE, JSON.stringify(state));
process.stdout.write(result);
`;

test("gh process smoke preserves creation body through A B B A, closes only relay and skips markers", () => {
  const dir = mkdtempSync(join(tmpdir(), "site-relay-"));
  try {
    writeFileSync(join(dir, "gh"), stub);
    chmodSync(join(dir, "gh"), 0o755);
    const statePath = join(dir, "state.json");
    writeFileSync(statePath, JSON.stringify({ calls: [], issues: [{ number: 99, label: "site-bundle-failed", body: "unrelated", comments: [], open: true }] }));
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, GH_STATE: statePath, CORE_SHA: "abc123", GH_TOKEN: "stub", EXPECTED_REJECTION: "false" };
    const run = (mode: string, error: string, extra = {}) => spawnSync(process.execPath, ["--experimental-strip-types", join(root, "deploy/relay-cli.ts"), mode], { env: { ...env, ERROR_TEXT: error, ...extra }, encoding: "utf8" });
    for (const [text, action] of [["producing run concluded null", "created"], ["snapshot_digest changed", "commented"], ["snapshot_digest changed", "no_change"], ["producing run concluded null", "commented"]]) {
      const result = run("fail", text);
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, new RegExp(action));
    }
    let state = JSON.parse(readFileSync(statePath, "utf8"));
    const relay = state.issues[1];
    assert.match(relay.body, /producer-not-concluded/);
    assert.equal(relay.comments.length, 2);
    assert.match(relay.comments[0].body, /snapshot-digest/);
    assert.match(relay.comments[1].body, /producer-not-concluded/);
    assert.equal(run("success", "").status, 0);
    state = JSON.parse(readFileSync(statePath, "utf8"));
    assert.equal(state.issues[0].open, true);
    assert.equal(state.issues[1].open, false);
    assert.match(state.issues[1].comments.at(-1).body, /Closing this issue/);
    const before = readFileSync(statePath, "utf8");
    for (const mode of ["fail", "success"]) assert.equal(run(mode, "probe FAILED", { EXPECTED_REJECTION: "true" }).status, 0);
    const local = workflow.jobs["report-failure"].steps.find((step: { run?: string }) => step.run?.includes("site-deploy-failed"));
    const skipped = spawnSync("bash", ["-c", local.run], { env: { ...env, EXPECTED_REJECTION: "true" }, encoding: "utf8" });
    assert.equal(skipped.status, 0, skipped.stderr);
    assert.equal(readFileSync(statePath, "utf8"), before);
    assert.match(run("fail", "expected_rejection=true").stdout, /created/);
    assert.equal(run("success", "").status, 0);
    const denied = run("fail", "HTTP 503", { FAIL_LABEL: "true" });
    assert.notEqual(denied.status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a successful deploy comments on and closes only open site-deploy-failed issues and respects markers", () => {
  const dir = mkdtempSync(join(tmpdir(), "site-local-"));
  try {
    writeFileSync(join(dir, "gh"), stub);
    chmodSync(join(dir, "gh"), 0o755);
    const statePath = join(dir, "state.json");
    const issue = (number: number, label: string, open = true) => ({ number, label, body: "x", comments: [], open });
    const reset = (issues: object[]) => writeFileSync(statePath, JSON.stringify({ calls: [], issues }));
    const env = { ...process.env, PATH: `${dir}:${process.env.PATH}`, GH_STATE: statePath, GH_TOKEN: "stub", REPO: "BenchBox-dev/benchbox-site", RUN_URL: "https://example.test/runs/9", CORE_SHA: "core111", SITE_SHA: "site222", EXPECTED_REJECTION: "" };
    const run = (extra = {}) => spawnSync(process.execPath, ["--experimental-strip-types", join(root, "deploy/relay-cli.ts"), "site-success"], { env: { ...env, ...extra }, encoding: "utf8" });
    const read = () => JSON.parse(readFileSync(statePath, "utf8"));
    const writes = (calls: string[][]) => calls.filter((args) => args[1] !== "list");

    reset([issue(7, "site-deploy-failed"), issue(8, "site-deploy-failed"), issue(9, "site-bundle-undeployed"), issue(10, "unlabelled"), issue(11, "site-deploy-failed", false)]);
    const closed = run();
    assert.equal(closed.status, 0, closed.stderr);
    assert.match(closed.stdout, /closed #7/);
    let state = read();
    assert.deepEqual(state.issues.map((item: { open: boolean }) => item.open), [false, false, true, true, false]);
    for (const number of [7, 8]) {
      const comment = state.issues.find((item: { number: number }) => item.number === number).comments.at(-1).body;
      assert.match(comment, /https:\/\/example.test\/runs\/9/);
      assert.match(comment, /core111/);
      assert.match(comment, /site222/);
    }
    assert.equal(state.issues[2].comments.length, 0);
    assert.equal(state.issues[3].comments.length, 0);
    assert.ok(state.calls.every((args: string[]) => args.includes("BenchBox-dev/benchbox-site")));

    reset([issue(9, "site-bundle-undeployed"), issue(10, "unlabelled")]);
    const none = run();
    assert.equal(none.status, 0, none.stderr);
    assert.match(none.stdout, /none_open/);
    assert.deepEqual(writes(read().calls), []);

    reset([issue(7, "site-deploy-failed")]);
    assert.equal(run({ EXPECTED_REJECTION: "true" }).status, 0);
    state = read();
    assert.equal(state.issues[0].open, true);
    assert.deepEqual(state.calls, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the site-local close runs only after a deploy that succeeded and holds issue write on its own job", () => {
  const job = workflow.jobs["close-site-issues"];
  assert.deepEqual(job.permissions, { contents: "read", issues: "write" });
  assert.deepEqual(job.needs, ["build", "deploy"]);
  assert.equal(job.if, "success() && needs.deploy.result == 'success' && inputs.mode != 'rollback'");
  const reporter = job.steps.find((step: { run?: string }) => step.run?.includes("relay-cli.ts site-success"));
  assert.match(reporter.env.EXPECTED_REJECTION, /inputs.expected_rejection.*client_payload.expected_rejection/);
  assert.equal(reporter.env.GH_TOKEN, "${{ github.token }}");
  assert.equal(reporter.env.CORE_SHA, "${{ needs.build.outputs.core_sha }}");
  assert.equal(workflow.jobs.deploy.permissions.issues, undefined);
  assert.equal(workflow.jobs["report-success"].permissions, undefined);
});

test("failure capture propagates actual failing signatures without passing gate contamination", () => {
  const dir = mkdtempSync(join(tmpdir(), "site-step-"));
  try {
    for (const [text, expected] of [["producing run concluded null", "producer-not-concluded"], ["Explorer read-model version 16 expected, got 17", "contract-version-mismatch"], ["fail snapshot_digest: changed", "snapshot-digest"], ["probe FAILED: mismatch", "probe-mismatch"], ["deploy: candidate core_sha has diverged; refusing a diverged bundle (diverged-bundle)", "diverged-bundle"], ["pass snapshot_digest: matched\nfail privacy: unknown", "infrastructure"]]) {
      const output = join(dir, "output");
      writeFileSync(output, "");
      const result = spawnSync(process.execPath, ["--experimental-strip-types", join(root, "deploy/run-step.ts"), process.execPath, "-e", `console.error(${JSON.stringify(text)}); process.exit(7)`], { env: { ...process.env, GITHUB_OUTPUT: output }, encoding: "utf8" });
      assert.equal(result.status, 7, result.stderr);
      assert.equal(readFileSync(output, "utf8"), `failure_class=${expected}\n`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("workflow keeps bridge permissions and scopes while wiring failure outputs and explicit markers", () => {
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.deepEqual(workflow.jobs["report-failure"].permissions, { issues: "write" });
  assert.equal(workflow.jobs["report-success"].permissions, undefined);
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.expected_rejection, { description: "Expected-failure probe: do not open, comment on or close incidents", type: "boolean", required: false, default: false });
  for (const name of ["report-failure", "report-success"]) {
    const steps = workflow.jobs[name].steps;
    const reporter = steps.findIndex((step: { run?: string }) => step.run?.includes("relay-cli.ts"));
    assert.ok(steps.slice(0, reporter).some((step: { uses?: string }) => step.uses?.startsWith("actions/checkout@")));
    assert.ok(steps.slice(0, reporter).some((step: { uses?: string }) => step.uses?.startsWith("actions/setup-node@")));
    const app = steps.find((step: { id?: string }) => step.id === "app");
    assert.equal(app.with.owner, "BenchBox-dev");
    assert.equal(app.with.repositories, "BenchBox");
    assert.deepEqual(Object.keys(app.with).sort(), ["client-id", "owner", "private-key", "repositories"]);
    assert.match(steps[reporter].env.EXPECTED_REJECTION, /inputs.expected_rejection.*client_payload.expected_rejection/);
  }
  assert.match(workflow.jobs["report-failure"].steps.at(-1).env.ERROR_TEXT, /needs.build.outputs.failure_class.*needs.deploy.outputs.failure_class/);
  assert.match(workflow.jobs.build.outputs.failure_class, /steps.resolve.outputs.failure_class.*steps.build.outputs.failure_class.*steps.gates.outputs.failure_class/);
  assert.match(workflow.jobs.deploy.outputs.failure_class, /steps.probe.outputs.probes_ok == 'false'/);
});

test("a superseded resolve skips the build steps, the artifact uploads, the stop summary and the deploy job", () => {
  const gated = "steps.resolve.outputs.superseded != 'true'";
  assert.equal(workflow.jobs.build.outputs.superseded, "${{ steps.resolve.outputs.superseded }}");
  const steps = workflow.jobs.build.steps;
  const afterResolve = steps.slice(steps.findIndex((step: { id?: string }) => step.id === "resolve") + 1);
  for (const step of afterResolve) {
    if (step.name === "Restore the receipt's artifact") continue;
    assert.ok(String(step.if ?? "").includes(gated), `${step.name ?? step.uses} runs when the bundle is superseded`);
  }
  assert.equal(afterResolve.filter((step: { uses?: string }) => step.uses?.startsWith("actions/upload-artifact@")).length, 2);
  assert.match(workflow.jobs.deploy.if, /needs.build.outputs.superseded != 'true'/);
  assert.match(workflow.jobs.deploy.if, /^\(vars.SITE_DEPLOY_TARGET == 'rehearsal' \|\| vars.SITE_DEPLOY_TARGET == 'production'\) &&/);
});

test("a superseded run neither reports a failure nor closes a core relay issue", () => {
  assert.equal(workflow.jobs["report-failure"].if, "failure()");
  assert.match(workflow.jobs["report-success"].if, /needs.deploy.result == 'success'/);
});

test("a transient gh failure is retried by the relay client and the site-deploy-failed report, a permanent one is not", async () => {
  const dir = mkdtempSync(join(tmpdir(), "site-retry-"));
  const saved = { PATH: process.env.PATH, GH_STATE: process.env.GH_STATE, GH_FLAKY: process.env.GH_FLAKY, FAIL_LABEL: process.env.FAIL_LABEL };
  try {
    writeFileSync(join(dir, "gh"), stub);
    chmodSync(join(dir, "gh"), 0o755);
    writeFileSync(join(dir, "sleep"), "#!/bin/sh\nexit 0\n");
    chmodSync(join(dir, "sleep"), 0o755);
    const statePath = join(dir, "state.json");
    const flaky = join(dir, "flaky");
    const reset = () => writeFileSync(statePath, JSON.stringify({ calls: [], issues: [{ number: 7, label: "site-deploy-failed", body: "x", comments: [], open: true }] }));
    const read = () => JSON.parse(readFileSync(statePath, "utf8"));
    Object.assign(process.env, { PATH: `${dir}:${saved.PATH}`, GH_STATE: statePath, GH_FLAKY: flaky });

    reset();
    writeFileSync(flaky, "");
    const slept: number[] = [];
    const client = execGhClient({ GH_TOKEN: "stub" }, { sleep: (ms) => slept.push(ms), log: () => {} });
    await client.closeIssue("BenchBox-dev/benchbox-site", 7, "closing");
    assert.deepEqual(slept, [5000]);
    assert.equal(read().issues[0].open, false);

    process.env.FAIL_LABEL = "true";
    await assert.rejects(client.createLabelIfMissing("BenchBox-dev/benchbox-site", "site-deploy-failed", "B60205", "HTTP 503"));
    assert.deepEqual(slept, [5000]);
    delete process.env.FAIL_LABEL;

    reset();
    writeFileSync(flaky, "");
    const local = workflow.jobs["report-failure"].steps.find((step: { run?: string }) => step.run?.includes("site-deploy-failed"));
    const env = { ...process.env, REPO: "BenchBox-dev/benchbox-site", RUN_URL: "https://example.test/runs/9", EVENT: "push", CORE_SHA: "core111", EXPECTED_REJECTION: "" };
    const reported = spawnSync("bash", ["-c", local.run], { env, encoding: "utf8" });
    assert.equal(reported.status, 0, reported.stderr);
    assert.match(reported.stderr, /Something went wrong/);
    assert.match(read().issues[0].comments[0].body, /https:\/\/example.test\/runs\/9/);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});
