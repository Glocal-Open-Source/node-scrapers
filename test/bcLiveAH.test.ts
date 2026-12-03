import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBcLiveAHDirectory, parseCranbrookCouncil, scrapeBcLiveAHDirectory } from "../src/municipal/bcLiveAH";
import { http } from "../src/http";

test("Comox extracts current members without assigning a mismatched mailto", () => {
  const names = ["Mayor Nicole Minions", "Councillor Dr. Jonathan Kerr", "Councillor Dr. Neil Ladell", "Councillor Vivian Chislett", "Councillor Jenn Meilleur", "Councillor Jessica Wegg", "Councillor Lisa Bourgeois"];
  const page = names.map(name => `<div><button class="m-accordion__trigger">${name}</button><a href="mailto:jwegg@comox.ca">vchislett@comox.ca</a></div>`).join("");
  const reps = parseBcLiveAHDirectory("comox-town-council", page);
  assert.equal(reps.find(rep => rep.name === "Jonathan Kerr")?.first_name, "Jonathan");
  assert.equal(reps.find(rep => rep.name === "Vivian Chislett")?.email, "");
  assert.throws(() => parseBcLiveAHDirectory("comox-town-council", page.replace("Councillor Lisa Bourgeois", "Councillor Jenn Meilleur")), /ambiguous/);
});

test("Colwood accepts the real misspelling of councillor without dropping the seat", () => {
  const names = ["Mayor Doug Kobayashi", "Councillor David Grove", "Councillor Deborah Law", "Councillor Eugene Tseng", "Councillor Ian Ward", "Councillor Misty Olsen", "Counillor Harold Bloomenthal"];
  const page = names.map(name => `<div class="views-row"><h2 class="field-content">${name}</h2></div>`).join("");
  const reps = parseBcLiveAHDirectory("colwood-city-council", page);
  assert.equal(reps.find(rep => rep.name === "Harold Bloomenthal")?.elected_office, "Councillor");
  assert.throws(() => parseBcLiveAHDirectory("colwood-city-council", page.replace("Counillor Harold Bloomenthal", "Former Councillor Harold Bloomenthal")), /Incomplete/);
});

test("Chetwynd fetches the current section and accepts a newly elected member", async t => {
  const page = `<div class="fl-rich-text"><ul>${["Mayor New Mayor", "Councillor One Member", "Councillor Two Member", "Councillor Three Member", "Councillor Four Member", "Councillor Five Member", "Councillor Six Member"].map(name => `<li>${name}</li>`).join("")}</ul></div>`;
  t.mock.method(http, "get", async () => ({ data: page }));
  const reps = await scrapeBcLiveAHDirectory("chetwynd-district-council");
  assert.equal(reps[0].name, "New Mayor");
  assert.equal(reps.length, 7);
});

test("Clearwater validates the name and role in every meeting portal card", () => {
  const records = ["Mayor Shelley Sim", "Councillor Bill Haring", "Councillor Lyle Mackenzie", "Councillor Theresa Braaten", "Councillor Ben Louwerse", "Councillor Brent Buck", "Councillor Sylvain Menard"];
  const page = `<div class="list-content">${records.map((s, i) => {
    const [role, ...parts] = s.split(" "); const name = parts.join(" ");
    return `<div class="item-template"><h2 class="member-name">${name}</h2><span id="c${i}_UserName">${name}</span><span id="c${i}_Title">${role}</span></div>`;
  }).join("")}</div>`;
  assert.equal(parseBcLiveAHDirectory("clearwater-district-council", page).length, 7);
  assert.throws(() => parseBcLiveAHDirectory("clearwater-district-council", page.replace('c1_UserName">Bill Haring', 'c1_UserName">Wrong Person')), /disagree/);
  assert.throws(() => parseBcLiveAHDirectory("clearwater-district-council", page.replace('c1_Title">Councillor', 'c1_Title">Staff')), /role/);
});

