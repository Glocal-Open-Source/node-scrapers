import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBcLiveCentralDirectory as parse, parseBcLiveCentralApi } from "../src/municipal/bcLiveCentral";

const rows = ["First Member", "Second Member", "Third Member", "Fourth Member", "Fifth Member", "Sixth Member"];

test("Penticton uses its current 2026–2030 council profiles and refuses the old term", () => {
  const person = (name: string, role: string) => `<div><div class="views-field-title"><h3>${name}</h3></div><div class="views-field-field-title">${role}</div></div>`;
  const html = `<main><article><div class="field--name-body">Penticton City Council for the 2026-2030 term was sworn into office on November 3, 2026.</div>${person("Dan Ashton", "Mayor")}${rows.map(n => person(n, "Councillor")).join("")}</article></main>`;
  assert.equal(parse("penticton-city-council", html)[0].name, "Dan Ashton");
  assert.ok(parse("penticton-city-council", html.replace("First Member", "Replacement Member")).some(r => r.name === "Replacement Member"));
  assert.throws(() => parse("penticton-city-council", html.replace("2026-2030", "2022-2026")), /term/);
  assert.throws(() => parse("penticton-city-council", html.replace("Sixth Member", "First Member")), /ambiguous/);
});

test("Osoyoos keeps both water councillors from its current contact directory", () => {
  const html = `<div class="view-grouping"><h2 class="view-grouping-header">Mayor &amp; Council</h2><table><tr><td class="views-field-title">Water Councillor Sarabjit Rai</td></tr><tr><td class="views-field-title">Councillor Johnny Cheong</td></tr><tr><td class="views-field-title">Councillor Frank Zandvliet</td></tr><tr><td class="views-field-title">Water Councillor Jim Shogren</td></tr><tr><td class="views-field-title">Councillor Pat Wycherley</td></tr><tr><td class="views-field-title">Mayor Dustin Sikora</td></tr><tr><td class="views-field-title">Councillor J.F. Launier</td></tr></table></div>`;
  const reps = parse("osoyoos-town-council", html);
  assert.deepEqual(reps.map(r => r.name), ["Sarabjit Rai", "Johnny Cheong", "Frank Zandvliet", "Jim Shogren", "Pat Wycherley", "Dustin Sikora", "J.F. Launier"]);
  assert.deepEqual(reps.filter(r => r.elected_office === "Water Councillor").map(r => r.name), ["Sarabjit Rai", "Jim Shogren"]);
  assert.throws(() => parse("osoyoos-town-council", html.replace("Councillor Frank Zandvliet", "Councillor Johnny Cheong")), /ambiguous/);
  assert.throws(() => parse("osoyoos-town-council", html.replace("Water Councillor Jim Shogren", "Water Councillor Sarabjit Rai")), /ambiguous/);
});

test("Oliver retains water councillors Bhupinder Dhaliwal and Rick Machial with their original office", () => {
  const names = ["Mayor Wayne Anderson", "Councillor Dermott Hutton", "Councillor Tom Szalay", "Councillor Warren Brown", "Councillor JP Vala", "Water Councillor Bhupinder Dhaliwal", "Water Councillor Rick Machial"];
  const html = names.map(name => `<button class="m-accordion__trigger">${name}</button>`).join("");
  const reps = parse("oliver-town-council", html);
  assert.equal(reps.length, 7);
  assert.deepEqual(reps.filter(r => r.elected_office === "Water Councillor").map(r => r.name), ["Bhupinder Dhaliwal", "Rick Machial"]);
  assert.throws(() => parse("oliver-town-council", html.replace('<button class="m-accordion__trigger">Water Councillor Rick Machial</button>', "")), /Incomplete/);
  assert.throws(() => parse("oliver-town-council", html.replace("Water Councillor Rick Machial", "Water Councillor Bhupinder Dhaliwal")), /ambiguous/);
});

test("Lytton keeps each council card separate from committee references", () => {
  const person = (office: string, name: string) => `<div class="image-text__text"><div class="field__item"><h2>${office}</h2><p>${name}<br><a href="mailto:one@example.org">one@example.org</a></p></div></div>`;
  const html = person("Mayor", "Jennifer Thoss") + rows.slice(0, 4).map(name => person("Councillor", name)).join("") + '<ul><li>Board: Jennifer Thoss</li></ul>';
  assert.equal(parse("lytton-village-council", html).length, 5);
  assert.throws(() => parse("lytton-village-council", html.replace("Fourth Member", "First Member")), /ambiguous/);
});

