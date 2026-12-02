import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Rep } from "../src/interfaces";
import { http } from "../src/http";
import { addCouncilContactDetails } from "../src/municipal/bcRoster";
import { matchBcCouncilNames } from "../src/municipal/bcNames";
import { computeMunicipalAggregateDiff } from "../src/municipal/diff";
import { writeRunSuccess } from "../src/storage/runStore";

const boundary = "census-subdivisions/5933045";
function official(name: string, extra: Partial<Rep> = {}): Rep {
  return {
    name, first_name: name.split(" ")[0], last_name: name.split(" ").at(-1)!,
    province: "British Columbia", district_name: "Sun Peaks", gov_level: "municipal",
    email: "", party_name: "", elected_office: "Councillor",
    boundary, related: { boundary_url: `/boundaries/${boundary}/` }, ...extra,
  };
}

test("match only compatible, unique middle names within a council", async () => {
  const ann = official("Pat Ann Lee");
  const a = official("Pat A. Lee"), conflicting = official("Pat Anne Lee");
  assert.equal(matchBcCouncilNames([ann], [a]).get(ann), a);
  assert.equal(matchBcCouncilNames([ann], [conflicting]).size, 0);
  assert.equal(matchBcCouncilNames([ann, conflicting], [a]).size, 0);
  assert.equal(matchBcCouncilNames([a], [ann, conflicting]).size, 0);
  const other = official("Pat Beth Lee");
  const abbreviated = official("Pat Lee");
  assert.equal(matchBcCouncilNames([ann, other], [abbreviated, other]).get(ann), abbreviated);
  const younger = official("Pat Lee Jr.");
  assert.equal(matchBcCouncilNames([younger], [ann]).size, 0);

  const fromDirectory = { ...a, email: "office@example.ca", party_name: "Group" };
  const [matched] = await addCouncilContactDetails([ann], async () => [fromDirectory]);
  assert.equal(matched.name, ann.name);
  assert.equal(matched.email, fromDirectory.email);
  assert.equal(matched.party_name, ann.party_name); // An older directory can describe a previous affiliation.
  const [newRole] = await addCouncilContactDetails([{ ...ann, elected_office: "Mayor" }], async () => [fromDirectory]);
  assert.equal(newRole.email, "");
});

async function useFixture(t: import("node:test").TestContext, current: Rep[]) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-council-test-"));
  const previousDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previousDir === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previousDir;
    await fs.rm(dir, { recursive: true, force: true });
  });
  t.mock.method(http, "get", async () => ({ data: {
    objects: current, meta: { offset: 0, total_count: current.length, next: null },
  } }));
}

test("Sun Peaks legacy IDs survive name and role changes; unrelated staff stay out of the diff", async (t) => {
  const slug = "sun-peaks-mountain-resort-municipality-council";
  const current = [
    official("Pat Lee", { id: 11, email: "pat@example.ca", party_name: "Independent" }),
    official("Riley Long", { id: 12, elected_office: "Mayor" }),
    official("Other Person", { id: 13, elected_office: "Chief Administrative Officer" }),
    official("Neighbor Person", { id: 14, boundary: "other-csd" }),
  ].map((rep) => ({ ...rep, organization: "British Columbia Municipalities" }));
  await useFixture(t, current);
  await writeRunSuccess("municipal", slug, new Date(), new Date(), [
    official("Pat Ann Lee", { elected_office: "Mayor" }), official("New Councillor"),
  ], { currentSource: "", diff: null, diffError: null });
  const result = await computeMunicipalAggregateDiff();
  const council = result.councils.find((c) => c.slug === slug)!.diff!;
  for (const diff of [council, result.combined]) {
    assert.deepEqual(diff.counts, { added: 1, deleted: 0, changed: 1 });
    assert.equal(diff.added[0].name, "New Councillor");
    assert.equal(diff.changed[0].id, 11);
    assert.deepEqual(diff.changed[0].updated.map((field) => field.field).sort(), ["elected_office", "name", "organization"]);
  }
  assert.deepEqual(result.mayors.diff.changed.map((r) => r.id), [11]);
  assert.deepEqual(result.councillors.diff.deleted, []);
  assert.deepEqual(result.mayors.diff.added, []);
});

test("unconfirmed former seats are retained, and an incumbent keeps the current office ID", async (t) => {
  const tofino = "tofino-district-council", mission = "mission-city-council";
  function seat(town: string, name: string, extra: Partial<Rep> = {}) {
    const boundary = town === "Tofino" ? "census-subdivisions/5923025" : "census-subdivisions/5909056";
    return official(name, { district_name: town, boundary, related: { boundary_url: `/boundaries/${boundary}/` }, ...extra });
  }
  await useFixture(t, [
    seat("Tofino", "Dan Law", { organization: "British Columbia Municipalities", id: 71062 }),
    seat("Tofino", "Dan Law", { organization: tofino, id: 97808, elected_office: "Mayor" }),
    seat("Mission", "Jag Gill", { organization: mission, id: 71221 }),
    seat("Mission", "Jag Gill", { organization: mission, id: 98117, elected_office: "Mayor" }),
  ]);
  for (const [slug, winner] of [
    [tofino, seat("Tofino", "New Mayor", { elected_office: "Mayor" })],
    [mission, seat("Mission", "Jag Gill", { elected_office: "Mayor", email: "mayor@example.ca" })],
  ] as const) {
    await writeRunSuccess("municipal", slug, new Date(), new Date(), [winner], { currentSource: "", diff: null, diffError: null });
  }
  const result = await computeMunicipalAggregateDiff();
  const removed = (reps: Rep[]) => reps.map((r) => r.id).sort();
  const tofinoCouncil = result.councils.find((c) => c.slug === tofino)!;
  assert.deepEqual(removed(tofinoCouncil.diff!.deleted), []);
  assert.match(tofinoCouncil.diffError!, /71062,97808/);
  const local = result.councils.find((c) => c.slug === mission)!.diff!;
  assert.deepEqual(removed(local.deleted), []);
  assert.deepEqual(local.changed.map((r) => r.id), [98117]);
  assert.deepEqual(removed(result.combined.deleted), []);
  assert.deepEqual(result.combined.changed.map((r) => r.id), [98117]);
});

test("indistinguishable seat IDs require review without a destructive diff", async (t) => {
  const slug = "sun-peaks-mountain-resort-municipality-council";
  await useFixture(t, [41, 42].map((id) => official("Alex Lee", { id, organization: slug })));
  await writeRunSuccess("municipal", slug, new Date(), new Date(), [official("Alex Lee")], { currentSource: "", diff: null, diffError: null });
  const result = await computeMunicipalAggregateDiff();
  const council = result.councils.find((c) => c.slug === slug)!;
  assert.equal(council.status, "success");
  assert.match(council.diffError!, /"retainedIds":\[41,42\],"withheldAdditions":\["Alex Lee"\]/);
  assert.deepEqual(council.diff?.counts, { added: 0, deleted: 0, changed: 0 });
  assert.deepEqual(result.combined.counts, { added: 0, deleted: 0, changed: 0 });
});