test("Golden reads the titled current-term table sections and rejects the previous term", () => {
  const row = (name: string) => `<tr><td><strong>${name}</strong></td></tr>`;
  const page = `<div class="field--name-field-content"><p>Below is Golden's Council for the term 2026-2030</p><h3>Mayor</h3><table>${row("Kristi Cooper")}</table><h4>Councillors</h4><table>${["Stuart Angus", "Justin Baun", "Calvin Beauchesne", "Janet Crandall", "Ron Oszust", "David Ratzlaff"].map(row).join("")}</table></div>`;
  assert.equal(parseBcLiveAHDirectory("golden-town-council", page)[0].elected_office, "Mayor");
  assert.throws(() => parseBcLiveAHDirectory("golden-town-council", page.replace("2026-2030", "2022-2026")), /expired/);
});

test("Granisle reads individual named roles without taking an email as a name", () => {
  const line = (role: string, name: string, email: string) => `${role} ${name} l <span>${email}</span><br>`;
  const page = `<div class="content-column content-right-sm"><h2>Mayor &amp; Council</h2><p>${line("Mayor", "Linda McGuire", "l@example.ca")}${line("Councillor", "Karen Barber", "k@example.ca")}${line("Councillor", "Ron Bedard", "r@example.ca")}${line("Councillor", "Nicholas Kitras", "n@example.ca")}${line("Councillor", "Jane McQueen", "j@example.ca")}</p></div>`;
  const reps = parseBcLiveAHDirectory("granisle-village-council", page);
  assert.equal(reps.length, 5);
  assert.ok(reps.every(rep => rep.email === ""));
  assert.throws(() => parseBcLiveAHDirectory("granisle-village-council", page.replace("Ron Bedard", "Karen Barber")), /ambiguous/);
});

test("Greenwood distinguishes the mayor card from the councillor cards", () => {
  const mayor = '<div class="component-main listing_basic-grid"><div class="info"><p class="heading">Mayor</p><p class="secondary-heading">Barry Noll</p></div></div>';
  const councillors = `<section><div class="component-introduction"><p class="heading">Council Members</p></div><div class="component-main listing_basic-grid">${["Clint Huisman", "Jessica McLean", "Jason Atkins", "Chrissy Lang"].map(name => `<div class="item"><img src="/portrait.jpg"><div class="info"><p class="heading">${name}</p><div class="text">A profile of ${name}.</div></div></div>`).join("")}</div></section>`;
  const page = `<main>${mayor}${councillors}</main>`;
  assert.equal(parseBcLiveAHDirectory("greenwood-city-council", page).length, 5);
  assert.throws(() => parseBcLiveAHDirectory("greenwood-city-council", page.replace("Mayor</p>", "Staff</p>")), /sections/);
  assert.throws(() => parseBcLiveAHDirectory("greenwood-city-council", page.replace("<p class=\"heading\">Jason Atkins", "<p class=\"heading\">Contact Us")), /profile/);
});

test("Campbell River reads the changing Mayor and Councillors sections", () => {
  const card = (name: string) => `<div><img alt="${name}, a member of council"><h3>${name}</h3><p>Elected: 2026</p></div>`;
  const page = `<div class="node__content"><h2>Mayor</h2>${card("Kermit Dahl")}<h2>Councillors</h2>${["Brittany Colville", "Ben Lanyon", "Laird Ruehlen", "Joëlle Samson", "Lucas Schuller", "Susan Sinnott"].map(card).join("")}<h2>Appointments</h2><h3>Former Member</h3></div>`;
  const reps = parseBcLiveAHDirectory("campbell-river-city-council", page);
  assert.equal(reps.length, 7);
  assert.equal(reps[0].elected_office, "Mayor");
  assert.ok(!reps.some(rep => rep.name === "Former Member"));
  assert.throws(() => parseBcLiveAHDirectory("campbell-river-city-council", page.replace("<h3>Susan Sinnott", "<h3>Contact Information")), /profile/);
});