test("Revelstoke uses each profile's office and current term and rejects a partial list", () => {
  const person = (name: string, office: string, term = "02 Nov 2026 - 04 Nov 2030") => `<div class="item-template"><h2 class="member-name">${name}</h2><span id="item_Title">${office}</span><span id="item_Term">${term}</span></div>`;
  const html = person("Taha Attiah", "Mayor") + rows.map(name => person(name, "Councillor")).join("");
  assert.equal(parse("revelstoke-city-council", html)[0].name, "Taha Attiah");
  assert.throws(() => parse("revelstoke-city-council", html.replace("02 Nov 2026 - 04 Nov 2030", "02 Nov 2022 - 04 Nov 2026")), /Expired/);
  assert.throws(() => parse("revelstoke-city-council", html.replace(person("Sixth Member", "Councillor"), "")), /Incomplete/);
});

test("Port Alberni reads offices from table sections, never staff or historical text", () => {
  const entry = (name: string) => `<tr><td><p><strong>${name}</strong></p><p>Contact Information</p></td></tr>`;
  const html = `<article><div class="field-name-body"><p>2026 to 2030</p><table><tr><td><strong>MAYOR</strong></td></tr>${entry("CHARLES MEALEY")}<tr><td><strong>COUNCILLORS</strong></td></tr>${rows.map(entry).join("")}</table></div></article>`;
  const reps = parse("port-alberni-city-council", html);
  assert.equal(reps[0].name, "CHARLES MEALEY");
  assert.equal(reps[0].elected_office, "Mayor");
  assert.throws(() => parse("port-alberni-city-council", html.replace(entry("Sixth Member"), "")), /Incomplete/);
});

test("Kaslo only accepts a complete councillor table", () => {
  const html = `<article class="articlePost"><h2>Mayor - Erika Bird</h2><h2>Councillors</h2><table>${rows.slice(0,4).map(name => `<tr><td><h3>${name}</h3></td></tr>`).join("")}</table></article>`;
  assert.equal(parse("kaslo-village-council", html).length, 5);
  assert.throws(() => parse("kaslo-village-council", html.replace("Fourth Member", "First Member")), /ambiguous/);
});

test("Kitimat's public CMS separates the seven council contacts from general administration", () => {
  const members = [{ contact: { name: "Phil Germuth", role: "Mayor" } },
    ...rows.map(name => ({ contact: { name, role: "Councillor" } })),
    { contact: { name: "Municipal Office / Administration", role: "" } }];
  const data = { webpage: { path: "/municipal-office/mayor-and-council" }, model: { fields: [
    { name: "body", values: [{ value: [{ type: "component.contact-group", label: "Council", contacts: members }] }] },
  ] } };
  assert.equal(parseBcLiveCentralApi("kitimat-district-council", data).length, 7);
  assert.throws(() => parseBcLiveCentralApi("kitimat-district-council", {
    ...data, model: { fields: [{ name: "body", values: [{ value: [{ type: "component.contact-group", label: "Council", contacts: members.slice(0, 5) }] }] }] },
  }), /Incomplete/);
});

test("North Vancouver district reads official linked members from its public CMS table", () => {
  function cell(name: string, href: string) { return { type: "tableCell", content: [{ type: "text", text: name, marks: [{ type: "link", attrs: { href } }] }] }; }
  const table = { type: "table", content: [
    { type: "tableRow", content: [cell("Mayor Mike Little", "/government-administration/mayor-mike-little")] },
    ...rows.map((name, i) => ({ type: "tableRow", content: [cell(name, `/government-administration/councillor-${i}`)] })),
  ] };
  const data = { webpage: { path: "/government-administration/mayor-and-councillors" }, model: { fields: [{ name: "body", values: [{ value: [{ type: "component.rich-text", richtext: { content: [table] } }] }] }] } };
  assert.equal(parseBcLiveCentralApi("north-vancouver-district-council", data).length, 7);
  assert.throws(() => parseBcLiveCentralApi("north-vancouver-district-council", { ...data, webpage: { path: "/other" } }), /Wrong/);
});

