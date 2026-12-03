import assert from "node:assert/strict";
import { test } from "node:test";
import { bcLiveDirectories, parseBcLiveDirectory, scrapeBcLiveDirectory } from "../src/municipal/bcLiveDirectory";
import { http } from "../src/http";

test("current council cards are parsed from the configured section and use the existing JSON fields", () => {
  const page = `
    <div class="field field--name-body">
      <h2>Mayor Charlie Rensby</h2>
      <h2>Councillor Darrell Hill</h2>
      <h2>Councillor Kristy Bjarnason</h2>
      <h2>Councillor Dolores Funk</h2>
      <h2>Councillor Tony Strimbold</h2>
    </div>
    <h2>Mayor Former Official</h2>
  `;
  const reps = parseBcLiveDirectory("burns-lake-village-council", page);
  assert.deepEqual(reps.map(rep => rep.name), [
    "Charlie Rensby", "Darrell Hill", "Kristy Bjarnason", "Dolores Funk", "Tony Strimbold",
  ]);
  assert.equal(reps[0].elected_office, "Mayor");
  assert.equal(reps[0].first_name, "Charlie");
  assert.equal(reps[0].last_name, "Rensby");
  assert.deepEqual(reps[0].quick_links, [{
    title: "Official Website", url: bcLiveDirectories["burns-lake-village-council"].url,
  }]);
  assert.deepEqual(reps[0].offices, []);
  assert.equal(reps[4].elected_office, "Councillor");
});

test("a new official is read from the current page instead of the previous election roster", () => {
  const page = `<div class="field field--name-body">
    <h2>Mayor New Person</h2><h2>Councillor One Person</h2><h2>Councillor Two Person</h2>
    <h2>Councillor Three Person</h2><h2>Councillor Four Person</h2>
  </div>`;
  assert.equal(parseBcLiveDirectory("burns-lake-village-council", page)[0].name, "New Person");
});

test("role labels after names and names across line breaks are supported", () => {
  const names = ["Craig Hodge", "Matt Djonlic", "Steve Kim", "Robert Mazzarolo",
    "Benjamin Perry", "Matthew Sebastiani", "Harvey Su", "Rosalinda Thorleifson", "Teri Towner"];
  const page = names.map((name, index) =>
    `<div class="fr-view"><h2>${name}<br>${index === 0 ? "Mayor" : "Councillor"}</h2></div>`).join("");
  const reps = parseBcLiveDirectory("coquitlam-city-council", page);
  assert.deepEqual(reps.map(rep => rep.name), names);
});

test("incomplete, duplicated or ambiguous directories cannot produce a successful roster", () => {
  const headings = ["Mayor Charlie Rensby", "Councillor Darrell Hill", "Councillor Kristy Bjarnason",
    "Councillor Dolores Funk", "Councillor Tony Strimbold"];
  const page = (items: string[]) => `<div class="field--name-body">${items.map(h => `<h2>${h}</h2>`).join("")}</div>`;
  for (const items of [
    headings.slice(0, 4),
    [headings[0], headings[1], headings[1], headings[3], headings[4]],
    ["Mayor Vacant", ...headings.slice(1)],
    [headings[0], ...headings.slice(1), "Mayor Former Official"],
  ]) {
    assert.throws(() => parseBcLiveDirectory("burns-lake-village-council", page(items)), /Incomplete or ambiguous/);
  }
});

test("normal scraper entry fetches the current municipal page", async t => {
  const page = `<div class="field--name-body">
    <h2>Mayor Charlie Rensby</h2><h2>Councillor Darrell Hill</h2>
    <h2>Councillor Kristy Bjarnason</h2><h2>Councillor Dolores Funk</h2><h2>Councillor Tony Strimbold</h2>
  </div>`;
  const request = t.mock.method(http, "get", async () => ({ data: page }));
  assert.equal((await scrapeBcLiveDirectory("burns-lake-village-council")).length, 5);
  assert.equal(request.mock.calls[0].arguments[0], "https://www.burnslake.ca/local-government/mayor-council");
});
