import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { scrapeDirectory, sunPeaks } from "../src/municipal/bcCouncilDirectories";

test("the Sun Peaks scraper reads current council cards, even if a former mayor is named above them", async (t) => {
  const html = `
    <p>Sun Peaks' first council included Mayor Al Raine.</p>
    <div class="view-council-members">
      <div class="views-row"><h4>Mayor Jason White</h4><a href="mailto:jwhite@example.ca">Email</a></div>
      <div class="views-row"><h4>Councillor Rob O'Toole</h4></div>
      <div class="views-row"><h4>Councillor Liz Wilkinson</h4></div>
      <div class="views-row"><h4>Councillor Dave Burnham</h4></div>
      <div class="views-row"><h4>Councillor Brian Gillespie</h4></div>
    </div>`;
  const get = t.mock.method(http, "get", async () => ({ data: html }));
  const reps = await scrapeDirectory(sunPeaks);
  assert.equal(reps.length, 5);
  assert.deepEqual(reps.slice(0, 2).map(r => [r.first_name, r.last_name, r.elected_office, r.email]), [
    ["Jason", "White", "Mayor", "jwhite@example.ca"],
    ["Rob", "O'Toole", "Councillor", ""],
  ]);
  get.mock.mockImplementation(async () => ({ data: "<p>Mayor Al Raine</p>" }));
  await assert.rejects(scrapeDirectory(sunPeaks), /Incomplete/);
});
