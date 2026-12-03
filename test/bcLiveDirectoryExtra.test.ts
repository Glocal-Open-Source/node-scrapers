import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { parseBcLiveExtraDirectory, scrapeBcLiveExtraDirectory } from "../src/municipal/bcLiveDirectoryExtra";

test("McBride card names and role labels form a complete current council", () => {
  const page = `<div class="cards">
    <h5 class="card-title">Cody Yetter<br><small>Mayor</small></h5>
    <h5 class="card-title">Glen Frear<br><small>Councillor</small></h5>
    <h5 class="card-title">Sharon Glover<br><small>Councillor</small></h5>
    <h5 class="card-title">Meagan Ryan<br><small>Councillor</small></h5>
    <h5 class="card-title">Cassandra Johnson<br><small>Councillor</small></h5>
  </div><h2>Mayor Former Person</h2>`;
  const council = parseBcLiveExtraDirectory("mcbride-village-council", page);
  assert.deepEqual(council.map(rep => rep.name), ["Cody Yetter", "Glen Frear", "Sharon Glover", "Meagan Ryan", "Cassandra Johnson"]);
  assert.equal(council[0].elected_office, "Mayor");
  assert.equal(council[1].elected_office, "Councillor");
});

test("Port Moody ignores the collective council email and reads each named member", () => {
  const page = `<strong>Mayor and Council (email all)</strong>
    <strong>Mayor Haven Lurbiecki</strong><strong>Councillor Alexandra Chan</strong>
    <strong>Councillor Kyla Knowles</strong><strong>Councillor Paul Lambert</strong>
    <strong>Councillor Amy Lubik</strong><strong>Councillor Callan Morrison</strong>
    <strong>Councillor Peter Thomasen</strong>`;
  const council = parseBcLiveExtraDirectory("port-moody-city-council", page);
  assert.equal(council.length, 7);
  assert.equal(council[0].name, "Haven Lurbiecki");
});

test("a partial or duplicate council page fails instead of emitting a partial roster", () => {
  const page = `<div>
    <h5 class="card-title">Cody Yetter<br><small>Mayor</small></h5>
    <h5 class="card-title">Glen Frear<br><small>Councillor</small></h5>
    <h5 class="card-title">Glen Frear<br><small>Councillor</small></h5>
    <h5 class="card-title">Meagan Ryan<br><small>Councillor</small></h5>
    <h5 class="card-title">Cassandra Johnson<br><small>Councillor</small></h5>
  </div>`;
  assert.throws(() => parseBcLiveExtraDirectory("mcbride-village-council", page), /Incomplete or ambiguous/);
});

test("the extra directory entry fetches the municipality's current page", async t => {
  const page = `<div>
    <h5 class="card-title">Cody Yetter<br><small>Mayor</small></h5>
    <h5 class="card-title">Glen Frear<br><small>Councillor</small></h5>
    <h5 class="card-title">Sharon Glover<br><small>Councillor</small></h5>
    <h5 class="card-title">Meagan Ryan<br><small>Councillor</small></h5>
    <h5 class="card-title">Cassandra Johnson<br><small>Councillor</small></h5>
  </div>`;
  const request = t.mock.method(http, "get", async () => ({ data: page }));
  assert.equal((await scrapeBcLiveExtraDirectory("mcbride-village-council")).length, 5);
  assert.equal(request.mock.calls[0].arguments[0], "https://www.mcbride.ca/government-bylaws/council");
});
