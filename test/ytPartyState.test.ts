import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { YT_PARTY_SOURCES, type YtParty, type YtPartyResult } from "../src/provincial/ytPartyMonitor";
import { ackYtPartyAlerts, getYtPartyMonitor, refreshYtPartyMonitor } from "../src/provincial/ytPartyState";

const byParty = (party: YtParty) => YT_PARTY_SOURCES.find(s => s.party === party)!;
const success = (party: YtParty, names: string[]): YtPartyResult => ({
  ...byParty(party), status: "success", names,
});
const unavailable = (party: YtParty): YtPartyResult => ({
  ...byParty(party), status: "error", error: "HTTP 403",
});

test("Yukon party alerts survive repeated polls and restarts, retain failed sources, and require acknowledgment", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yt-party-monitor-"));
  const previousDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    await fs.rm(dir, { recursive: true, force: true });
  });

  // The party monitor is separate from the official scrape and its actionable diff.
  const runPath = path.join(dir, "provincial", "yt.json");
  const originalRun = JSON.stringify({ status: "success", data: [{ name: "Test Person" }], diff: { counts: { added: 0, deleted: 0, changed: 0 } } });
  await fs.mkdir(path.dirname(runPath), { recursive: true });
  await fs.writeFile(runPath, originalRun);

  const initial = [
    success("Yukon Party", ["Alice Example", "Bob Example"]),
    success("New Democratic Party", ["Carol Example"]),
    success("Yukon Liberal Party", ["Diane Example"]),
  ];
  await refreshYtPartyMonitor(async () => initial);
  let state = await getYtPartyMonitor();
  assert.ok(state.checkedAt);
  assert.equal(state.alerts.length, 0, "the first complete observations establish baselines");
  assert.equal(state.sources.length, 3);
  for (const source of state.sources) {
    assert.equal(source.status, "success");
    assert.ok(source.lastSuccessAt);
    assert.equal(source.error, null);
  }

  const changed = [
    success("Yukon Party", ["Alice Example", "Evan Example"]),
    initial[1],
    initial[2],
  ];
  await refreshYtPartyMonitor(async () => changed);
  state = await getYtPartyMonitor();
  assert.equal(state.alerts.length, 1);
  const firstAlert = state.alerts[0];
  assert.equal(firstAlert.party, "Yukon Party");
  assert.equal(firstAlert.url, byParty("Yukon Party").url);
  assert.ok(firstAlert.id);
  assert.ok(firstAlert.detectedAt);
  assert.deepEqual(firstAlert.appeared, ["Evan Example"]);
  assert.deepEqual(firstAlert.noLongerListed, ["Bob Example"]);

  await refreshYtPartyMonitor(async () => changed);
  state = await getYtPartyMonitor();
  assert.deepEqual(state.alerts.map(a => a.id), [firstAlert.id], "an unchanged poll must not erase or duplicate a pending alert");

  const changedAgain = [
    success("Yukon Party", ["Alice Example", "Frank Example"]),
    unavailable("New Democratic Party"),
    success("Yukon Liberal Party", ["Diane Example", "Grace Example"]),
  ];
  const previousNdp = state.sources.find(s => s.party === "New Democratic Party")!;
  await refreshYtPartyMonitor(async () => changedAgain);
  state = await getYtPartyMonitor();
  assert.equal(state.alerts.length, 3, "new independent changes append alerts");
  assert.ok(state.alerts.some(a => a.id === firstAlert.id));
  const second = state.alerts.find(a => a.party === "Yukon Party" && a.id !== firstAlert.id)!;
  assert.deepEqual(second.appeared, ["Frank Example"]);
  assert.deepEqual(second.noLongerListed, ["Evan Example"]);
  const liberal = state.alerts.find(a => a.party === "Yukon Liberal Party")!;
  assert.deepEqual(liberal.appeared, ["Grace Example"]);
  const failed = state.sources.find(s => s.party === "New Democratic Party")!;
  assert.equal(failed.status, "error");
  assert.match(failed.error ?? "", /403/);
  assert.deepEqual(failed.names, previousNdp.names);
  assert.equal(failed.lastSuccessAt, previousNdp.lastSuccessAt);
  assert.ok(!state.alerts.some(a => a.party === "New Democratic Party"), "an unavailable page must not imply anyone left");

  // A separate process must see the same pending alerts from persistent storage.
  const js = 'const {getYtPartyMonitor}=require("./src/provincial/ytPartyState.ts"); getYtPartyMonitor().then(s=>console.log(JSON.stringify(s.alerts.map(a=>a.id))))';
  const reloaded = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "-e", js], {
    cwd: process.cwd(), env: { ...process.env, DATA_DIR: dir }, encoding: "utf8",
  }));
  assert.deepEqual(reloaded, state.alerts.map(a => a.id));

  await ackYtPartyAlerts([firstAlert.id]);
  state = await getYtPartyMonitor();
  assert.ok(!state.alerts.some(a => a.id === firstAlert.id));
  assert.ok(state.alerts.some(a => a.id === second.id));
  assert.ok(state.alerts.some(a => a.id === liberal.id));
  await refreshYtPartyMonitor(async () => changedAgain);
  state = await getYtPartyMonitor();
  assert.ok(!state.alerts.some(a => a.id === firstAlert.id), "acknowledged alerts must not reappear without a new change");

  const beforeFailure = state;
  await refreshYtPartyMonitor(async () => { throw new Error("network unavailable"); });
  state = await getYtPartyMonitor();
  assert.deepEqual(state.alerts, beforeFailure.alerts);
  for (const source of state.sources) {
    const prior = beforeFailure.sources.find(s => s.party === source.party)!;
    assert.equal(source.status, "error");
    assert.match(source.error ?? "", /network unavailable/);
    assert.deepEqual(source.names, prior.names);
    assert.equal(source.lastSuccessAt, prior.lastSuccessAt);
  }

  const knownAlerts = new Set(state.alerts.map(a => a.id));
  await refreshYtPartyMonitor(async () => [
    success("Yukon Party", ["Alice Example", "Frank Example", "Carol Example"]),
    success("New Democratic Party", ["Iris Example"]),
    changedAgain[2],
  ]);
  state = await getYtPartyMonitor();
  const newAlerts = state.alerts.filter(a => !knownAlerts.has(a.id));
  assert.equal(newAlerts.length, 2);
  assert.deepEqual(newAlerts.find(a => a.party === "Yukon Party")?.appeared, ["Carol Example"]);
  assert.deepEqual(newAlerts.find(a => a.party === "New Democratic Party")?.noLongerListed, ["Carol Example"]);
  assert.equal(await fs.readFile(runPath, "utf8"), originalRun, "party signals must never change the official scraper result or its diff");
});

