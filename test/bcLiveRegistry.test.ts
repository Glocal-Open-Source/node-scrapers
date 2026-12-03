import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { municipalRegistry, municipalTargets } from "../src/municipal";

test("registered live directory reads a replacement member and retains the municipal JSON shape", async (t) => {
  const slug = "burns-lake-village-council";
  const target = municipalTargets[slug];
  assert.equal(target.opennorthUrl, "https://www.burnslake.ca/local-government/mayor-council");
  const names = ["Mayor Example Mayor", "Councillor Replacement Member", "Councillor Two Member", "Councillor Three Member", "Councillor Four Member"];
  t.mock.method(http, "get", async (url: string) => {
    assert.equal(url, target.opennorthUrl);
    return { data: `<div class="field--name-body">${names.map(name => `<h2>${name}</h2>`).join("")}</div>` };
  });
  const reps = await municipalRegistry[slug]();
  assert.equal(reps.length, 5);
  assert.ok(reps.some(rep => rep.name === "Replacement Member"));
  assert.equal(reps[0].province, "British Columbia");
  assert.equal(reps[0].gov_level, "municipal");
  assert.equal(reps[0].elected_office, "Mayor");
  assert.ok(Array.isArray(reps[0].offices));
  assert.ok(Array.isArray(reps[0].quick_links));
  assert.equal(reps[0].related?.boundary_url, "/boundaries/census-subdivisions/5951022/");
});
