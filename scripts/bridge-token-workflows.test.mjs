import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { parse } from "yaml";

const directory = new URL("../.github/workflows/", import.meta.url);
const jobs = readdirSync(directory)
  .filter((file) => /\.ya?ml$/.test(file))
  .flatMap((file) => Object.entries(parse(readFileSync(new URL(file, directory), "utf8")).jobs)
    .map(([name, job]) => ({ label: `${file} ${name}`, job })));
const isMint = (step) => (step.uses ?? "").startsWith("actions/create-github-app-token@");
const minting = jobs.filter(({ job }) => (job.steps ?? []).some(isMint));
const guarded = minting.filter(({ job }) => job.env?.HAS_BRIDGE_APP);

const bridgeConfigured = (job, clientId, privateKey) => {
  const expression = job.env.HAS_BRIDGE_APP.replace(/^\$\{\{|\}\}$/g, "");
  return new Function("secrets", `return ${expression};`)({
    SITE_BRIDGE_CLIENT_ID: clientId,
    SITE_BRIDGE_PRIVATE_KEY: privateKey,
  });
};

test("every token step identifies the App by client ID", () => {
  assert.ok(minting.length > 0);
  for (const { label, job } of minting) {
    for (const step of job.steps.filter(isMint)) {
      assert.equal(step.with["client-id"], "${{ secrets.SITE_BRIDGE_CLIENT_ID }}", label);
      assert.equal(step.with["app-id"], undefined, label);
    }
  }
});

test("a half-configured App reaches the token step and fails there, and a fork without secrets skips it", () => {
  assert.ok(guarded.length > 0);
  for (const { label, job } of guarded) {
    assert.equal(bridgeConfigured(job, "", "key"), true, label);
    assert.equal(bridgeConfigured(job, "id", ""), true, label);
    assert.equal(bridgeConfigured(job, "id", "key"), true, label);
    assert.equal(bridgeConfigured(job, "", ""), false, label);
  }
});