test("a changed district on a party page is retained as a review alert", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yt-party-district-"));
  const previousDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDataDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDataDir;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const results = (district: string): YtPartyResult[] => YT_PARTY_SOURCES.map(({ party, url }, i) => ({
    party, url, status: "success", names: [`Member ${i}`],
    members: [{ name: `Member ${i}`, district: i === 0 ? district : `District ${i}` }],
  }));
  await refreshYtPartyMonitor(async () => results("Old District"));
  let state = await refreshYtPartyMonitor(async () => results("New District"));
  assert.equal(state.alerts.length, 1);
  assert.deepEqual(state.alerts[0].districtChanges, [{ name: "Member 0", before: "Old District", after: "New District" }]);
  assert.deepEqual(state.alerts[0].appeared, []);
  assert.deepEqual(state.alerts[0].noLongerListed, []);
  state = await refreshYtPartyMonitor(async () => results("New District"));
  assert.equal(state.alerts.length, 1);
  await refreshYtPartyMonitor(async () => [
    { ...byParty("Yukon Party"), status: "error", error: "HTTP 403" },
    ...results("New District").slice(1),
  ]);
  state = await getYtPartyMonitor();
  assert.deepEqual(state.sources[0].members, [{ name: "Member 0", district: "New District" }]);
  assert.equal(state.alerts.length, 1);
});
