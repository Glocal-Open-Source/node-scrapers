import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import type { Rep } from "../src/interfaces";
import { http } from "../src/http";
import { matchBcCouncilNames } from "../src/municipal/bcNames";
import { computeMunicipalAggregateDiff } from "../src/municipal/diff";
import { writeRunSuccess } from "../src/storage/runStore";

const cases = [
  { slug: "vanderhoof-district-council", district: "Vanderhoof", old: "David Vandolah", live: "David Van Dolah", id: 71727 },
  { slug: "vanderhoof-district-council", district: "Vanderhoof", old: "Kenneth Young", live: "Ken Young", id: 71728 },
  { slug: "kimberley-city-council", district: "Kimberley", old: "Powder Matt Weldon Mosteller", live: "Matt Mosteller", id: 100014, office: "Mayor" },
  { slug: "port-clements-village-council", district: "Port Clements", old: "Ian Gould", live: "Norman Ian Gould", id: 100015 },
  { slug: "enderby-city-council", district: "Enderby", old: "David Lancaster", live: "Dave Lancaster", id: 100004 },
  { slug: "fernie-city-council", district: "Fernie", old: "Harshan Ramadass", live: "Harsh Ramadass", id: 100006, office: "Mayor" },
  { slug: "gibsons-town-council", district: "Gibsons", old: "Sarah El Rayess", live: "Sara El Rayess", id: 100005 },
  { slug: "kitimat-district-council", district: "Kitimat", old: "Philip Germuth", live: "Phil Germuth", id: 100007, office: "Mayor" },
  { slug: "north-vancouver-district-council", district: "North Vancouver", old: "Daniel Anderson", live: "Dan Anderson", id: 100008 },
  { slug: "pouce-coupe-village-council", district: "Pouce Coupe", old: "Tracey Winland", live: "Tracey Windland", id: 100009 },
  { slug: "silverton-village-council", district: "Silverton", old: "Don Broughton", live: "Donald Broughton", id: 100010 },
  { slug: "sparwood-district-council", district: "Sparwood", old: "Hadden Jay Kelloway", live: "Hadden J. Kelloway", id: 100011, office: "Mayor" },
  { slug: "sparwood-district-council", district: "Sparwood", old: "Joshua Frere", live: "Joshua Frère", id: 100012 },
  { slug: "sparwood-district-council", district: "Sparwood", old: "Steven Kallies", live: "Steve Kallies", id: 100013 },
  { slug: "ucluelet-district-council", district: "Ucluelet", old: "Alishia Elizabeth Nichole Fox", live: "Alisha Fox", id: 100001 },
  { slug: "houston-district-council", district: "Houston", old: "Thomas Edward Stringfellow", live: "Tom Stringfellow", id: 71817 },
  { slug: "stewart-district-council", district: "Stewart", old: "John Keenan Kennedy", live: "Keenan Kennedy", id: 71159 },
  { slug: "montrose-village-council", district: "Montrose", old: "Russ Cooper", live: "Russell Cooper", id: 100002 },
  { slug: "montrose-village-council", district: "Montrose", old: "William Robert Thatcher", live: "Bill Thatcher", id: 100003 },
  { slug: "chilliwack-city-council", district: "Chilliwack", old: "Nicole Huitema-Read", live: "Nicole Read", id: 72012 },
  { slug: "chilliwack-city-council", district: "Chilliwack", old: "Sue Attrill-Knott", live: "Sue Knott", id: 98095 },
];

function person(name: string, district: string, organization: string, id?: number, office = "Councillor"): Rep {
  const parts = name.split(" ");
  return {
    id, name, first_name: parts.slice(0, -1).join(" "), last_name: parts.at(-1)!, organization,
    elected_office: office, district_name: district, province: "British Columbia",
    gov_level: "municipal", email: "", party_name: "", offices: [],
    related: { boundary_url: "/boundaries/census-subdivisions/123/" },
  };
}

test("Vanderhoof short name matches the election spelling with a middle initial", () => {
  const old = person("David L Van Dolah", "Vanderhoof", "vanderhoof-district-council", 71727);
  const live = person("David Van Dolah", "Vanderhoof", "vanderhoof-district-council");
  assert.equal(matchBcCouncilNames([live], [old], undefined, "vanderhoof-district-council").get(live)?.id, 71727);
});

test("verified live name variants preserve IDs without broad matching", async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bc-live-alias-"));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const existing = cases.map(c => person(c.old, c.district, c.slug, c.id, c.office));
  t.mock.method(http, "get", async () => ({ data: {
    objects: existing, meta: { total_count: existing.length, offset: 0, next: null },
  } }));
  for (const slug of new Set(cases.map(c => c.slug))) {
    const reps = cases.filter(c => c.slug === slug).map(c => person(c.live, c.district, c.slug, undefined, c.office));
    await writeRunSuccess("municipal", slug, new Date(), new Date(), reps, {
      currentSource: "", diff: null, diffError: null,
    });
  }
  const aggregate = await computeMunicipalAggregateDiff();
  for (const item of cases) {
    const diff = aggregate.councils.find(c => c.slug === item.slug)!.diff!;

    assert.equal(diff.added.some(r => r.name === item.live), false, item.live);
    assert.equal(diff.deleted.some(r => r.id === item.id), false, item.live);
    assert.ok(diff.changed.some(r => r.id === item.id), item.live);
    const live = person(item.live, item.district, item.slug, undefined, item.office);
    const old = person(item.old, item.district, item.slug, item.id, item.office);
    assert.equal(matchBcCouncilNames([live], [old], undefined, "unrelated-council").size, 0);
    assert.equal(matchBcCouncilNames([live], [old, { ...old, id: 999999 }], undefined, item.slug).size, 0);
  }
});
