import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  aggregateDiffPath, computeMunicipalAggregateDiff, getMunicipalCouncilDiff,
  readMunicipalAggregateDiff, writeMunicipalAggregateDiff,
} from "../src/municipal/diff";

test("a cached deletion from the old comparison is recomputed before it reaches the API", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "municipal-cache-"));
  const previousDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDir;
    await fs.rm(dir, { recursive: true, force: true });
  });

  const slug = "burnaby-city-council";
  const file = aggregateDiffPath();
  const fresh = await computeMunicipalAggregateDiff();
  const stale = structuredClone(fresh);
  const council = stale.councils.find((c) => c.slug === slug)!;
  const diff = structuredClone(stale.combined);
  diff.deleted = [{
    id: 96867, name: "Richard T. Lee", first_name: "Richard", last_name: "Lee",
    email: "", district_name: "Burnaby", province: "British Columbia", party_name: "",
  }];
  diff.counts.deleted = 1;
  council.diff = diff;
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(stale));
  assert.equal(await readMunicipalAggregateDiff(), null);
  assert.deepEqual((await getMunicipalCouncilDiff(slug))?.diff.deleted, []);
  assert.ok(await readMunicipalAggregateDiff());

  // A previous deployment can still replace the shared JSON after the first refresh.
  await fs.writeFile(file, JSON.stringify(stale));
  assert.equal(await readMunicipalAggregateDiff(), null);
  await writeMunicipalAggregateDiff(fresh);
  assert.deepEqual(await readMunicipalAggregateDiff(), fresh);
  assert.deepEqual(JSON.parse(await fs.readFile(file, "utf8")), fresh);
});
