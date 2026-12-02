import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeBcMunicipalRep } from "../src/municipal/bcRep";

const alRaine = {
  id: 71965,
  politician_id: 40703,
  name: "Al Raine",
  first_name: "Al",
  last_name: "Raine",
  elected_office: "Mayor",
  gov_level: "municipal",
  district_name: "Sun Peaks",
  province: "British Columbia",
  party_name: "",
  email: "",
  organization: "British Columbia Municipalities",
  related: { boundary_url: "/boundaries/census-subdivisions/5933045/" },
  quick_links: [[{ url: "https://www.civicinfo.bc.ca/people?id=7970", title: "Civic Info BC Profile" }]],
  offices: [{ type: "Mountain Resort Municipality", tel: "(250) 578-2020", post: "106-3270 Village Way, Sun Peaks, BC, V0E 5N0" }],
};

test("Al Raine's legacy YouCount record retains its IDs, address and link in the municipal JSON format", () => {
  const result = normalizeBcMunicipalRep(alRaine);
  // Include fields that passed through the old JSON but are not compared, such as politician_id.
  assert.deepEqual(result, {
    ...alRaine, boundary: "census-subdivisions/5933045",
    quick_links: [{ title: "Civic Info BC Profile", url: "https://www.civicinfo.bc.ca/people?id=7970" }],
    offices: [{ type: "Mountain Resort Municipality", tel: "(250) 578-2020", postal: alRaine.offices[0].post }],
  });
  assert.deepEqual(normalizeBcMunicipalRep(result), result);
});

test("Kristine Marshall's singleton profile link uses type as its title", () => {
  const link = { url: "https://marshall4council.ca/", type: "profile website" };
  const result = normalizeBcMunicipalRep({
    id: 91494, name: "Kristine Marshall", first_name: "Kristine", last_name: "Marshall",
    district_name: "North Saanich", province: "British Columbia", email: "", party_name: "",
    quick_links: link,
    offices: [],
  });
  assert.deepEqual(result.quick_links, [{ title: link.type, url: link.url }]);
  assert.equal(result.id, 91494);
});

test("a populated postal already takes precedence over post", () => {
  const result = normalizeBcMunicipalRep({
    ...alRaine,
    offices: [{ type: "municipal", postal: "New mailing address", post: "Old address", tel: "555" }],
  });
  assert.deepEqual(result.offices, [{ type: "municipal", postal: "New mailing address", tel: "555" }]);
});
