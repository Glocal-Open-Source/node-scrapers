import assert from "node:assert/strict";
import test from "node:test";
import type { Rep } from "../src/interfaces";
import { compareBcSourceRosters } from "../src/municipal/bcSourceCompare";

function person(name: string, office = "Councillor"): Rep {
  const parts = name.split(" ");
  return {
    name, first_name: parts[0], last_name: parts.at(-1)!, district_name: "Example",
    province: "British Columbia", gov_level: "municipal", elected_office: office,
    party_name: "", email: "",
  };
}

test("a different roster produces page observations for review, not departures", () => {
  const comparison = compareBcSourceRosters("example-town-council",
    [person("Dana Mayor", "Mayor"), person("New Person")],
    [person("Dana Mayor", "Mayor"), person("Old Person")]);
  // A shared surname is a potential identity ambiguity; avoid treating two
  // people with the same surname as confirmed distinct people.
  assert.equal(comparison.status, "review");
  assert.equal(comparison.matchedCount, 1);
  assert.deepEqual(comparison.ambiguous, [{
    municipal: [{ name: "New Person", office: "Councillor" }],
    election: [{ name: "Old Person", office: "Councillor" }],
  }]);
  assert.deepEqual(comparison.municipalOnly, []);
  assert.deepEqual(comparison.electionOnly, []);
  assert.equal("deleted" in comparison, false);

  const distinct = compareBcSourceRosters("example-town-council",
    [person("Dana Mayor", "Mayor"), person("Alice New")],
    [person("Dana Mayor", "Mayor"), person("Bert Old")]);
  assert.deepEqual(distinct.municipalOnly, [{ name: "Alice New", office: "Councillor" }]);
  assert.deepEqual(distinct.electionOnly, [{ name: "Bert Old", office: "Councillor" }]);
});

test("a uniquely matched person with a different role is a review observation", () => {
  const comparison = compareBcSourceRosters("example-town-council",
    [person("Dana Example", "Mayor"), person("Billy Other")],
    [person("Dana Example"), person("Billy Other")]);
  assert.equal(comparison.status, "review");
  assert.deepEqual(comparison.roleChanges, [{ name: "Dana Example", municipalOffice: "Mayor", electionOffice: "Councillor" }]);
  assert.equal(comparison.matchedCount, 2);
  assert.deepEqual(comparison.municipalOnly, []);
  assert.deepEqual(comparison.electionOnly, []);
});

test("a verified council-specific alias matches, but does not apply globally", () => {
  const live = [person("Ken Young"), person("Alice Mayor", "Mayor")];
  const result = [person("Kenneth David Young"), person("Alice Mayor", "Mayor")];
  assert.equal(compareBcSourceRosters("vanderhoof-district-council", live, result).status, "consistent");
  const other = compareBcSourceRosters("another-city-council", live, result);
  assert.equal(other.status, "review");
  assert.equal(other.ambiguous.length, 1);
});

test("duplicate or similar names are ambiguous rather than matched arbitrarily", () => {
  const comparison = compareBcSourceRosters("example-town-council",
    [person("Alex James"), person("Alex James"), person("Alice Mayor", "Mayor")],
    [person("Alex James"), person("Alice Mayor", "Mayor")]);
  assert.equal(comparison.status, "review");
  assert.equal(comparison.matchedCount, 1);
  assert.equal(comparison.ambiguous[0].municipal.length, 2);
  assert.equal(comparison.ambiguous[0].election.length, 1);
  const oneSided = compareBcSourceRosters("example-town-council",
    [person("Alex James"), person("Alex James"), person("Alice Mayor", "Mayor")],
    [person("Alice Mayor", "Mayor")]);
  assert.equal(oneSided.ambiguous[0].municipal.length, 2);
  assert.deepEqual(oneSided.municipalOnly, []);
});

test("non-council offices are excluded, and absent usable rosters fail closed", () => {
  const mayor = person("Alice Mayor", "Mayor");
  const councillor = person("Bernie Council");
  const comparison = compareBcSourceRosters("vancouver-city-council",
    [mayor, councillor, person("Casey Park", "Commissioner")],
    [mayor, councillor, person("Denise Park", "Commissioner")]);
  assert.equal(comparison.status, "consistent");
  assert.equal(comparison.matchedCount, 2);
  assert.throws(() => compareBcSourceRosters("example", [person("Casey Park", "Commissioner")], [mayor]), /No mayor or councillors/);
  assert.throws(() => compareBcSourceRosters("example", [mayor], []), /No mayor or councillors/);
});
