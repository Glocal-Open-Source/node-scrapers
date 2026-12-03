import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBcLiveTableDirectory } from "../src/municipal/bcLiveDirectoryTables";

const roles = ["Mayor", "Councillor", "Councillor", "Councillor", "Councillor"];
const names = ["Ron McLaughlin", "Neville Abbott", "Ehsan Monfared", "Leslie Nolin", "Adam Solheim"];
const page = (people: string[]) => `<div class="field--name-body"><table><caption>Village of Lions Bay 2026–2030 Council</caption><thead><tr>${roles.map(role => `<th>${role}</th>`).join("")}</tr></thead><tbody><tr><td>Photos</td></tr><tr>${people.map(name => `<td><a href="mailto:test@example.org">${name}</a></td>`).join("")}</tr></tbody></table></div><p>Former Mayor Someone</p>`;

test("Lions Bay reads names under their corresponding roles", () => {
  const reps = parseBcLiveTableDirectory("lions-bay-village-council", page(names));
  assert.deepEqual(reps.map(rep => rep.name), names);
  assert.equal(reps[0].elected_office, "Mayor");
  assert.equal(reps[4].elected_office, "Councillor");
});

test("a missing, vacant or duplicated person fails closed", () => {
  assert.throws(() => parseBcLiveTableDirectory("lions-bay-village-council", page(names.slice(0,4))), /Incomplete or ambiguous/);
  assert.throws(() => parseBcLiveTableDirectory("lions-bay-village-council", page([...names.slice(0,4), "Vacant"])), /Incomplete or ambiguous/);
  assert.throws(() => parseBcLiveTableDirectory("lions-bay-village-council", page([...names.slice(0,4), names[1]])), /Incomplete or ambiguous/);
});
