import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { DEFAULTS } from "../src/constants";
import { http } from "../src/http";
import type { Rep } from "../src/interfaces";
import { getBcMlaDiff, readBcMlaSnapshot } from "../src/provincial/bcDiff";
import { registry } from "../src/registry";
import { runOne } from "../src/runner";
import { getStoredRun } from "../src/storage/runStore";

const original: Rep = {
  id: 98232, name: "Tamara Davidson", first_name: "Tamara", last_name: "Davidson",
  district_name: "North Coast-Haida Gwaii", elected_office: "MLA", province: "British Columbia",
  gov_level: "provincial", email: "Tamara.Davidson.MLA@leg.bc.ca", party_name: "BC NDP",
  boundary: "bc-2023-districts/north-coast-haida-gwaii",
  related: { boundary_url: "/boundaries/bc-2023-districts/north-coast-haida-gwaii/" },
};
const assembly: Rep = {
  ...original, id: undefined, name: "Laanas - Tamara Davidson", first_name: "Laanas - Tamara",
};

test("a BC run preserves Davidson's historical YouCount ID in a name update", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-mla-diff-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  });
  t.mock.method(registry, "bc", async () => [assembly]);
  const get = t.mock.method(http, "get", async () => ({ data: {
    objects: [original], meta: { total_count: 1, offset: 0, next: null },
  } }));
  await runOne(DEFAULTS.bc);
  const run = await getStoredRun("provincial", "bc");
  assert.equal(run?.status, "success");
  assert.equal(run.diffError, null);
  assert.equal(run.data?.[0].name, "Laanas - Tamara Davidson");
  assert.deepEqual(run.diff?.counts, { added: 0, deleted: 0, changed: 1 });
  assert.deepEqual(run.diff?.changed, [{
    id: 98232, name: "Tamara Davidson", first_name: "Tamara", last_name: "Davidson",
    district_name: "North Coast-Haida Gwaii",
    updated: [
      { field: "name", old: "Tamara Davidson", new: "Laanas - Tamara Davidson" },
      { field: "first_name", old: "Tamara", new: "Laanas - Tamara" },
    ],
  }]);
  get.mock.mockImplementation(async () => ({ data: {
    objects: [original], meta: { total_count: 93, offset: 0, next: null },
  } }));
  await runOne(DEFAULTS.bc);
  const partial = await getStoredRun("provincial", "bc");
  assert.equal(partial?.diff, null);
  assert.match(partial.diffError!, /Incomplete BC MLA YouCount snapshot/);
});

test("a YouCount snapshot already using Davidson's Assembly name keeps its current ID", () => {
  const live = { ...assembly, id: 98245 };
  assert.deepEqual(getBcMlaDiff([live], [assembly]).counts, { added: 0, deleted: 0, changed: 0 });
  const diff = getBcMlaDiff([live], [{ ...assembly, party_name: "Independent" }]);
  assert.deepEqual(diff.changed.map(r => r.id), [98245]);
  assert.deepEqual(diff.counts, { added: 0, deleted: 0, changed: 1 });
});

test("a new officeholder with an independently named email does not inherit the former member's ID", () => {
  const successor = {
    ...assembly, first_name: "Robin", name: "Robin Davidson", email: "Robin.Davidson.MLA@leg.bc.ca",
  };
  const diff = getBcMlaDiff([original], [successor]);
  assert.deepEqual(diff.counts, { added: 1, deleted: 1, changed: 0 });
  assert.equal(diff.deleted[0].id, original.id);
});

test("a shared constituency address and a name change without email require review", () => {
  const shared = "north.coast.MLA@leg.bc.ca";
  for (const [old, fresh] of [
    [{ ...original, email: shared }, { ...assembly, email: shared }],
    [original, { ...assembly, email: "" }],
    [{ ...original, email: "" }, assembly],
  ]) {
    assert.throws(() => getBcMlaDiff([old], [fresh]), /review required/);
  }
});

test("a missing district requires review rather than reporting a departure", () => {
  assert.throws(
    () => getBcMlaDiff([original], [{ ...assembly, district_name: "Another riding" }]),
    /no current member was returned/,
  );
});

test("a BC run keeps available members when another district has no returned member", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-mla-vacancy-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const serving = { ...assembly, name: "Serving Member", first_name: "Serving", last_name: "Member",
    district_name: "Another riding" };
  t.mock.method(registry, "bc", async () => [serving]);
  t.mock.method(http, "get", async () => ({ data: {
    objects: [original], meta: { total_count: 1, offset: 0, next: null },
  } }));

  await runOne(DEFAULTS.bc);
  const run = await getStoredRun("provincial", "bc");
  assert.equal(run?.status, "success");
  assert.deepEqual(run.data?.map(rep => rep.name), ["Serving Member"]);
  assert.equal(run.diff, null);
  assert.match(run.diffError!, /North Coast-Haida Gwaii/);
});

test("a disputed seat never reuses an arbitrary YouCount ID for a name change", () => {
  assert.throws(() => getBcMlaDiff([original, { ...original, id: 2 }], [assembly]), /Ambiguous MLA name change/);
  assert.throws(() => getBcMlaDiff([original], [assembly, { ...assembly, name: "Tamara Davidson" }]), /Ambiguous MLA name change/);
});

test("an omitted Assembly address preserves an incumbent's published contact in the diff", () => {
  const missing = { ...assembly, email: "" };
  const diff = getBcMlaDiff([{ ...assembly, id: 98245 }], [missing]);
  assert.deepEqual(diff.counts, { added: 0, deleted: 0, changed: 0 });
  assert.equal(missing.email, "");
});

test("a BC MLA snapshot requires every YouCount page and unique seat IDs", () => {
  const complete = { total_count: 1, offset: 0, next: null };
  assert.deepEqual(readBcMlaSnapshot({ objects: [original], meta: complete }), [original]);
  for (const input of [
    { meta: complete }, { objects: [original] },
    { objects: [], meta: { total_count: 0, offset: 0, next: null } },
    { objects: [original], meta: { ...complete, offset: 1 } },
    { objects: [original], meta: { ...complete, next: "/next" } },
    { objects: [original, original], meta: { ...complete, total_count: 2 } },
  ]) assert.throws(() => readBcMlaSnapshot(input), /Incomplete BC MLA YouCount snapshot/);
});
