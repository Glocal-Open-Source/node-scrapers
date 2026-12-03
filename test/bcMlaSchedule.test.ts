import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { http } from "../src/http";
import type { Rep } from "../src/interfaces";
import { registry } from "../src/registry";
import { refreshBcMla } from "../src/scrapeBcMunicipal";
import { getStoredRun, writeRunSuccess } from "../src/storage/runStore";

test("BC MLA refresh retains the last successful JSON on failure and replaces it after recovery", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-mla-refresh-"));
  const previousDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDir;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const date = new Date("2026-12-02T12:00:00Z");
  const roster: Rep[] = [{ name: "Example MLA", first_name: "Example", last_name: "MLA", elected_office: "MLA", province: "British Columbia", district_name: "Example", email: "", party_name: "" }];
  await writeRunSuccess("provincial", "bc", date, date, roster, {
    currentSource: "https://example.ca", diff: null, diffError: null,
  });
  t.mock.method(registry, "bc", async () => { throw new Error("legislature unavailable"); });
  await assert.rejects(refreshBcMla(), /legislature unavailable/);
  await assert.rejects(refreshBcMla(), /legislature unavailable/);
  const failed = await getStoredRun("provincial", "bc");
  assert.equal(failed?.status, "error");
  assert.deepEqual(failed?.data, roster);
  assert.match(failed?.error ?? "", /Last successful data completed at 2026-12-02T12:00:00.000Z/);
  assert.deepEqual(Object.keys(failed ?? {}).sort(), [
    "count", "currentSource", "data", "diff", "diffError", "durationMs", "error", "finishedAt",
    "gov_level", "id", "slug", "startedAt", "status",
  ]);
  t.mock.method(console, "error", () => {});
  t.mock.method(fs, "rename", async () => { throw new Error("write failure"); });
  await assert.rejects(refreshBcMla(), /write failure/);
  assert.deepEqual((await getStoredRun("provincial", "bc"))?.data, roster);
  t.mock.restoreAll();
  const updated = [{ ...roster[0], email: "new@example.ca" }];
  t.mock.method(registry, "bc", async () => updated);
  t.mock.method(http, "get", async () => { throw new Error("comparison unavailable"); });
  t.mock.method(console, "warn", () => {});
  await refreshBcMla();
  const recovered = await getStoredRun("provincial", "bc");
  assert.equal(recovered?.status, "success");
  assert.deepEqual(recovered?.data, updated);
  assert.match(recovered?.diffError ?? "", /comparison unavailable/);
});
