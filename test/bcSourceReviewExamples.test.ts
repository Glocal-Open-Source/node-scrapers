import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { bcSourceReviewExamples, parseLoganLakeReviewPage, parsePortEdwardReviewPage } from "../src/municipal/bcSourceReviewExamples";

// Minimal fixtures follow the two municipalities' current markup. They are
// observations of page contents, not assertions about who holds office.
const port = `<html><body><div class="row">
<div class="mb-auto"><h5 class="card-title">Knut Bjorndal</h5><h6 class="card-text">Mayor</h6></div>
<div class="mb-auto"><h5 class="card-title">James Brown</h5><h6 class="card-text">Councillor</h6></div>
<div class="mb-auto"><h5 class="card-title">Dan Franzen</h5><h6 class="card-text">Councillor</h6></div>
<div class="mb-auto"><h5 class="card-title">Christine MacKenzie</h5><h6 class="card-text">Councillor</h6></div>
<div class="mb-auto"><h5 class="card-title">Colleen McDonald</h5><h6 class="card-text">Councillor</h6></div>
</div></body></html>`;
const logan = `<html><body><div class="sub-page-content-wrapper">
<h3 class="wp-block-heading">Mayor Robin Smith</h3>
<h3 class="wp-block-heading">Councillor Nicole Montgomery</h3>
<h3 class="wp-block-heading">Councillor Amber Chong</h3>
<h3 class="wp-block-heading">Councillor Lawrence Hart</h3>
<h3 class="wp-block-heading">Councillor Peter Martell</h3>
<h3 class="wp-block-heading">Councillor Jim McNeely</h3>
<h3 class="wp-block-heading">Councillor Garry Youd</h3>
</div></body></html>`;

test("the two city-page parsers return observed names and roles", () => {
  const edward = parsePortEdwardReviewPage(port);
  const lake = parseLoganLakeReviewPage(logan);
  assert.equal(edward.length, 5);
  assert.equal(lake.length, 7);
  assert.deepEqual(edward.filter(r => r.elected_office === "Mayor").map(r => r.name), ["Knut Bjorndal"]);
  assert.deepEqual(lake.filter(r => r.elected_office === "Mayor").map(r => r.name), ["Robin Smith"]);
  assert.ok(edward.some(r => r.name === "Dan Franzen" && r.elected_office === "Councillor"));
  assert.ok(lake.some(r => r.name === "Nicole Montgomery" && r.elected_office === "Councillor"));
  assert.ok([...edward, ...lake].every(r => !r.email && !r.offices));
});

test("reject truncated, partial, ambiguous and malformed council pages", () => {
  assert.throws(() => parsePortEdwardReviewPage(port.replace("</html>", "")), /incomplete/i);
  assert.throws(() => parsePortEdwardReviewPage(port.replace("Colleen McDonald", "Dan Franzen")), /ambiguous/i);
  assert.throws(() => parsePortEdwardReviewPage(port.replace("Mayor</h6>", "Councillor</h6>")), /ambiguous/i);
  assert.throws(() => parsePortEdwardReviewPage(port.replace("Councillor</h6>", "Staff</h6>")), /unrecognized/i);
  assert.throws(() => parseLoganLakeReviewPage(logan.replace("Councillor Garry Youd", "Former Councillor Garry Youd")), /incomplete/i);
  assert.throws(() => parseLoganLakeReviewPage("<html><title>Just a moment...</title></html>"), /incomplete/i);
});

test("each source uses the supplied HTTP response and rejects non-success status", async () => {
  const original = http.get;
  try {
    http.get = (async (url: string) => ({ status: 200, data: url.includes("portedward") ? port : logan })) as typeof http.get;
    for (const source of Object.values(bcSourceReviewExamples)) assert.ok((await source.scrape()).length);
    http.get = (async () => ({ status: 403, data: port })) as typeof http.get;
    await assert.rejects(() => bcSourceReviewExamples["port-edward-district-council"].scrape(), /HTTP 403/);
  } finally {
    http.get = original;
  }
});
