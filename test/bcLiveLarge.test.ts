import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseBurnabyCouncil, parseChilliwackProfileLinks, parseChilliwackProfiles,
  parseRichmondCouncil, parseSurreyCouncil,
} from "../src/municipal/bcLiveLarge";

const burnabyNames = [
  "Mayor Mike Hurley", "Councillor Ryan Erwin", "Councillor Joe Keithley", "Councillor Cindy Lee",
  "Councillor Richard T. Lee", "Councillor Maita Santiago", "Councillor Kiran Singh",
  "Councillor Daniel Tetrault", "Councillor James Wang",
];
const burnabyCard = (name: string, index: number) => `<li class="biography__item">
  <h3 class="biography__title">${name}</h3><a class="biography__link" href="/person/${index}">Profile</a></li>`;
const burnabyHtml = (names = burnabyNames) => `<main><ul>${names.map(burnabyCard).join("")}</ul></main>`;

test("Burnaby current cards provide names and reject partial or duplicate rosters", () => {
  const roster = parseBurnabyCouncil(burnabyHtml());
  assert.equal(roster.length, 9);
  assert.equal(roster.find(row => row.name === "Richard T. Lee")?.elected_office, "Councillor");
  assert.equal(roster.find(row => row.name === "Mike Hurley")?.elected_office, "Mayor");
  assert.throws(() => parseBurnabyCouncil(burnabyHtml(burnabyNames.slice(0, 8))), /Incomplete/);
  assert.throws(() => parseBurnabyCouncil(burnabyHtml([...burnabyNames.slice(0, 8), burnabyNames[1]])), /ambiguous/);
  const changed = [...burnabyNames];
  changed[1] = "Councillor Newly Elected";
  assert.ok(parseBurnabyCouncil(burnabyHtml(changed)).some(row => row.name === "Newly Elected"));
});

const surreyMayor = "Mayor Doug McCallum";
const surreyNames = [
  "Deputy Mayor and Councillor Mandeep Nagra", "Councillor Harry Bains", "Councillor Cheney Cloke",
  "Councillor Doug Elford", "Councillor Suhana Gill", "Councillor Meera Gill",
  "Councillor Laurie Guerra", "Councillor Allison Patton",
];
function surreyHtml(names = surreyNames, navigation = names) {
  const link = (name: string) => `<a href="/profile">${name}</a>`;
  return `<main><aside class="l-upper-nav">${[surreyMayor, ...navigation].map(link).join("")}</aside>
  <div class="l-content"><div class="wysiwyg"><h3>${surreyMayor}</h3>${link(surreyMayor)}</div>
  <div class="wysiwyg"><h3>City Councillors</h3><p>On November 2, 2026, these eight council members were sworn into office:</p><ul>${names.map(name => `<li>${link(name)}</li>`).join("")}</ul></div></div></main>`;
}

test("Surrey uses the current council list and checks its navigation", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  const roster = parseSurreyCouncil(surreyHtml());
  assert.equal(roster.length, 9);
  assert.equal(roster.find(row => row.name === "Mandeep Nagra")?.elected_office, "Councillor");
  assert.throws(() => parseSurreyCouncil(surreyHtml(surreyNames.slice(0, 7))), /Incomplete/);
  assert.throws(() => parseSurreyCouncil(surreyHtml(surreyNames, surreyNames.slice(0, 7))), /disagree/);
  assert.throws(() => parseSurreyCouncil(surreyHtml().replace("November 2, 2026", "November 2, 2022")), /expired/);
});

const richmondNames = [
  "Mayor Rob Howard", "Councillor Kenny Chiu", "Councillor Carol Day", "Councillor Laura Gillanders",
  "Councillor Andy Hobbs", "Councillor Kevin Lai", "Councillor Gary Law",
  "Councillor Sheldon Starrett", "Councillor Michael Wolfe",
];
function richmondHtml(names = richmondNames, navigation = names) {
  const link = (name: string, index: number) => `<a href="/city-hall/city-council/members/${index}.htm">${name}</a>`;
  return `<main><nav><li id="pageid92"><ul>${navigation.map((name, i) => `<li>${link(name, i)}</li>`).join("")}</ul></li></nav>
  <div class="content"><h2>Mayor and Councillors for the 2026-2030 term:</h2><table><tr><td>
  ${names.map(link).join("")}</td></tr></table></div></main>`;
}

test("Richmond checks the current term and both published lists", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-02T20:00:00Z") });
  const roster = parseRichmondCouncil(richmondHtml());
  assert.equal(roster.length, 9);
  assert.equal(roster.find(row => row.name === "Rob Howard")?.elected_office, "Mayor");
  assert.throws(() => parseRichmondCouncil(richmondHtml(richmondNames.slice(0, 8))), /Incomplete/);
  assert.throws(() => parseRichmondCouncil(richmondHtml(richmondNames, richmondNames.slice(0, 8))), /disagree/);
  assert.throws(() => parseRichmondCouncil(richmondHtml().replace("Mayor and Councillors for the 2026-2030 term:", "2010 Council")), /term heading/);
  assert.throws(() => parseRichmondCouncil(richmondHtml().replace("2026-2030", "2022-2026")), /expired/);
  assert.throws(() => parseRichmondCouncil(richmondHtml().replace("2026-2030", "2030-2034")), /future/);
});

const chilliNames = ["Jason Lum", "Chris Kloot", "Kevin Baarda", "Nicole Read", "Steve Czeck", "Sue Knott", "Trevor McDonald"];
function chilliwackIndex(names = chilliNames) {
  return `<div class="pageChildren"><h2><a href="/bios">Mayor &amp; Council Bios</a></h2><p>${names.map((name, i) =>
    `<a href="/main/page.cfm?id=${i + 1}">${name}</a>`).join(" | ")}</p></div>`;
}
function chilliwackProfiles(names = chilliNames) {
  return names.map((name, i) => ({
    name, url: `https://www.chilliwack.com/main/page.cfm?id=${i + 1}`,
    html: `<div id="moreInfo"><ul><li>${name}</li><li>${i ? "City Councillor" : "Mayor"}</li><li>Phone: 604-793-2900</li></ul></div>`,
  }));
}

test("Chilliwack checks each official profile's name and office", () => {
  assert.equal(parseChilliwackProfileLinks(chilliwackIndex()).length, 7);
  const roster = parseChilliwackProfiles(chilliwackProfiles());
  assert.equal(roster.length, 7);
  assert.equal(roster.find(row => row.name === "Jason Lum")?.elected_office, "Mayor");
  assert.equal(roster.find(row => row.name === "Sue Knott")?.elected_office, "Councillor");
  assert.throws(() => parseChilliwackProfileLinks(chilliwackIndex(chilliNames.slice(0, 6))), /Incomplete/);
  const wrong = chilliwackProfiles();
  wrong[0].html = wrong[0].html.replace("Jason Lum", "Sue Knott");
  assert.throws(() => parseChilliwackProfiles(wrong), /identity differs/);
  const partial = chilliwackProfiles();
  partial[1].html = partial[1].html.replace("City Councillor", "Vacant");
  assert.throws(() => parseChilliwackProfiles(partial), /office is missing/);
});