test("North Saanich obtains each office from the same current member card", () => {
  const card = (name: string, office: string) => `<div class="list-item__content"><h3 class="list-item__title">${name}</h3><div class="field--name-field-position">${office}</div></div>`;
  const html = card("Jack McClintock", "Mayor") + rows.map(n => card(n, "Councillor")).join("");
  assert.equal(parse("north-saanich-district-council", html).length, 7);
  assert.throws(() => parse("north-saanich-district-council", html.replace(card("Sixth Member", "Councillor"), "")), /Incomplete/);
});

test("Langford uses current member cards and refuses a duplicate councillor", () => {
  const card = (name: string, office: string) => `<div class="bio-content"><div class="bio-title">${name}</div><p class="bio-position">${office}</p></div>`;
  const html = card("Stew Young", "Mayor") + rows.map(n => card(n, "Council Member")).join("");
  assert.equal(parse("langford-city-council", html).length, 7);
  assert.throws(() => parse("langford-city-council", html.replace("Sixth Member", "First Member")), /ambiguous/);
});

test("Pouce Coupe never treats an unrelated unlabelled heading as a councillor", () => {
  const card = (title: string, bio = "") => `<div><h2 class="fl-module-heading">${title}</h2><p>${bio}</p><a href="mailto:person@example.org">Email</a></div>`;
  const html = card("Mayor Danielle Veach") + card("Councillor Marcel Woodill") + card("Councillor Tracey Windland") +
    card("Brianna Carriere", "First elected to Village Council in 2026") + card("Councillor Chad Spencer");
  assert.equal(parse("pouce-coupe-village-council", html).length, 5);
  assert.throws(() => parse("pouce-coupe-village-council", html.replace(card("Councillor Chad Spencer"), card("Contact Us"))), /Incomplete/);
  assert.throws(() => parse("pouce-coupe-village-council", html.replace("First elected to Village Council in 2026", "Staff member")), /Incomplete/);
});

test("Ladysmith's current homepage roster is used instead of its old 2022–2026 council page", () => {
  const mayor = '<div class="mayor-row"><div class="mayor-image"><div class="sfContentBlock"><h3>Deena Beeston</h3><p>Mayor</p></div></div></div>';
  const html = `<div class="mayor-council">${mayor}<div class="council-row"><ul>${rows.map(n => `<li><h3>${n}</h3><p>Councillor</p></li>`).join("")}</ul></div></div>`;
  assert.equal(parse("ladysmith-town-council", html).length, 7);
  assert.throws(() => parse("ladysmith-town-council", html.replace("Sixth Member", "First Member")), /ambiguous/);
});

test("Nelson ignores the collective contact form and requires all seven personal forms", () => {
  const names = ["Mayor Janice Morrison", ...rows.map(name => `Councillor ${name}`)];
  const html = `<div id="section4"><ol><li><a>City of Nelson Mayor and Council</a></li>${names.map(name => `<li><a>${name}</a></li>`).join("")}</ol></div>`;
  assert.equal(parse("nelson-city-council", html).length, 7);
  assert.throws(() => parse("nelson-city-council", html.replace("Councillor Sixth Member", "Councillor First Member")), /ambiguous/);
});

test("Northern Rockies normalizes regional councillor roles but refuses partial cards", () => {
  const person = (name: string, office: string) => `<div class="item-template"><h2 class="member-name">${name}</h2><span id="item_Title">${office}</span></div>`;
  const html = person("Rob Fraser", "Mayor") + rows.map(n => person(n, "Regional Councillor")).join("");
  assert.equal(parse("northern-rockies-regional-municipality-council", html).filter(r => r.elected_office === "Councillor").length, 6);
  assert.throws(() => parse("northern-rockies-regional-municipality-council", html.replace(person("Sixth Member", "Regional Councillor"), "")), /Incomplete/);
});

test("Princeton excludes staff in the council meeting portal's member list", () => {
  const card = (name: string, office: string) => `<div class="item-template"><h2 class="member-name">${name}</h2><span id="item_Title">${office}</span></div>`;
  const html = card("Spencer Coyne", "Mayor") + rows.slice(0, 4).map(n => card(n, "Councillor")).join("") + card("Lyle Thomas", "Chief Administrative Officer");
  const reps = parse("princeton-town-council", html);
  assert.equal(reps.length, 5);
  assert.ok(!reps.some(r => r.name === "Lyle Thomas"));
  assert.throws(() => parse("princeton-town-council", html.replace(card("Fourth Member", "Councillor"), "")), /Incomplete/);
});
