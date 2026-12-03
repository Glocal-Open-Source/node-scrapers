import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSpallumcheenCouncil } from "../src/municipal/bcLiveSpallumcheen";

function card(name: string, office: string, repeated = name): string {
  return `<div class="item-template"><h2 class="member-name">${name}</h2><span id="x_UserName">${repeated}</span><span id="x_Title">${office}</span></div>`;
}
const members = [
  ["Christine Fraser", "Mayor"], ["John Bakker", "Councillor"], ["Andrew Casson", "Councillor"],
  ["Christine LeMaire", "Councillor"], ["Gerry Popoff", "Councillor"], ["Joe Van Tienhoven", "Councillor"],
  ["Todd York", "Councillor"], ["Doug Allin", "Chief Administrative Officer"],
];
const page = (entries: string[][]) => `<h1>Committee of the Whole</h1><div class="list-content">${entries.map(([name, role]) => card(name, role)).join("")}</div>`;

test("Spallumcheen reads the municipal committee member directory and excludes staff", () => {
  const reps = parseSpallumcheenCouncil(page(members));
  assert.equal(reps.length, 7);
  assert.equal(reps.find(rep => rep.name === "Christine Fraser")?.elected_office, "Mayor");
  assert.ok(reps.some(rep => rep.name === "Todd York"));
  assert.ok(!reps.some(rep => rep.name === "Doug Allin"));
  assert.ok(parseSpallumcheenCouncil(page(members.map(([name, role]) => [name === "Todd York" ? "New Member" : name, role])))
    .some(rep => rep.name === "New Member"));
});

test("Spallumcheen rejects missing, duplicated or conflicting member cards", () => {
  assert.throws(() => parseSpallumcheenCouncil(page(members.filter(([name]) => name !== "Todd York"))), /Incomplete/);
  assert.throws(() => parseSpallumcheenCouncil(page(members.map(([name, role]) => [name === "Todd York" ? "John Bakker" : name, role]))), /ambiguous/);
  assert.throws(() => parseSpallumcheenCouncil(page(members).replace("<h1>Committee of the Whole</h1>", "<h1>Regular Council</h1>")), /heading/);
  assert.throws(() => parseSpallumcheenCouncil(page(members).replace(card("Todd York", "Councillor"), card("Todd York", "Councillor", "Someone Else"))), /Unverified/);
});
