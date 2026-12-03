import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import { DEFAULTS } from "../src/constants";
import { http } from "../src/http";
import { loadYtStaticRoster, YT_STATIC_SOURCE } from "../src/provincial/ytStatic";
import { registry } from "../src/registry";
import { runOne } from "../src/runner";
import { getStoredRun } from "../src/storage/runStore";

test("static Yukon list contains complete distinct seats and source-backed fields", async () => {
  const reps = await loadYtStaticRoster();
  assert.equal(reps.length, 21);
  assert.equal(new Set(reps.map(r => r.name.toLocaleLowerCase("en-CA"))).size, 21);
  assert.equal(new Set(reps.map(r => r.district_name.toLocaleLowerCase("en-CA"))).size, 21);
  const counts = reps.reduce<Record<string, number>>((acc, r) => {
    acc[r.party_name] = (acc[r.party_name] ?? 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(counts, { "Yukon Party": 14, "New Democratic Party": 6, "Yukon Liberal Party": 1 });
  for (const rep of reps) {
    assert.ok(rep.name && rep.first_name && rep.last_name && rep.district_name);
    assert.equal(rep.province, "Yukon");
    assert.equal(rep.gov_level, "provincial");
    assert.equal(rep.elected_office, "MLA");
    assert.equal(rep.email, "", "unverified emails must remain empty");
    assert.equal(rep.boundary, undefined, "old Yukon geometries must not be attached");
    assert.equal(rep.related?.boundary_url, undefined);
    assert.equal(rep.offices?.length, 1);
    assert.equal(rep.offices?.[0].type, "legislature");
    assert.match(rep.offices?.[0].tel ?? "", /^867-\d{3}-\d{4}$/);
    assert.equal(rep.quick_links?.length, 1);
    const url = new URL(rep.quick_links![0].url);
    assert.equal(url.origin, "https://yukonassembly.ca");
    assert.match(url.pathname, /^\/member\/[^/]+$/);
  }
});

test("Yukon registry uses independent copies of the static list", async () => {
  const first = await registry.yt();
  const original = first[0].name;
  first[0].name = "Changed Name";
  if (first[0].offices?.[0]) first[0].offices[0].tel = "changed";
  const second = await registry.yt();
  assert.equal(second[0].name, original);
  assert.notEqual(second[0].offices?.[0].tel, "changed");
  assert.deepEqual(second, await loadYtStaticRoster());
});

test("Yukon run records static provenance and compares without fetching the Assembly", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yt-static-run-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const roster = await loadYtStaticRoster();
  const old = { ...roster[0], id: 123, district_name: "Previous District", email: "known@example.com" };
  const requested: string[] = [];
  t.mock.method(http, "get", async (url: string) => {
    requested.push(url);
    return { data: { objects: [old], meta: { total_count: 1, offset: 0, next: null } } };
  });
  await runOne(DEFAULTS.yt);
  const run = await getStoredRun("provincial", "yt");
  assert.equal(run?.status, "success");
  assert.equal(run?.count, 21);
  assert.deepEqual(run?.dataSource, YT_STATIC_SOURCE);
  assert.equal(run?.dataSource?.reviewedAt, "2026-12-03");
  assert.match(run?.diffError ?? "", /static snapshot/i);
  assert.match(run?.diffError ?? "", /2026-12-03/);
  assert.match(run?.diffError ?? "", /verify.*before applying/i);
  assert.equal(run?.diff?.changed[0].id, old.id);
  assert.deepEqual(run?.diff?.changed[0].updated, [{ field: "district_name", old: "Previous District", new: roster[0].district_name }]);
  assert.deepEqual(requested, [DEFAULTS.yt.currentUrl]);
});
