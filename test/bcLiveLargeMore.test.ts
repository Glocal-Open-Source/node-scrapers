import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMapleRidgeCouncil, parseNewWestminsterCouncil, parsePortCoquitlamCouncil } from "../src/municipal/bcLiveLargeMore";

const names = ["Alex Example", "Bob Brown", "Chloe Chen", "Dana Davis", "Eva Evans", "Frank Frost", "Grace Green"];
const roles = ["Mayor", ...Array(6).fill("Councillor")];

test("Maple Ridge reads current cards and removes KC without losing the name", () => {
  const html = `<main>${names.map((name, i) => `<div class="list-item__content"><h3 class="list-item__title"><a href="/profiles/${i}">${roles[i]} ${name}${i === 1 ? ", KC" : ""}</a></h3></div>`).join("")}</main>`;
  assert.deepEqual(parseMapleRidgeCouncil(html).map(rep => rep.name), names);
  assert.throws(() => parseMapleRidgeCouncil(html.replace("Councillor Grace Green", "Councillor Bob Brown")), /Incomplete/);
  assert.throws(() => parseMapleRidgeCouncil(html.replace("Councillor Grace Green", "Vacant")), /Incomplete/);
});

test("New Westminster requires the current term and associates contacts with each card", () => {
  const html = `<p>for the 2026–2030 term</p><div class="view-id-council_member_of_list_view">${names.map((name, i) => `<div class="card"><h3 class="card__title"><a href="/city-hall/mayor-councillors/${i}">${name}</a></h3><span class="field--name-field-subtitle">${roles[i]}</span><a href="mailto:${i}@example.ca">Email</a></div>`).join("")}</div>`;
  const now = new Date("2026-12-03T12:00:00Z");
  const reps = parseNewWestminsterCouncil(html, now);
  assert.deepEqual(reps.map(rep => rep.name), names);
  assert.equal(reps[3].email, "3@example.ca");
  assert.throws(() => parseNewWestminsterCouncil(html.replace("2026–2030", "2022–2026"), now), /expired/);
  assert.throws(() => parseNewWestminsterCouncil(html.replace("2026–2030", "2030–2034"), now), /expired/);
  assert.throws(() => parseNewWestminsterCouncil(html.replace("Grace Green", ""), now), /Incomplete/);
});

test("Port Coquitlam deduplicates repeated navigation but rejects incomplete or conflicting rosters", () => {
  const links = names.map((name, i) => `<a href="/our-government/city-council/${i}">${roles[i]} ${name}</a>`).join("");
  const html = `<nav>${links}${links}</nav>`;
  assert.deepEqual(parsePortCoquitlamCouncil(html).map(rep => rep.name), names);
  assert.throws(() => parsePortCoquitlamCouncil(html.replaceAll("Councillor Grace Green", "Council")), /Incomplete/);
  assert.throws(() => parsePortCoquitlamCouncil(html + `<nav><a href="/our-government/city-council/new">Mayor Another Person</a></nav>`), /Incomplete/);
});
