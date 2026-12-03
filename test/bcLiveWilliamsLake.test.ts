import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { parseWilliamsLakeCouncil, scrapeWilliamsLakeCouncil, williamsLakeLiveUrl } from "../src/municipal/bcLiveWilliamsLake";

const members = [["Surinderpal Rathor", "Mayor"], ["Paul French", "Councillor"], ["Ruth Lloyd", "Councillor"],
  ["Michael Moses", "Councillor"], ["Scott Nelson", "Councillor"], ["Jason Ryll", "Councillor"], ["Nathan Wiebe", "Councillor"]];
const card = ([name, role]: string[]) => `<li class="list-group-item"><div><a href="/m/directory/employee?eid=12">${name}</a><div class="d-sm-block d-none">${role}</div></div><div class="d-sm-none d-block">${role}</div><a href="mailto:${role === "Mayor" ? "mayor" : (name[0] + name.split(" ").at(-1)!).toLowerCase()}@williamslake.ca">Email ${role} ${name.split(" ").at(-1)}</a><div class="d-sm-block d-none"></div></li>`;
const page = (rows = members) => `<h2>2022 Council</h2>${card(["Old Member", "Councillor"])}<div class="directory-category-container"><h2 class="directory-page-title">Mayor &amp; Council</h2><ul class="category-staff">${rows.map(card).join("")}</ul></div>`;

test("Williams Lake reads the current council contact category", () => {
  const result = parseWilliamsLakeCouncil(page());
  assert.deepEqual(result.map(rep => [rep.name, rep.elected_office]), members);
  assert.equal(result[0].email, "mayor@williamslake.ca");
  assert.equal(result.find(rep => rep.name === "Paul French")?.email, "pfrench@williamslake.ca");
  assert.deepEqual(result[0].quick_links, [{ title: "Official Website", url: williamsLakeLiveUrl }]);
  assert.ok(parseWilliamsLakeCouncil(page([...members.slice(0, 6), ["Future Member", "Councillor"]])).some(rep => rep.name === "Future Member"));
});

test("Williams Lake leaves a mismatched contact blank without dropping the councillor", () => {
  const oldLink = page().replace('mailto:pfrench@williamslake.ca', 'mailto:oldmember@williamslake.ca');
  const misleadingLink = page().replace('mailto:pfrench@williamslake.ca', 'mailto:formerfrench@williamslake.ca');
  const oldLabel = page().replace('Email Councillor French', 'Email Councillor Oldmember');
  for (const fixture of [oldLink, oldLabel, misleadingLink]) {
    const result = parseWilliamsLakeCouncil(fixture);
    assert.equal(result.length, 7);
    assert.equal(result.find(rep => rep.name === "Paul French")?.email, "");
  }
});

test("Williams Lake rejects missing seats, duplicates and conflicting office labels", () => {
  assert.throws(() => parseWilliamsLakeCouncil(page(members.slice(0, -1))), /Incomplete/);
  assert.throws(() => parseWilliamsLakeCouncil(page([...members.slice(0, -1), members[1]])), /ambiguous/);
  assert.throws(() => parseWilliamsLakeCouncil(page().replace('d-sm-none d-block">Mayor', 'd-sm-none d-block">Councillor')), /Unverified/);
  assert.throws(() => parseWilliamsLakeCouncil(page([...members.slice(0, -1), ["Vacant Seat", "Councillor"]])), /Unverified/);
});

test("Williams Lake fetches its official contact directory", async t => {
  t.mock.method(http, "get", async url => { assert.equal(url, williamsLakeLiveUrl); return { data: page() }; });
  assert.equal((await scrapeWilliamsLakeCouncil()).length, 7);
});
