import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { fetchYtPartyRosters, parseYtPartyMembers, parseYtPartyRoster } from "../src/provincial/ytPartyMonitor";

const yukon = `<table><tr>
  <td><p><a href="/old-wrong-member">First Member<br>MLA for District One</a></p><a href="/old-email">Contact</a></td>
  <td><p><a href="/second">Second Member</a><br><a href="/second">MLA for District Two</a></p></td>
</tr></table>`;
const ndp = `<div class="people"><a class="person"><h2 class="card-title">Third Member</h2><div class="where">MLA, District Three</div></a></div>`;
const liberal = `<div><h3>Fourth Member</h3><h4>Yukon Liberal Party MLA<br>for District Four</h4></div>`;

test("extracts only labelled names, including separately linked name and title", () => {
  assert.deepEqual(parseYtPartyRoster("Yukon Party", yukon), ["First Member", "Second Member"]);
  assert.deepEqual(parseYtPartyRoster("New Democratic Party", ndp), ["Third Member"]);
  assert.deepEqual(parseYtPartyRoster("Yukon Liberal Party", liberal), ["Fourth Member"]);
  assert.deepEqual(parseYtPartyMembers("Yukon Party", yukon), [
    { name: "First Member", district: "District One" },
    { name: "Second Member", district: "District Two" },
  ]);
  assert.deepEqual(parseYtPartyMembers("New Democratic Party", ndp), [{ name: "Third Member", district: "District Three" }]);
  assert.deepEqual(parseYtPartyMembers("Yukon Liberal Party", liberal), [{ name: "Fourth Member", district: "District Four" }]);
});

test("changing caucus size is observable without a hard-coded roster", () => {
  const changed = yukon.replace('<td><p><a href="/second">Second Member</a><br><a href="/second">MLA for District Two</a></p></td>', '');
  assert.deepEqual(parseYtPartyRoster("Yukon Party", changed), ["First Member"]);
});

test("challenge, changed markup, and duplicate names do not become a valid roster", () => {
  assert.throws(() => parseYtPartyRoster("Yukon Party", '<html><title>Just a moment</title></html>'), /No valid/);
  assert.throws(() => parseYtPartyRoster("New Democratic Party", ndp.replace("MLA,", "Staff,")), /Unrecognized/);
  assert.throws(() => parseYtPartyRoster("Yukon Liberal Party", liberal.replace('<h3>Fourth Member</h3>', '')), /Unrecognized/);
  assert.throws(() => parseYtPartyRoster("Yukon Party", yukon.replace('Second Member', 'First Member')), /Duplicate/);
  assert.throws(() => parseYtPartyMembers("New Democratic Party", ndp.replace('District Three', '')), /Unrecognized|No valid/);
  assert.throws(() => parseYtPartyMembers("Yukon Liberal Party", liberal.replace('District Four', '')), /Unrecognized|No valid/);
});

test("an inaccessible party remains an error while other parties succeed", async () => {
  const original = http.get;
  try {
    http.get = (async (url: string) => {
      if (url.includes("yukonndp.ca")) throw new Error("HTTP 403");
      return { data: url.includes("yukonpartycaucus") ? yukon : liberal };
    }) as typeof http.get;
    const results = await fetchYtPartyRosters();
    assert.deepEqual(results.map(r => r.status), ["success", "error", "success"]);
    const failed = results[1];
    assert.equal(failed.status === "error" && failed.error, "HTTP 403");
    assert.equal("names" in failed, false);
  } finally {
    http.get = original;
  }
});
