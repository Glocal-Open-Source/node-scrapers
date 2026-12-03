import assert from "node:assert/strict";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { spawnSync } from "node:child_process";
import { startYtPartyScheduler } from "../src/ytPartyScheduler";

test("Yukon party scheduler runs immediately, waits for completion, and stops", async () => {
  let calls = 0;
  let releaseFirst!: () => void;
  let resolveSecond!: () => void;
  const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
  const second = new Promise<void>((resolve) => { resolveSecond = resolve; });
  const stop = startYtPartyScheduler(15, async () => {
    calls++;
    if (calls === 1) await first;
    if (calls === 2) resolveSecond();
  });
  try {
    assert.equal(calls, 1);
    await delay(40);
    assert.equal(calls, 1, "a pending poll must not overlap another poll");
    releaseFirst();
    await Promise.race([second, delay(500).then(() => { throw new Error("scheduler did not retry"); })]);
    assert.equal(calls, 2);
  } finally {
    stop();
  }
  await delay(30);
  assert.equal(calls, 2, "stopping prevents later polls");
});

test("a failed Yukon party poll is retried; zero interval disables polling", async () => {
  let calls = 0;
  let resolveRetry!: () => void;
  const retry = new Promise<void>((resolve) => { resolveRetry = resolve; });
  const stopDisabled = startYtPartyScheduler(0, async () => { calls++; });
  stopDisabled();
  assert.equal(calls, 0);

  const stop = startYtPartyScheduler(10, async () => {
    calls++;
    if (calls === 1) throw new Error("temporary network failure");
    resolveRetry();
  });
  try {
    await Promise.race([retry, delay(500).then(() => { throw new Error("failed poll was not retried"); })]);
    assert.equal(calls, 2);
  } finally {
    stop();
  }
});

test("Yukon party monitoring interval defaults to six hours and rejects invalid values", () => {
  const runEnv = (value: string) => spawnSync(process.execPath, [
    "--import", "tsx", "-e", 'console.log(require("./src/env.ts").env.YT_PARTY_MONITOR_MS)',
  ], { encoding: "utf8", env: { ...process.env, YT_PARTY_MONITOR_MS: value } });
  const defaultInterval = runEnv("");
  assert.equal(defaultInterval.status, 0);
  assert.equal(defaultInterval.stdout.trim(), "21600000");
  const disabled = runEnv("0");
  assert.equal(disabled.status, 0);
  assert.equal(disabled.stdout.trim(), "0");
  const invalid = runEnv("-1");
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /YT_PARTY_MONITOR_MS must be an integer/);
});
