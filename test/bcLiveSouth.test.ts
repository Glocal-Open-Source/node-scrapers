import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSouthBcDirectory, southBcDirectories } from "../src/municipal/bcLiveSouth";

const four = ["One Member", "Two Member", "Three Member", "Four Member"];
const six = [...four, "Five Member", "Six Member"];
const titles = (names: string[]) => ["Mayor Example Person", ...names.map(name => `Councillor ${name}`)];
const fixtures: Record<string, string> = {
  "saanich-district-council": `<main>${titles([...six,"Seven Member","Eight Member"]).map(label => `<a href="/mayor-council/meet-your-council/person">${label}</a>`).join("")}</main>`,
  "salmon-arm-city-council": titles(six).map(label => `<a class="navMainItem secondaryNavItem">${label}</a>`).join(""),
  "sayward-village-council": titles(four).map(label => `<button class="m-accordion__trigger">${label.replace(/ /, " – ")}</button>`).join(""),
  "sechelt-district-council": ["Mayor Example Person", ...six].map((label, i) => `<section class="component"><div class="item"><div class="inner"><a href="${i ? "/our-government/council/"+i : "mailto:wrong@example.ca"}"><div class="info"><p class="heading">${label}</p></div></a></div></div>${i ? "Councillor Member" : ""}</section>`).join(""),
  "smithers-town-council": titles(six).map(label => `<button class="m-accordion__trigger">${label}</button>`).join(""),
  "sooke-district-council": titles(six).map(label => `<h6>${label}</h6>`).join(""),
  "summerland-district-council": `<h3>Mayor: Example Person</h3><h3>Councillors: ${six.slice(0,-1).join(", ")}, and ${six.at(-1)}</h3>`,
  "telkwa-village-council": `<section><h1>MAYOR AND COUNCIL | 2026-2030</h1>${titles(four).map(label => `<p class="font_8">${label}</p>`).join("")}<h1>Past Mayors and Council</h1><p class="font_8">Mayor Former Person</p></section>`,
  "trail-city-council": six.map(name => `<h2 class="fusion-title-heading">Councillor ${name}</h2>`).join(""),
  "valemount-village-council": `<div class="et_pb_text_inner"><h2>Mayor</h2><h5>Example Person</h5></div><div class="et_pb_text_inner"><h2>Councillors</h2>${four.map(name => `<h5>${name}</h5>`).join("")}</div>`,
  "view-royal-town-council": `<main><p>The current Mayor of View Royal is Mayor Example Person. There are six Councillor positions on Council. The current Councillors are: ${six.slice(0,-1).join(", ")}, and ${six.at(-1)}.</p></main>`,
  "warfield-village-council": titles(four).map(label => {const [role,...name] = label.split(" ");return `<div class="w-person"><h4 class="w-person-name">${name.join(" ")}</h4><div class="w-person-role">${role}</div></div>`}).join(""),
  "wells-district-council": `<div class="col-sm-7">Mayor &amp; Council 2026 November to 2030 October<p>Mayor:</p><p>Example Person - email: <a href="mailto:other@wells.ca">example@wells.ca</a></p><p>Councillors:</p>${four.map(name => `<p>${name} - no email</p>`).join("")}</div>`,
  "west-kelowna-city-council": titles(six).map(label => `<p class="tab"><a>${label}</a></p>`).join(""),
};

for (const slug of Object.keys(southBcDirectories)) {
  test(`${slug} reads replacements and rejects duplicate names`, (t) => {
    if (slug === "telkwa-village-council" || slug === "wells-district-council") {
      t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T18:00:00Z") });
    }
    const page = fixtures[slug];
    assert.ok(page);
    const mayorPage = slug === "trail-city-council" ? '<h2 class="fusion-title-heading">Mayor Example Person</h2>' : undefined;
    const first = parseSouthBcDirectory(slug, page, mayorPage);
    assert.equal(first.length, southBcDirectories[slug].councillors + 1);
    assert.equal(first[0].name, "Example Person");
    assert.ok(first.every(rep => rep.email === ""));
    const replaced = page.replace("Four Member", "Replacement Member");
    assert.ok(parseSouthBcDirectory(slug, replaced, mayorPage).some(rep => rep.name === "Replacement Member"));
    assert.throws(() => parseSouthBcDirectory(slug, replaced.replace("Replacement Member", "One Member"), mayorPage), /Incomplete|ambiguous/);
  });
}

test("Telkwa excludes historical councils and rejects an expired term", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T18:00:00Z") });
  assert.ok(!parseSouthBcDirectory("telkwa-village-council", fixtures["telkwa-village-council"]).some(r => r.name === "Former Person"));
  assert.throws(() => parseSouthBcDirectory("telkwa-village-council", fixtures["telkwa-village-council"].replace("2026-2030", "2022-2026")), /expired/);
});

test("Sechelt does not mistake another council page for an official", () => {
  assert.throws(() => parseSouthBcDirectory("sechelt-district-council", fixtures["sechelt-district-council"].replace("Four Member", "Contact Us")), /not identified/);
});
