import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DEFAULTS } from "../src/constants";
import { http } from "../src/http";
import type { Rep } from "../src/interfaces";
import { getYtMlaDiff, readYtMlaSnapshot } from "../src/provincial/ytDiff";
import { registry } from "../src/registry";
import { runOne } from "../src/runner";
import { getStoredRun } from "../src/storage/runStore";

const old: Rep = {
  id: 95557, name: "Hon. Yvonne Clarke", first_name: "Yvonne", last_name: "Clarke",
  district_name: "Porter Creek Centre", province: "Yukon", elected_office: "MLA",
  party_name: "Yukon Party", email: "yvonne@example.org", boundary: "yukon-electoral-districts/porter-creek-centre",
  related: { boundary_url: "/boundaries/yukon-electoral-districts/porter-creek-centre/" },
};
const fresh: Rep = {
  ...old, id: undefined, name: "Yvonne Clarke", district_name: "Whistle Bend North",
  boundary: undefined, related: undefined,
};

test("a Yukon MLA who changes district retains their YouCount ID", () => {
  const diff = getYtMlaDiff([old], [fresh]);
  assert.deepEqual(diff.counts, { added: 0, deleted: 0, changed: 1 });
  assert.equal(diff.changed[0].id, 95557);
  assert.deepEqual(diff.changed[0].updated, [{
    field: "district_name", old: "Porter Creek Centre", new: "Whistle Bend North",
  }]);
});

test("verified boundary and email changes are reported, unknown values do not erase existing data", () => {
  const updated = getYtMlaDiff([old], [{ ...fresh, email: "new@example.org", boundary: "new-district/whistle-bend-north" }]);
  assert.deepEqual(updated.changed[0].updated.map(x => x.field), ["district_name", "email", "boundary"]);
  const unknown = getYtMlaDiff([old], [{ ...fresh, email: "" }]);
  assert.deepEqual(unknown.changed[0].updated.map(x => x.field), ["district_name"]);
});

test("different names are additions and departures, not a reassigned identity", () => {
  const successor = { ...fresh, name: "Doris Anderson", first_name: "Doris", last_name: "Anderson" };
  const diff = getYtMlaDiff([old], [successor]);
  assert.deepEqual(diff.counts, { added: 1, deleted: 1, changed: 0 });
  assert.equal(diff.deleted[0].id, 95557);
});

test("duplicate names require review instead of assigning an arbitrary ID", () => {
  assert.throws(() => getYtMlaDiff([old, { ...old, id: 7, name: "yvonne clarke" }], [fresh]), /Ambiguous/);
  assert.throws(() => getYtMlaDiff([old], [fresh, { ...fresh, name: "Hon. Yvonne Clarke" }]), /Ambiguous/);
  assert.throws(() => getYtMlaDiff([old], []), /Incomplete/);
});

test("YouCount snapshot must be complete and identify unique Yukon MLA rows", () => {
  const meta = { total_count: 1, offset: 0, next: null };
  assert.equal(readYtMlaSnapshot({ objects: [old], meta }).length, 1);
  for (const input of [
    {}, { objects: [old] }, { objects: [], meta: { ...meta, total_count: 0 } },
    { objects: [old], meta: { ...meta, total_count: 2 } },
    { objects: [old], meta: { ...meta, offset: 1 } },
    { objects: [old], meta: { ...meta, next: "/next" } },
    { objects: [old, old], meta: { ...meta, total_count: 2 } },
    { objects: [{ ...old, province: "Alberta" }], meta },
    { objects: [{ ...old, id: undefined }], meta },
  ]) assert.throws(() => readYtMlaSnapshot(input), /Incomplete/);
});

test("Yukon run rejects incomplete API pages and preserves successful data after scrape failure", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yt-mla-diff-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const scrape = t.mock.method(registry, "yt", async () => [fresh]);
  const get = t.mock.method(http, "get", async () => ({ data: {
    objects: [old], meta: { total_count: 1, offset: 0, next: null },
  } }));
  await runOne(DEFAULTS.yt);
  let run = await getStoredRun("provincial", "yt");
  assert.equal(run?.diff?.changed[0].id, old.id);
  assert.match(run?.diffError ?? "", /Yukon review required/);
  get.mock.mockImplementation(async () => ({ data: {
    objects: [old], meta: { total_count: 2, offset: 0, next: null },
  } }));
  await runOne(DEFAULTS.yt);
  run = await getStoredRun("provincial", "yt");
  assert.equal(run?.diff, null);
  assert.match(run?.diffError ?? "", /Incomplete Yukon MLA YouCount snapshot/);
  scrape.mock.mockImplementation(async () => { throw new Error("blocked"); });
  await runOne(DEFAULTS.yt);
  run = await getStoredRun("provincial", "yt");
  assert.equal(run?.status, "error");
  assert.equal(run?.data?.[0].name, fresh.name);
  assert.equal(run?.diff, null);
  assert.match(run?.error ?? "", /Last successful data completed/);
});
