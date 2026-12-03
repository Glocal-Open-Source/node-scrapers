import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDeltaCouncil, parseLangleyCityCouncil, parseLangleyTownshipCouncil, parseNorthVancouverCityCouncil } from "../src/municipal/bcLiveMetro";

const names = ["Alex Example", "Bob Brown", "Chloe Chen", "Dana Davis", "Eva Evans", "Frank Frost", "Grace Green"];
const roles = ["Mayor", ...Array(6).fill("Councillor")];

test("Delta reads only official council accordions and rejects incomplete rosters", () => {
  const html = names.map((name, i) => `<li class="o-accordion-group__list-row"><div class="m-accordion"><button class="m-accordion__trigger">${roles[i]} ${name}</button></div></li>`).join("");
  assert.deepEqual(parseDeltaCouncil(html).map(rep => rep.name), names);
  assert.throws(() => parseDeltaCouncil(html.replace("Grace Green", "Bob Brown")), /Incomplete/);
  assert.throws(() => parseDeltaCouncil(html.replace("Councillor Grace Green", "Vacant")), /Incomplete/);
});

test("North Vancouver includes a councillor whose profile has not yet been published", () => {
  const list = names.map((name, i) => `<li>${roles[i]} ${name}${i === 3 ? " (webpage coming soon)" : ""}</li>`).join("");
  const html = `<div class="infoPanel"><p>The current Mayor and Council members were elected in 2026.</p><ul>${list}</ul></div>`;
  assert.deepEqual(parseNorthVancouverCityCouncil(html).map(rep => rep.name), names);
  assert.throws(() => parseNorthVancouverCityCouncil(html.replace("Councillor Grace Green", "Vacant")), /Incomplete/);
  assert.throws(() => parseNorthVancouverCityCouncil(html + html), /ambiguous/);
});

test("Langley City reads distinct mayor and councillor card formats", () => {
  const html = names.map((name, i) => `<div class="card"><h3 class="card__title">${roles[i]}</h3><div class="${i ? "field--name-field-link" : "field--name-field-card-content"}">${name}</div></div>`).join("");
  assert.deepEqual(parseLangleyCityCouncil(html).map(rep => rep.name), names);
  assert.throws(() => parseLangleyCityCouncil(html.replace("Grace Green", "")), /missing a name/);
  assert.throws(() => parseLangleyCityCouncil(html.replace("Grace Green", "Bob Brown")), /Incomplete/);
});

test("Langley Township reads the official CMS live council cards", () => {
  const people = [...names, "Harper Hill", "Ian Ivers"];
  const data = { webpage: { path: "/the-township/mayor-and-council" }, model: { fields: [{ name: "body", values: [{ value: [{ type: "component.card", cards: people.map((name, i) => ({ title: `${i ? "Councillor" : "Mayor"} ${name}` })) }] }] }] } };
  assert.deepEqual(parseLangleyTownshipCouncil(data).map(rep => rep.name), people);
  const missing = structuredClone(data);
  missing.model.fields[0].values[0].value[0].cards.pop();
  assert.throws(() => parseLangleyTownshipCouncil(missing), /Incomplete/);
  const wrongPage = structuredClone(data);
  wrongPage.webpage.path = "/news";
  assert.throws(() => parseLangleyTownshipCouncil(wrongPage), /Wrong/);
});