test("Courtenay permits only the website's duplicate mayor contact card", () => {
  const card = (name: string, role: string) => `<div class="views-row"><h3 class="field-content">${name}</h3><div class="views-field-field-position"><div class="field-content">${role}</div></div></div>`;
  const page = `<div class="view-id-councillors_list_view">${card("Manno Theos", "Mayor")}${card("Manno Theos", "Mayor")}${["Dick Clancy", "Evan Jolicoeur", "Kelly Matthews", "Rosanna Chamberlin", "Thomas McDevitt", "Wendy Morin"].map(name => card(name, "Councillor")).join("")}</div>`;
  assert.equal(parseBcLiveAHDirectory("courtenay-city-council", page).length, 7);
  assert.throws(() => parseBcLiveAHDirectory("courtenay-city-council", page.replace("Dick Clancy", "Evan Jolicoeur")), /ambiguous/);
});

test("Daajing Giids parses named roles in the council contact list", () => {
  const names = ["Mayor - Kris Olsen", "Councillor - Bill Beamish", "Councillor - Kim Claggett", "Councillor - Jennifer Rutt", "Councillor - Hayl Zacks"];
  const page = names.map(name => `<span class="pagelayer-list-item">${name}</span>`).join("");
  assert.equal(parseBcLiveAHDirectory("daajing-giids-village-council", page).length, 5);
  assert.throws(() => parseBcLiveAHDirectory("daajing-giids-village-council", page.replace("Hayl Zacks", "Vacant")), /ambiguous/);
});

test("Anmore reads current council cards only when their term is current", () => {
  const names = ["Doug Richardson", "Harriette Chang", "Will Crocker", "Rod Rempel", "Carl Schmidt"];
  const page = `<h4>Meet the Mayor and Councillor’s who serve the Village of Anmore during the 2026-2030 term.</h4>${names.map((name, i) => `<div class="fusion-column-wrapper"><div class="fusion-text"><p>${name}</p></div><div class="fusion-text"><p>${i ? "Councillor" : "Mayor"}</p></div></div>`).join("")}`;
  assert.equal(parseBcLiveAHDirectory("anmore-village-council", page).length, 5);
  assert.throws(() => parseBcLiveAHDirectory("anmore-village-council", page.replace("2026-2030", "2022-2026")), /expired/);
});

test("Bowen Island keeps council roles when trustees have a second office", () => {
  const names = ["Mayor and Islands Trustee Andrew Leonard", "Councillor Keith Davidson", "Councillor Sue Ellen Fast", "Councillor and Islands Trustee Judith Gedye", "Councillor Tim Hausch", "Councillor Alex Jurgensen", "Councillor Caroline Parker"];
  const page = `<div class="entry-content"><ul class="wp-block-list">${names.map(name => `<li>${name}</li>`).join("")}</ul></div>`;
  const reps = parseBcLiveAHDirectory("bowen-island-island-municipality-council", page);
  assert.equal(reps[0].name, "Andrew Leonard");
  assert.equal(reps[3].name, "Judith Gedye");
  assert.equal(reps[3].elected_office, "Councillor");
});

test("Cranbrook reads the mayor's separate page and a complete councillor list", () => {
  const mayor = '<div class="blog-content"><p><strong>Mayor Tom Shypitka</strong></p></div>';
  const people = ["Shaun Penner", "Joe McGowan", "Robin Goldsbury", "Bruce Murdoch", "Wayne Price", "Ron Miles"];
  const councillors = `<div class="blog-content"><table>${people.map((name, i) => `<tr><td><a href="/our-city/mayor-and-council/meet-our-councillors/${i}/">${name}</a></td></tr>`).join("")}</table></div>`;
  assert.equal(parseCranbrookCouncil(mayor, councillors).length, 7);
  assert.throws(() => parseCranbrookCouncil(mayor, councillors.replace("Ron Miles", "Shaun Penner")), /ambiguous/);
  assert.throws(() => parseCranbrookCouncil(mayor.replace("Mayor Tom Shypitka", "Former Mayor Tom Shypitka"), councillors), /mayor/);
});

