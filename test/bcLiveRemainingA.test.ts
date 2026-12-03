import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { parseBcLiveRemainingADirectory, scrapeBcLiveRemainingADirectory } from "../src/municipal/bcLiveRemainingA";

const slug = "gold-river-village-council";
const roster = ["Mayor Peter Wehmeier", "Councillor Brenda Patrick", "Councillor Jarrod Simpson", "Councillor Roger Steele", "Councillor Chris White"];
function page(entries = roster): string {
  return `<p>2026 inaugural council: Mayor Old Mayor</p><div class="items"><div class="accordions-head" main-text="Council Contact Information">Council Contact Information</div><div class="accordion-content">${entries.map(label => `<p>${label} - <a href="javascript:;">*protected email*</a></p>`).join("")}<p><strong>Please Note</strong></p></div></div>`;
}

test("Gold River reads the maintained contacts, not the old inaugural photo", () => {
  const result = parseBcLiveRemainingADirectory(slug, page());
  assert.equal(result.length, 5);
  assert.equal(result.find(rep => rep.elected_office === "Mayor")?.name, "Peter Wehmeier");
  assert.ok(result.every(rep => rep.email === ""));
  assert.ok(parseBcLiveRemainingADirectory(slug, page(roster.map(label => label.replace("Chris White", "New Member")))).some(rep => rep.name === "New Member"));
  assert.throws(() => parseBcLiveRemainingADirectory(slug, page(roster.slice(0, -1))), /Incomplete/);
  assert.throws(() => parseBcLiveRemainingADirectory(slug, page([...roster.slice(0, -1), roster[1]])), /ambiguous/);
});

test("Gold River fetches the live official page", async t => {
  t.mock.method(http, "get", async url => {
    assert.equal(url, "https://goldriver.ca/village-hall/council/");
    return { data: page() };
  });
  assert.equal((await scrapeBcLiveRemainingADirectory(slug)).length, 5);
});

test("Keremeos's regular council directory excludes staff and refuses missing or mismatched seats", () => {
  const card = (name: string, role: string, repeated = name) => `<div class="item-template"><h2 class="member-name">${name}</h2><span id="member_UserName">${repeated}</span><span id="member_Title">${role}</span></div>`;
  const members = [card("Garry Elliott", "Mayor"), card("Jeremy Evans", "Councillor"), card("Brent Corba", "Councillor"), card("David Lubbers", "Councillor"), card("Hayley Bennett", "Councillor")];
  const wrap = (rows: string[]) => `<h1>Regular Meeting</h1><div class="list-content">${rows.join("")}${card("Sylvia Krueger", "Coordinator of Community & Corporate Services")}</div>`;
  const result = parseBcLiveRemainingADirectory("keremeos-village-council", wrap(members));
  assert.equal(result.length, 5);
  assert.ok(!result.some(rep => rep.name === "Sylvia Krueger"));
  assert.throws(() => parseBcLiveRemainingADirectory("keremeos-village-council", wrap(members.slice(0, -1))), /Incomplete/);
  assert.throws(() => parseBcLiveRemainingADirectory("keremeos-village-council", wrap([...members.slice(0, -1), card("Hayley Bennett", "Councillor", "Wrong Member")])), /Unverified/);
  assert.throws(() => parseBcLiveRemainingADirectory("keremeos-village-council", wrap([...members.slice(0, -1), members[1]])), /ambiguous/);
});
