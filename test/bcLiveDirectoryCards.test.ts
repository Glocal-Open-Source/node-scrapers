import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { parseBcLiveCardDirectory, scrapeBcLiveCardDirectory } from "../src/municipal/bcLiveDirectoryCards";

const card = (name: string, role: string) => `<div class="post__inner"><h2 class="post__title">${name}</h2><p class="post__subtitle">${role}</p></div>`;
const montrose = [card("Current Mayor", "Mayor"), card("One Person", "Councillor"), card("Two Person", "Councillor"), card("Three Person", "Councillor"), card("New Person", "Councillor"), card("Staff Person", "Chief Administrative Officer")].join("");

test("Montrose parses changing names and excludes staff", () => {
  const reps = parseBcLiveCardDirectory("montrose-village-council", montrose);
  assert.deepEqual(reps.map(rep => rep.name), ["Current Mayor", "One Person", "Two Person", "Three Person", "New Person"]);
  assert.equal(reps[0].elected_office, "Mayor");
  assert.equal(reps[4].elected_office, "Councillor");
});

test("Zeballos reads only role on the first line, not staff or historical text", () => {
  const row = (name: string, role: string) => `<div class="feature-inner"><h3 class="feature-title">${name}</h3><div class="feature-content"><p>${role}<br>Email<br>Phone</p></div></div>`;
  const html = row("Bob Berthelotte", "Mayor") + ["Kirsten Aubrey", "Michael Fry", "Justin Janisse", "Barb Lewis"].map(name => row(name, "Councillor")).join("") + row("Staff Person", "Administrator") + '<h3>Former Mayor Former Person</h3>';
  const reps = parseBcLiveCardDirectory("zeballos-village-council", html);
  assert.equal(reps.length, 5);
  assert.equal(reps[0].name, "Bob Berthelotte");
});

test("missing or duplicate members fail closed", () => {
  assert.throws(() => parseBcLiveCardDirectory("montrose-village-council", montrose.replace(card("New Person", "Councillor"), "")), /Incomplete or ambiguous/);
  assert.throws(() => parseBcLiveCardDirectory("montrose-village-council", montrose.replace("New Person", "One Person")), /Incomplete or ambiguous/);
  assert.throws(() => parseBcLiveCardDirectory("montrose-village-council", montrose.replace("New Person", "Vacant")), /Incomplete or ambiguous/);
});

test("fetches the current official page", async t => {
  const request = t.mock.method(http, "get", async () => ({ data: montrose }));
  assert.equal((await scrapeBcLiveCardDirectory("montrose-village-council")).length, 5);
  assert.equal(request.mock.calls[0].arguments[0], "https://www.montrose.ca/people/");
});

test("Armstrong selects the desktop roster once even when a mobile copy exists", () => {
  const cards = [["CHRIS PIEPER", "MAYOR"], ...["KRISTY MCLENNAN", "JESSIE VALSTAR", "BRADLY BOURGEOIS", "PAUL BRITTON", "SHIRLEY FOWLER", "RAY BAYLIS"].map(name => [name, "COUNCILLOR"])].map(([name, role]) => `<div class="elementor-flip-box__front"><div class="elementor-flip-box__layer__inner"><h3 class="elementor-flip-box__layer__title">${name}</h3><div class="elementor-flip-box__layer__description">${role}</div></div></div>`).join("");
  assert.equal(parseBcLiveCardDirectory("armstrong-city-council", `<div class="elementor-hidden-mobile">${cards}</div><div class="elementor-hidden-desktop">${cards}</div>`).length, 7);
});

test("New Hazelton uses the current directory cards and ignores old photo caption", () => {
  const members = [["Gail Lowry", "Mayor"], ...["Mike Weeber", "Jutta Hobenshield", "George Burns", "Allan Berg", "Ray Sturney", "Brenda Barritt"].map(name => [name, "Councillor"])];
  const cards = members.map(([name, role]) => `<div class="ct-div-block"><span data-id="span-27-143">${name}</span><span data-id="span-34-143">${role}</span></div>`).join("");
  const reps = parseBcLiveCardDirectory("new-hazelton-district-council", `<p>Photo: Braunwyn Henwood</p><div id="_dynamic_list-16-143">${cards}</div>`);
  assert.equal(reps.length, 7);
  assert.equal(reps[6].name, "Brenda Barritt");
});
