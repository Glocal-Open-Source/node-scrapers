import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { parseBcLiveRemainingB, parseNewDenverCouncilResponse, scrapeBcLiveRemainingB } from "../src/municipal/bcLiveRemainingB";

const slug = "kimberley-city-council";
const names = ["Matt Mosteller, Mayor", "Sue Cairns, Councillor", "Grant Farquhar, Councillor", "Travis Fooks, Councillor", "Craig Janzen, Councillor", "Woody Maguire, Councillor", "Angela Symes, Councillor"];
const page = (rows: string[]) => `<div><h3 class="accordion-title">Mayor &amp; Council</h3><div class="accordion-description"><p>${rows.map(row => `<strong>${row}</strong>`).join("<br>")}</p></div><h3 class="accordion-title">Administration</h3><div class="accordion-description"><strong>Wrong Person, Councillor</strong></div></div>`;

test("Kimberley reads explicit roles within the current council section", () => {
  const members = parseBcLiveRemainingB(slug, page(names));
  assert.equal(members.length, 7);
  assert.equal(members[0].name, "Matt Mosteller");
  assert.equal(members[0].elected_office, "Mayor");
  assert.ok(!members.some(member => member.name === "Wrong Person"));
  const replacement = page(names).replace("Grant Farquhar", "New Member");
  assert.ok(parseBcLiveRemainingB(slug, replacement).some(member => member.name === "New Member"));
  assert.throws(() => parseBcLiveRemainingB(slug, page(names.slice(0, -1))), /Incomplete/);
  assert.throws(() => parseBcLiveRemainingB(slug, page([...names.slice(0, -1), names[1]])), /ambiguous/);
  assert.throws(() => parseBcLiveRemainingB(slug, page(names).replace("Grant Farquhar, Councillor", "Contact Information")), /Incomplete/);
});

test("Kimberley fetches the municipal directory on each run", async t => {
  let called = "";
  t.mock.method(http, "get", async (url: string) => { called = url; return { data: page(names) }; });
  assert.equal((await scrapeBcLiveRemainingB(slug)).length, 7);
  assert.equal(called, "https://www.kimberley.ca/contact/department-directory");
});

test("Okanagan Falls reads its current council list and rejects incomplete or ambiguous pages", () => {
  const slug = "okanagan-falls-district-council";
  const rows = ["Mayor|Matt Taylor", "Councillor|Amy Bydal", "Councillor|Eugene Dettling", "Councillor|Randy Ludwar", "Councillor|Allison Symons"];
  const html = (members: string[]) => `<h3>District of Okanagan Falls Council</h3><ul class="council-list">${members.map(row => { const [role, name] = row.split("|"); return `<li><strong>${role}</strong> ${name}</li>`; }).join("")}</ul><p>Councillor Former Person</p>`;
  const members = parseBcLiveRemainingB(slug, html(rows));
  assert.equal(members.length, 5);
  assert.equal(members[0].name, "Matt Taylor");
  assert.ok(!members.some(member => member.name === "Former Person"));
  assert.ok(parseBcLiveRemainingB(slug, html(rows).replace("Randy Ludwar", "New Member")).some(member => member.name === "New Member"));
  assert.throws(() => parseBcLiveRemainingB(slug, html(rows.slice(0, -1))), /Incomplete/);
  assert.throws(() => parseBcLiveRemainingB(slug, html([...rows.slice(0, -1), rows[1]])), /ambiguous/);
  assert.throws(() => parseBcLiveRemainingB(slug, html(rows).replace("<strong>Councillor</strong> Amy Bydal", "<strong>Staff</strong> Amy Bydal")), /Unrecognized/);
});

test("New Denver validates its published council page and reads explicit council roles", async t => {
  const slug = "new-denver-village-council";
  const content = ["Mayor Leonard Casley", "Councillor Daphne Budding", "Councillor Kathy Hartman", "Councillor Vern Gustafson", "Councillor Colin Moss"]
    // The current public page contains former officials' mailto links in these headings.
    .map(name => name === "Councillor Daphne Budding" ? `<h4><a href="mailto:john@newdenver.ca">${name}</a></h4>`
      : name === "Councillor Kathy Hartman" ? `<h4><a href="mailto:danika@newdenver.ca">${name}</a></h4>`
        : `<h4>${name}</h4>`).join("");
  const entry = { status: "publish", slug: "mayor-and-council", link: "https://newdenver.ca/village-business/mayor-and-council/", content: { rendered: content } };
  t.mock.method(http, "get", async () => ({ data: [entry] }));
  const reps = await scrapeBcLiveRemainingB(slug);
  assert.equal(reps.length, 5);
  assert.equal(reps[0].name, "Leonard Casley");
  assert.equal(reps[0].elected_office, "Mayor");
  assert.ok(reps.some(rep => rep.name === "Kathy Hartman"));
  assert.equal(reps.find(rep => rep.name === "Daphne Budding")?.email, "");
  assert.equal(reps.find(rep => rep.name === "Kathy Hartman")?.email, "");
  assert.throws(() => parseNewDenverCouncilResponse([]), /Missing or ambiguous/);
  assert.throws(() => parseNewDenverCouncilResponse([entry, entry]), /Missing or ambiguous/);
  assert.throws(() => parseNewDenverCouncilResponse([{ ...entry, status: "draft" }]), /Unverified/);
  assert.throws(() => parseNewDenverCouncilResponse([{ ...entry, link: "https://newdenver.ca/other/" }]), /Unverified/);
  assert.throws(() => parseNewDenverCouncilResponse([{ ...entry, content: {} }]), /Unverified/);
  assert.throws(() => parseBcLiveRemainingB(slug, content.replace("Councillor Kathy Hartman", "Contact Information")), /Incomplete/);
  assert.throws(() => parseBcLiveRemainingB(slug, content.replace("Councillor Kathy Hartman", "Councillor Vern Gustafson")), /ambiguous/);
  assert.throws(() => parseBcLiveRemainingB(slug, content.replace("Councillor Kathy Hartman", "Contact Information") +
    "<h2>Former Council</h2><h4>Councillor Former Person</h4>"), /Incomplete/);
  assert.equal(parseBcLiveRemainingB(slug, content + "<h2>Former Council</h2><h4>Councillor Former Person</h4>").length, 5);
  assert.ok(parseBcLiveRemainingB(slug, content.replace("Councillor Kathy Hartman", "Councillor New Member")).some(rep => rep.name === "New Member"));
});
