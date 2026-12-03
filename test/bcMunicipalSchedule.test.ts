import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setImmediate as nextTurn } from "node:timers/promises";
import { test } from "node:test";
import { runBcRefreshQueue } from "../src/scrapeBcMunicipal";

test("a failed worker waits for the other refreshes before the batch finishes", async () => {
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  const visited: number[] = [];
  let finished = false;
  const batch = runBcRefreshQueue([0, 1, 2, 3], async item => {
    visited.push(item);
    if (item === 0) throw new Error("storage failed");
    if (item === 1) await delayed;
  }).then(result => { finished = true; return result; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false);
  assert.ok(visited.includes(3));
  release();
  const failures = await batch;
  assert.equal(failures.size, 1);
  assert.match(String(failures.get(0)), /storage failed/);
});
import { startBcMunicipalScheduler } from "../src/bcMunicipalScheduler";
import { DEFAULTS } from "../src/constants";
import type { Rep } from "../src/interfaces";
import { registry } from "../src/registry";
import { runOne } from "../src/runner";
import { getScrapeJobStatus, triggerScrapeAll, triggerScrapeBcMunicipal, triggerScrapeOne } from "../src/scrapeJobs";
import { getStoredRun, writeRunSuccess } from "../src/storage/runStore";

test("scheduler runs immediately, retries a busy job, and stops its timer", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const calls: number[] = [];
  let busy = true;
  const stop = startBcMunicipalScheduler(120_000, () => {
    calls.push(calls.length + 1);
    return busy
      ? { accepted: false, message: "busy" }
      : { accepted: true, message: "started" };
  });
  assert.equal(calls.length, 1);
  t.mock.timers.tick(59_999);
  assert.equal(calls.length, 1);
  busy = false;
  t.mock.timers.tick(1);
  assert.equal(calls.length, 2);
  t.mock.timers.tick(119_999);
  assert.equal(calls.length, 2);
  t.mock.timers.tick(1);
  assert.equal(calls.length, 3);
  stop();
  t.mock.timers.tick(120_000);
  assert.equal(calls.length, 3);
});

test("disabled scheduler does not start a job", () => {
  let called = false;
  startBcMunicipalScheduler(0, () => {
    called = true;
    return { accepted: true, message: "started" };
  });
  assert.equal(called, false);
});

test("scheduler retries after a trigger error", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(console, "error", () => {});
  let calls = 0;
  const stop = startBcMunicipalScheduler(120_000, () => {
    calls++;
    if (calls === 1) throw new Error("temporary failure");
    return { accepted: true, message: "started" };
  });
  assert.equal(calls, 1);
  t.mock.timers.tick(60_000);
  assert.equal(calls, 2);
  stop();
});

test("a scheduled batch excludes manual jobs and a later batch can run after failure", async (t) => {
  let rejectBatch!: (error: Error) => void;
  const pending = new Promise<void>((_, reject) => { rejectBatch = reject; });
  t.mock.method(console, "error", () => {});
  assert.equal(triggerScrapeBcMunicipal(() => pending).accepted, true);
  assert.equal(getScrapeJobStatus().kind, "bc-municipal");
  assert.equal(triggerScrapeAll().accepted, false);
  const single = triggerScrapeOne("bc");
  assert.equal("accepted" in single && single.accepted, false);
  rejectBatch(new Error("directory unavailable"));
  await nextTurn();
  assert.equal(getScrapeJobStatus().running, false);
  assert.match(getScrapeJobStatus().error ?? "", /directory unavailable/);
  assert.equal(triggerScrapeBcMunicipal(async () => {}).accepted, true);
  await nextTurn();
  assert.equal(getScrapeJobStatus().running, false);
  assert.equal(getScrapeJobStatus().error, null);
});

test("failed BC refreshes retain the last successful roster and its original timestamp", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-municipal-refresh-"));
  const previousDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDir;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const slug = "sun-peaks-mountain-resort-municipality-council";
  const target = DEFAULTS[slug];
  const date = new Date("2026-12-02T12:00:00Z");
  const roster: Rep[] = [{
    name: "Jason White", first_name: "Jason", last_name: "White", elected_office: "Mayor",
    province: "British Columbia", district_name: "Sun Peaks", email: "", party_name: "",
  }];
  await writeRunSuccess("municipal", slug, date, date, roster, {
    currentSource: target.opennorthUrl, diff: null, diffError: null,
  });
  t.mock.method(registry, slug, async () => { throw new Error("directory unavailable"); });
  await runOne(target);
  const first = await getStoredRun("municipal", slug);
  assert.equal(first?.status, "error");
  assert.deepEqual(first?.data, roster);
  assert.equal(first?.diff, null);
  assert.equal(first?.currentSource, target.opennorthUrl);
  assert.deepEqual(Object.keys(first ?? {}).sort(), [
    "count", "currentSource", "data", "diff", "diffError", "durationMs", "error", "finishedAt",
    "gov_level", "id", "slug", "startedAt", "status",
  ]);
  assert.match(first?.error ?? "", /Last successful data completed at 2026-12-02T12:00:00.000Z/);
  await runOne(target);
  const second = await getStoredRun("municipal", slug);
  assert.equal(second?.status, "error");
  assert.deepEqual(second?.data, roster);
  assert.match(second?.error ?? "", /Last successful data completed at 2026-12-02T12:00:00.000Z/);
});

test("a failed atomic replacement leaves the previous run readable", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-municipal-write-"));
  const previousDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDir;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const slug = "sun-peaks-mountain-resort-municipality-council";
  const date = new Date("2026-12-02T12:00:00Z");
  const roster: Rep[] = [{
    name: "Jason White", first_name: "Jason", last_name: "White", elected_office: "Mayor",
    province: "British Columbia", district_name: "Sun Peaks", email: "", party_name: "",
  }];
  const meta = { currentSource: "https://example.ca", diff: null, diffError: null };
  await writeRunSuccess("municipal", slug, date, date, roster, meta);
  t.mock.method(fs, "rename", async () => { throw new Error("write failure"); });
  await assert.rejects(writeRunSuccess("municipal", slug, date, date, [], meta), /write failure/);
  const previous = await getStoredRun("municipal", slug);
  assert.equal(previous?.status, "success");
  assert.deepEqual(previous?.data, roster);
  assert.deepEqual((await fs.readdir(path.join(dir, "municipal"))).sort(), [slug + ".json"]);
});
