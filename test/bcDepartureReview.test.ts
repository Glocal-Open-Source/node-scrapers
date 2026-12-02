import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test, type TestContext } from "node:test";
import { http } from "../src/http";
import type { Rep } from "../src/interfaces";
import { municipalTargets } from "../src/municipal";
import { compatibleBcCouncilNames, needsBcNameReview } from "../src/municipal/bcNames";
import { computeMunicipalAggregateDiff } from "../src/municipal/diff";
import { writeRunSuccess } from "../src/storage/runStore";

function member(town: string, csd: string, name: string, office = "Councillor", id?: number): Rep {
  const parts = name.split(" "), boundary = `census-subdivisions/${csd}`;
  return {
    id, name, first_name: parts.slice(0, -1).join(" "), last_name: parts.at(-1)!,
    elected_office: office, district_name: town, boundary, related: { boundary_url: `/boundaries/${boundary}/` },
    province: "British Columbia", gov_level: "municipal", email: "", party_name: "",
    organization: "British Columbia Municipalities",
  };
}

test("verified BC name variants are scoped to their council", () => {
  const pat = member("Port Hardy", "5943023", "Pat Corbett-Labatt", "Mayor");
  const patricia = { ...pat, name: "Patricia Corbett-Labatt", first_name: "Patricia" };
  assert.ok(compatibleBcCouncilNames(pat, patricia, "port-hardy-district-council"));
  assert.equal(compatibleBcCouncilNames(pat, patricia, "burnaby-city-council"), false);
  const carmen = member("Abbotsford", "5909052", "Carmen Hollett");
  const ballot = { ...carmen, name: "Carmen Fast Hollett", last_name: "Fast Hollett" };
  assert.ok(compatibleBcCouncilNames(carmen, ballot, "abbotsford-city-council"));
  assert.equal(compatibleBcCouncilNames(carmen, ballot, "burnaby-city-council"), false);
  for (const [first, second] of [
    ["Michael Goetz", "Mike Goetz"], ["Doug McMynn", "Douglas McMynn"],
    ["Tom Zeleznik", "Thomas Zeleznik"], ["Maya Provencal", "Maya Provençal"],
    ["KROG Neil", "Neil Krog"],
  ]) {
    assert.ok(needsBcNameReview(member("", "", first), member("", "", second)));
  }
});

async function mockSnapshot(t: TestContext, current: Rep[]) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "bc-departures-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = directory;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await fs.rm(directory, { recursive: true, force: true });
  });
  t.mock.method(http, "get", async () => ({ data: {
    objects: current, meta: { total_count: current.length, offset: 0, next: null },
  } }));
}

function save(slug: string, winners: Rep[], source = municipalTargets[slug].opennorthUrl) {
  return writeRunSuccess("municipal", slug, new Date(), new Date(), winners, { currentSource: source, diff: null, diffError: null });
}

test("the Port Hardy and Burnaby IDs survive while uncertain names and partial stored rosters stay pending", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T12:00:00-08:00") });
  const sun = "sun-peaks-mountain-resort-municipality-council", port = "port-hardy-district-council";
  const burnaby = "burnaby-city-council", cacheCreek = "cache-creek-village-council";
  const sp = (name: string, office = "Councillor", id?: number) => member("Sun Peaks", "5933045", name, office, id);
  const former = sp("Al Raine", "Mayor", 71965);
  const pat = member("Port Hardy", "5943023", "Patricia Corbett-Labatt", "Mayor", 70863);
  const richard = member("Burnaby", "5915025", "Richard T. Lee", "Councillor", 96867);
  const ranta = member("Cache Creek", "5933024", "P.A. John Ranta", "Mayor", 71781);
  const current = [former, sp("Kelly Dye", "Councillor", 71966), pat, richard, ranta];
  await mockSnapshot(t, current);
  const winners = [sp("Jason White", "Mayor"), sp("Rob O'Toole"), sp("Brian Gillespie"), sp("Dave Burnham"), sp("Liz Wilkinson")];
  await save(port, [member("Port Hardy", "5943023", "Pat Corbett-Labatt", "Mayor")]);
  await save(burnaby, [member("Burnaby", "5915025", "Richard T Lee"), member("Burnaby", "5915025", "Cindy Lee")]);
  await save(cacheCreek, [member("Cache Creek", "5933024", "Carmen Ranta")]);
  for (const [rows, source] of [[winners.slice(0, 1), municipalTargets[sun].opennorthUrl], [winners, municipalTargets[burnaby].opennorthUrl]] as const) {
    await save(sun, rows, source);
    const result = await computeMunicipalAggregateDiff();
    assert.deepEqual(result.combined.deleted, []);
    assert.match(result.councils.find((c) => c.slug === sun)!.diffError!, /71965/);
  }
  await save(sun, winners);
  const result = await computeMunicipalAggregateDiff();
  const sorted = (ids: (number | undefined)[]) => ids.sort((a, b) => a! - b!);
  assert.deepEqual(sorted(result.combined.changed.map((r) => r.id)), [70863, 96867]);
  assert.deepEqual(result.mayors.diff.changed.map((r) => r.id), [70863]);
  assert.deepEqual(result.councillors.diff.changed.map((r) => r.id), [96867]);
  assert.deepEqual(sorted(result.combined.deleted.map((r) => r.id)), [71965, 71966]);
  assert.deepEqual(result.mayors.diff.deleted.map((r) => r.id), [71965]);
  assert.deepEqual(result.councillors.diff.deleted.map((r) => r.id), [71966]);
  assert.deepEqual(result.councils.find((c) => c.slug === burnaby)!.diff!.added.map((r) => r.name), ["Cindy Lee"]);
  assert.deepEqual(result.councils.find((c) => c.slug === port)!.diff!.added, []);
  const pending = result.councils.find((c) => c.slug === cacheCreek)!;
  assert.deepEqual(pending.diff!.counts, { added: 0, changed: 0, deleted: 0 });
  assert.match(pending.diffError!, /"retainedIds":\[71781\],"withheldAdditions":\["Carmen Ranta"\]/);
});

test("a stored Lumby success with Lori alone cannot remove Sherry or Randal from any diff", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T12:00:00-08:00") });
  const slug = "lumby-village-council";
  const seat = (name: string, id?: number, office = "Councillor") => member("Lumby", "5937005", name, office, id);
  const remaining = [seat("Sherry Kineshanko", 71141), seat("Lori Mindnich", 71142), seat("Randal Ostafichuk", 71143)];
  await mockSnapshot(t, [...remaining, seat("Kevin Acton", 71139, "Mayor"), seat("Geoff Bevan", 71140)]);
  await save(slug, [seat("Lori Mindnich")]);
  const partial = await computeMunicipalAggregateDiff();
  const council = partial.councils.find(c => c.slug === slug)!;
  assert.equal(council.status, "success");
  assert.match(council.diffError!, /"retainedIds":\[71139,71140,71141,71143\]/);
  for (const diff of [council.diff!, partial.mayors.diff, partial.councillors.diff, partial.combined]) {
    assert.deepEqual(diff.deleted, []);
  }
  await save(slug, remaining.map(rep => seat(rep.name)));
  const full = await computeMunicipalAggregateDiff();
  const local = full.councils.find(c => c.slug === slug)!;
  assert.equal(local.diffError, null);
  for (const diff of [local.diff!, full.combined]) {
    assert.deepEqual(diff.deleted.map(r => r.id), [71139, 71140]);
    assert.deepEqual(diff.changed.map(r => r.id), [71141, 71142, 71143]);
  }
});
