import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { parseVanderhoofCouncil, scrapeVanderhoofCouncil, vanderhoofLiveUrl } from "../src/municipal/bcLiveVanderhoof";

const members = [["Kevin Moutray", "Mayor"], ["Cyndi Lauze", "Councillor"], ["David Van Dolah", "Councillor"],
  ["Elaine Penner", "Councillor"], ["Ernest Martens", "Councillor"], ["George Funk", "Councillor"], ["Ken Young", "Councillor"]];
const card = ([name, role]: string[]) => `<div class="staff-header"><div class="staff-pic"></div><h3>${name}<span class="sub-head">${role}</span></h3><p>Biography</p></div><hr>`;
function page(rows = members) {
  return `<div id="main-content"><h2>Mayor &amp; Council</h2><p>One Mayor and six Councillors.</p><h2>Council Contacts</h2><p>Mayor Kevin Moutray<br>Councillor Tom Bulmer<br>Councillor Brian Frenkel</p>${rows.map(card).join("")}<h2>Former Council</h2>${card(["Tom Bulmer", "Councillor"])}</div>`;
}

test("Vanderhoof reads current profiles, excluding the outdated contact list and former council", () => {
  const result = parseVanderhoofCouncil(page());
  assert.deepEqual(result.map(rep => [rep.name, rep.elected_office]), members);
  assert.ok(result.every(rep => rep.email === "" && rep.offices.length === 0));
  assert.deepEqual(result[0].quick_links, [{ title: "Official Website", url: vanderhoofLiveUrl }]);
  assert.ok(parseVanderhoofCouncil(page([...members.slice(0, 6), ["Future Member", "Councillor"]])).some(rep => rep.name === "Future Member"));
});

test("Vanderhoof refuses missing seats, repeated names and invalid roles", () => {
  assert.throws(() => parseVanderhoofCouncil(page(members.slice(0, -1))), /Incomplete/);
  for (const level of [1, 2, 3, 4, 5, 6]) {
    const historical = page(members.slice(0, -1)).replace("<h2>Former Council</h2>", `<h${level}>Former Council</h${level}>`);
    assert.throws(() => parseVanderhoofCouncil(historical), /Incomplete/);
    const nestedHistorical = page(members.slice(0, -1)).replace("<h2>Former Council</h2>", `<div><h${level}>Former Council</h${level}></div>`);
    assert.throws(() => parseVanderhoofCouncil(nestedHistorical), /Incomplete/);
  }
  assert.throws(() => parseVanderhoofCouncil(page([...members.slice(0, -1), members[1]])), /ambiguous/);
  assert.throws(() => parseVanderhoofCouncil(page([...members.slice(0, -1), ["Vacant Seat", "Councillor"]])), /Unverified/);
  assert.throws(() => parseVanderhoofCouncil(page([...members.slice(0, -1), ["Ken Young", "Former Councillor"]])), /Unverified/);
});

test("Vanderhoof fetches the official page", async t => {
  t.mock.method(http, "get", async url => {
    assert.equal(url, vanderhoofLiveUrl);
    return { data: page() };
  });
  assert.equal((await scrapeVanderhoofCouncil()).length, 7);
});
