import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseAbbotsfordCouncil, parseKamloopsCouncil, parsePrinceGeorgeCouncil,
  parseVictoriaCouncil, parseNanaimoCouncil,
} from "../src/municipal/bcLiveLargeExtra";

const eight = [
  "Councillor Alice Able", "Councillor Bob Baker", "Councillor Cara Collins", "Councillor David Dunn",
  "Councillor Eva Evans", "Councillor Frank Fraser", "Councillor Grace Gordon", "Councillor Henry Hall",
];

test("Abbotsford's current council profiles reject incomplete or duplicate lists", () => {
  const page = (names: string[]) => `<main>${names.map((n, i) =>
    `<h3><a href="/person/${i}">${n}</a></h3>`).join("")}</main>`;
  const names = ["Mayor Ross Siemens", ...eight];
  const rows = parseAbbotsfordCouncil(page(names));
  assert.equal(rows.length, 9);
  assert.equal(rows[0].name, "Ross Siemens");
  assert.throws(() => parseAbbotsfordCouncil(page(names.slice(0, -1))), /Incomplete/);
  assert.throws(() => parseAbbotsfordCouncil(page([...names.slice(0, 8), names[1]])), /ambiguous/);
});

test("Kamloops current council biographies must cover all seats", () => {
  const page = (names: string[]) => `<main><div class="field--name-body">${names.map(n =>
    `<h3>${n}</h3><p>Biography</p>`).join("")}</div></main>`;
  const names = ["Mayor Mike O'Reilly", ...eight];
  assert.equal(parseKamloopsCouncil(page(names)).length, 9);
  assert.throws(() => parseKamloopsCouncil(page(names.slice(0, -1))), /Incomplete/);
  const change = [...names]; change[2] = "Councillor Newly Elected";
  assert.ok(parseKamloopsCouncil(page(change)).some(row => row.name === "Newly Elected"));
});

test("Prince George email belongs to the same council card", () => {
  const names = ["Mayor Garth Frizzell", ...eight];
  const page = (list: string[]) => `<main><ul>${list.map((n, i) =>
    `<li class="o-accordion-group__list-row"><button class="m-accordion__trigger">${n}</button>
    <a href="mailto:member${i}@princegeorge.ca">Email</a></li>`).join("")}</ul></main>`;
  const rows = parsePrinceGeorgeCouncil(page(names));
  assert.equal(rows.length, 9);
  assert.equal(rows[0].email, "member0@princegeorge.ca");
  assert.equal(rows[1].email, "member1@princegeorge.ca");
  assert.throws(() => parsePrinceGeorgeCouncil(page(names.slice(0, -1))), /Incomplete/);
});

test("Victoria requires one mayor and eight councillors", () => {
  const page = (mayorLinks: string, names = eight) => `<nav>${mayorLinks}</nav><main>${names.map((n, i) =>
    `<h3 class="list-item__title"><a href="/person/${i}">${n}</a></h3>`).join("")}</main>`;
  const mayor = '<a href="/city-government/mayor-council/mayor-marianne-alto">Mayor Marianne Alto</a>';
  const rows = parseVictoriaCouncil(page(mayor + mayor));
  assert.equal(rows.length, 9);
  assert.equal(rows[0].name, "Marianne Alto");
  assert.throws(() => parseVictoriaCouncil(page("")), /mayor/);
  assert.throws(() => parseVictoriaCouncil(page(mayor, eight.slice(0, 7))), /Incomplete/);
});

test("Nanaimo reads names, roles and contacts in separate official sections", () => {
  const row = (name: string, email: string) => `<div class="sf_cols"><div class="sfContentBlock"><p>
    <strong>${name}</strong><br>Phone: 250-555-1000<br><a href="mailto:${email}">${email}</a></p></div></div>`;
  const councillors = eight.map(n => n.replace(/^Councillor /, ""));
  const page = (names: string[]) => `<main><div class="maincontent"><div><h2>Mayor</h2></div>
    ${row("Leonard Krog", "leonard.krog@nanaimo.ca")}<div><h2>Councillors</h2></div>
    ${names.map((n, i) => row(n, `member${i}@nanaimo.ca`)).join("")}</div></main>`;
  const rows = parseNanaimoCouncil(page(councillors));
  assert.equal(rows.length, 9);
  assert.equal(rows[0].elected_office, "Mayor");
  assert.equal(rows[0].email, "leonard.krog@nanaimo.ca");
  assert.equal(rows[1].elected_office, "Councillor");
  const hilaryPage = page(["Hilary Eastmure", ...councillors.slice(1)])
    .replace('<a href="mailto:member0@nanaimo.ca">member0@nanaimo.ca</a>',
      '<a href="mailto:tyler.brown@nanaimo.ca"></a><a href="mailto:hilary.eastmure@nanaimo.ca">hilary.eastmure@nanaimo.ca</a>');
  assert.equal(parseNanaimoCouncil(hilaryPage)[1].email, "hilary.eastmure@nanaimo.ca");
  assert.equal(parseNanaimoCouncil(hilaryPage.replace(
    '<a href="mailto:hilary.eastmure@nanaimo.ca">hilary.eastmure@nanaimo.ca</a>', ""))[1].email, "");
  assert.throws(() => parseNanaimoCouncil(page(councillors.slice(0, 7))), /Incomplete/);
});
