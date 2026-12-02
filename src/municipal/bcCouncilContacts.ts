import { parse, type HTMLElement } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

function contactRecord(
  item: HTMLElement, profile: HTMLElement, name: string, role: string, district: string, directoryUrl: string,
): Rep {
  // Keep every field scoped to the row or card containing this person's name.
  const mail = item.querySelector('a[href^="mailto:"]');
  const label = mail?.getAttribute("title");
  const email = !label || label === `Email ${name}` ? mail?.getAttribute("href")?.slice(7).trim() : "";
  const phone = item.querySelector('a[href^="tel:"]')?.text.trim();
  const address = item.querySelector('a[href^="https://www.google.com/maps/"]')?.text.trim();
  const image = item.querySelector(".card__image img")?.getAttribute("src");
  const href = profile.getAttribute("href") || directoryUrl;
  return normalizeRepHonorifics({
    name, first_name: "", last_name: "", elected_office: role, email: email ?? "",
    district_name: district, province: "British Columbia", gov_level: "municipal", party_name: "",
    photo_url: image ? new URL(image, directoryUrl).href : undefined,
    offices: phone || address ? [{ type: "constituency", tel: phone, postal: address }] : [],
    quick_links: [{ title: "Official Website", url: new URL(href, directoryUrl).href }],
  });
}

export async function scrapeAbbotsfordContacts(): Promise<Rep[]> {
  const url = "https://www.abbotsford.ca/city-hall/contact-us";
  const { data } = await http.get<string>(url);
  const table = parse(data).querySelectorAll("table").find((item) =>
    item.querySelector("caption")?.text.trim() === "Council");
  if (!table) throw new Error("Abbotsford contact directory is missing the Council table");
  const contacts: Rep[] = [];
  for (const row of table.querySelectorAll("tbody tr")) {
    const profile = row.querySelector(".views-field-title a");
    if (!profile) continue;
    const heading = /^(Mayor|Councillor)\s+(.+)$/.exec(profile.text.trim());
    if (!heading) continue; // The table also contains the general Council office.
    contacts.push(contactRecord(row, profile, heading[2], heading[1], "Abbotsford", url));
  }
  return contacts;
}

export async function scrapeNewWestminsterContacts(): Promise<Rep[]> {
  const url = "https://www.newwestcity.ca/city-hall/mayor-councillors";
  const { data } = await http.get<string>(url);
  const contacts: Rep[] = [];
  for (const card of parse(data).querySelectorAll(".card")) {
    const profile = card.querySelector(".card__title a");
    const role = card.querySelector(".field--name-field-subtitle")?.text.trim();
    if (!profile || !(role === "Mayor" || role === "Councillor")) continue;
    contacts.push(contactRecord(card, profile, profile.text.trim(), role, "New Westminster", url));
  }
  return contacts;
}