test("Enderby uses current role labels and rejects a missing seat", () => {
  const names = ["Mayor Roxanne Davyduke", "Councillor Greg McCune", "Councillor Tundra Baird", "Councillor Shawn Shishido", "Councillor Sarah Yerhoff", "Councillor Dave Lancaster", "Councillor Ryan Sheepwash"];
  const page = names.map(name => `<div class="wp-block-media-text__content"><p><strong>${name}</strong></p></div>`).join("");
  assert.equal(parseBcLiveAHDirectory("enderby-city-council", page).length, 7);
  assert.throws(() => parseBcLiveAHDirectory("enderby-city-council", page.replace("Councillor Dave Lancaster", "Vacant")), /Incomplete/);
});

test("Gibsons uses the current labelled council profiles", () => {
  const names = ["Mayor Silas White", "Councillor David Croal", "Councillor Annemarie De Andrade", "Councillor Sara El Rayess", "Councillor Neil MacEachern"];
  const page = names.map(name => `<h4 class="panel-title">${name}</h4>`).join("");
  const reps = parseBcLiveAHDirectory("gibsons-town-council", page);
  assert.equal(reps.length, 5);
  assert.equal(reps.find(rep => rep.name === "Sara El Rayess")?.elected_office, "Councillor");
});

test("Fernie isolates the council members from the remaining city staff", () => {
  const names = ["Harsh Ramadass", "Tracey Audia Kelly", "Kathleen Dolan", "Josh Gawryluk", "Phil Iddon", "Ted Shoesmith", "Scott Tibballs"];
  const page = `<table><tr><th class="title">Council Members</th></tr>${names.map((name, i) => `<tr><td class="staff-name">${name}</td><td class="staff-title">${i ? "Councillor" : "Mayor"}</td></tr>`).join("")}<tr><th class="title">Staff</th></tr><tr><td class="staff-name">Staff Person</td><td class="staff-title">Manager</td></tr></table>`;
  const reps = parseBcLiveAHDirectory("fernie-city-council", page);
  assert.equal(reps.length, 7);
  assert.ok(!reps.some(rep => rep.name === "Staff Person"));
  assert.throws(() => parseBcLiveAHDirectory("fernie-city-council", page.replace("Scott Tibballs", "Vacant")), /ambiguous/);
});

test("Esquimalt uses the municipality's current council membership grid", () => {
  const names = ["Duncan Cavens", "Andrea Boardman", "Holly Courtright", "Meagan Brame", "Meredith James", "Tara Todesco", "Tim Morrison"];
  const page = `<input id="ctl00_ContentPlaceHolder1_lstName_Input" value="Council"><div id="ctl00_ContentPlaceHolder1_gridPeople" Term="Current" Count="7"><table>${names.map((name, i) => `<tr class="rgRow"><td>${name}</td><td>${i ? "Councillor" : "Mayor"}</td><td>11/2/2026</td><td>11/4/2030</td></tr>`).join("")}</table></div>`;
  const reps = parseBcLiveAHDirectory("esquimalt-township-council", page);
  assert.equal(reps.length, 7);
  assert.equal(reps[0].elected_office, "Mayor");
  assert.throws(() => parseBcLiveAHDirectory("esquimalt-township-council", page.replace("11/4/2030", "11/4/2026")), /term/);
  assert.throws(() => parseBcLiveAHDirectory("esquimalt-township-council", page.replace('Term="Current"', 'Term="Past"')), /grid/);
  assert.throws(() => parseBcLiveAHDirectory("esquimalt-township-council", page.replace("Tim Morrison", "Andrea Boardman")), /ambiguous/);
});
