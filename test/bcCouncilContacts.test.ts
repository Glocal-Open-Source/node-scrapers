import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { scrapeAbbotsfordContacts, scrapeNewWestminsterContacts } from "../src/municipal/bcCouncilContacts";
import { addCouncilContactDetails } from "../src/municipal/bcRoster";
import type { Rep } from "../src/interfaces";

test("a matched older contact feed does not replace the current directory's phone or photo", async () => {
  const current: Rep = {
    name: "Pat Example", first_name: "Pat", last_name: "Example", elected_office: "Councillor",
    district_name: "Example", province: "British Columbia", gov_level: "municipal", party_name: "",
    email: "new@example.ca", offices: [{ type: "constituency", tel: "new-phone" }],
    photo_url: "https://example.ca/new.jpg", bio: "Current bio", quick_links: [],
  };
  const old = { ...current, email: "old@example.ca", offices: [{ type: "constituency", tel: "old-phone" }], photo_url: "https://example.ca/old.jpg", bio: "Old bio" };
  const [merged] = await addCouncilContactDetails([current], async () => [old]);
  assert.equal(merged.email, current.email);
  assert.deepEqual(merged.offices, current.offices);
  assert.equal(merged.photo_url, current.photo_url);
  assert.equal(merged.bio, current.bio);
  await assert.rejects(addCouncilContactDetails([current], async () => { throw new Error("offline"); }, "example", true), /Contact directory unavailable/);
});

test("Abbotsford reads each councillor's own contact row, including rows without an email", async (t) => {
  function row(name: string, email?: string, label = name) {
    const profile = "/city-hall/contact-us/" + name.toLowerCase().replaceAll(" ", "-");
    const mail = email ? `<a href="mailto:${email}" title="Email ${label}">${email}</a>` : "";
    return `<tr><td class="views-field-title"><a href="${profile}">Councillor ${name}</a></td>
      <td>${mail}<a href="tel:604-851-4168">604-851-4168</a></td></tr>`;
  }
  t.mock.method(http, "get", async () => ({ data: `
    <table><caption>City Manager's Office</caption><tbody>${row("Les Barkman", "wrong@example.org")}</tbody></table>
    <table><caption>Council</caption><tbody>
      ${row("Amrik Narang", "anarang@abbotsford.ca")}
      ${row("Carmen Hollett", "chollett@abbotsford.ca")}
      ${row("Absent Email")}
      ${row("Dave Sidhu", "dsidhu@abbotsford.ca")}
      ${row("Les Barkman", "lbarkman@abbotsford.ca")}
      ${row("Patricia Ross", "pross@abbotsford.ca")}
      ${row("Other Councillor", "lbarkman@abbotsford.ca", "Les Barkman")}
      <tr><td class="views-field-title"><a>Council</a></td><td><a href="mailto:general@example.org">Email</a></td></tr>
    </tbody></table>` }));
  const contacts = await scrapeAbbotsfordContacts();
  assert.deepEqual(Object.fromEntries(contacts.map((r) => [r.name, r.email])), {
    "Amrik Narang": "anarang@abbotsford.ca",
    "Carmen Hollett": "chollett@abbotsford.ca",
    "Absent Email": "",
    "Dave Sidhu": "dsidhu@abbotsford.ca",
    "Les Barkman": "lbarkman@abbotsford.ca",
    "Patricia Ross": "pross@abbotsford.ca",
    "Other Councillor": "",
  });
  const elected = contacts.slice(0, 2).reverse().map((r) => r.name === "Carmen Hollett"
    ? { ...r, name: "Carmen Fast Hollett", last_name: "Fast Hollett", party_name: "Abbotsford Voice", email: "" }
    : { ...r, email: "" });
  const merged = await addCouncilContactDetails(elected, () => Promise.resolve(contacts), "abbotsford-city-council");
  assert.equal(merged[0].email, "chollett@abbotsford.ca");
  assert.equal(merged[0].party_name, "Abbotsford Voice");
  assert.equal(merged[1].email, "anarang@abbotsford.ca");
});

test("New Westminster does not copy Ken Armstrong's details to other councillors", async (t) => {
  function card(name: string, email: string, phone: string) {
    const slug = name.toLowerCase().replaceAll(" ", "-");
    return `<div class="card"><div class="card__image"><img src="/photos/${slug}.jpg"></div>
      <h3 class="card__title"><a href="/city-hall/mayor-councillors/${slug}">${name}</a></h3>
      <div class="field--name-field-subtitle">Councillor</div>
      <a href="mailto:${email}">${email}</a><a href="tel:${phone}">${phone}</a></div>`;
  }
  t.mock.method(http, "get", async () => ({ data: [
    card("Ken Armstrong", "karmstrong@newwestcity.ca", "236-990-6992"),
    card("Karima Budhwani", "kbudhwani@newwestcity.ca", "236-993-2753"),
    card("Richard Folka", "rfolka@newwestcity.ca", "236-993-0665"),
  ].join("") }));
  const contacts = await scrapeNewWestminsterContacts();
  assert.equal(contacts.length, 3);
  const [ken, karima, richard] = contacts;
  assert.equal(ken.email, "karmstrong@newwestcity.ca");
  assert.equal(karima.email, "kbudhwani@newwestcity.ca");
  assert.equal(karima.offices?.[0].tel, "236-993-2753");
  assert.equal(karima.photo_url, "https://www.newwestcity.ca/photos/karima-budhwani.jpg");
  const [merged] = await addCouncilContactDetails(
    [{ ...richard, name: "Richard Anthony Folka", email: "" }], async () => contacts, "new-westminster-city-council",
  );
  assert.equal(merged.name, "Richard Anthony Folka");
  assert.equal(merged.email, "rfolka@newwestcity.ca");
  assert.equal(merged.offices?.[0].tel, "236-993-0665");
});
