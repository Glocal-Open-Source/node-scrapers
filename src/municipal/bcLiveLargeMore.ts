import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

type Role = "Mayor" | "Councillor";
type Entry = { name: string; role: Role; url?: string; email?: string; phone?: string; photo?: string };

function council(district: string, url: string, entries: Entry[]): Rep[] {
  const names = entries.map(x => x.name.normalize("NFC").toLowerCase());
  if (entries.length !== 7 || entries.filter(x => x.role === "Mayor").length !== 1 ||
      entries.filter(x => x.role === "Councillor").length !== 6 || new Set(names).size !== 7 ||
      names.some(name => !name || /\bvacan(?:t|cy)\b/.test(name))) {
    throw new Error(`Incomplete or ambiguous current council directory for ${district}`);
  }
  return entries.map(entry => normalizeRepHonorifics({
    name: entry.name, first_name: "", last_name: "", elected_office: entry.role,
    district_name: district, province: "British Columbia", gov_level: "municipal",
    party_name: "", email: entry.email ?? "",
    offices: entry.phone ? [{ type: "constituency", tel: entry.phone }] : [],
    quick_links: [{ title: "Official Website", url: new URL(entry.url ?? url, url).href }],
    ...(entry.photo ? { photo_url: new URL(entry.photo, url).href } : {}),
  }));
}

function title(value: string): { name: string; role: Role } | null {
  const match = /^(Mayor|Councillor)\s+(.+)$/i.exec(value.replace(/\s+/g, " ").trim());
  if (!match) return null;
  return { role: match[1].toLowerCase() === "mayor" ? "Mayor" : "Councillor", name: match[2].replace(/,\s*(?:K\.?C\.?|Q\.?C\.?)$/i, "").trim() };
}

export const mapleRidgeCouncilUrl = "https://www.mapleridge.ca/your-government/city-council/meet-your-council";
export function parseMapleRidgeCouncil(html: string): Rep[] {
  const page = parse(html);
  const entries = page.querySelectorAll("main .list-item__content").map(card => {
    const heading = card.querySelector("h3.list-item__title");
    const person = title(heading?.text ?? "");
    if (!person) return null;
    return { ...person, url: heading?.querySelector("a")?.getAttribute("href"),
      email: card.querySelector('a[href^="mailto:"]')?.getAttribute("href")?.slice(7),
      phone: card.querySelector(".phone")?.text.replace(/^Phone\s*/i, "").trim() };
  }).filter((x): x is NonNullable<typeof x> => x !== null);
  return council("Maple Ridge", mapleRidgeCouncilUrl, entries);
}

export const newWestminsterCouncilUrl = "https://www.newwestcity.ca/city-hall/mayor-councillors";
export function parseNewWestminsterCouncil(html: string, now = new Date()): Rep[] {
  const page = parse(html);
  const term = /(\d{4})\s*[–-]\s*(\d{4})\s+term/i.exec(page.text);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "numeric" }).formatToParts(now);
  const year = Number(date.find(x => x.type === "year")?.value);
  const month = Number(date.find(x => x.type === "month")?.value);
  if (!term || Number(term[2]) !== Number(term[1]) + 4 || year < Number(term[1]) ||
      (year === Number(term[1]) && month < 11) || year > Number(term[2]) || (year === Number(term[2]) && month >= 11)) {
    throw new Error("New Westminster council term is missing or expired");
  }
  const entries: Entry[] = [];
  for (const card of page.querySelectorAll(".view-id-council_member_of_list_view .card")) {
    const link = card.querySelector("h3.card__title a");
    const href = link?.getAttribute("href");
    if (!href?.startsWith("/city-hall/mayor-councillors/")) continue;
    const role = card.querySelector(".field--name-field-subtitle")?.text.trim();
    if (role !== "Mayor" && role !== "Councillor") throw new Error("New Westminster official has no clear role");
    entries.push({ name: link?.text.trim() ?? "", role, url: href,
      email: card.querySelector('a[href^="mailto:"]')?.getAttribute("href")?.slice(7),
      phone: card.querySelector('a[href^="tel:"]')?.getAttribute("href")?.slice(4),
      photo: card.querySelector("img")?.getAttribute("src") });
  }
  return council("New Westminster", newWestminsterCouncilUrl, entries);
}

export const portCoquitlamCouncilUrl = "https://www.portcoquitlam.ca/our-government/city-council";
export function parsePortCoquitlamCouncil(html: string): Rep[] {
  const page = parse(html);
  const unique = new Map<string, Entry>();
  for (const link of page.querySelectorAll("nav a")) {
    const href = link.getAttribute("href");
    if (!href?.startsWith("/our-government/city-council/")) continue;
    const person = title(link.text);
    if (!person) continue;
    const key = `${person.role}|${person.name}|${href}`;
    unique.set(key, { ...person, url: href });
  }
  return council("Port Coquitlam", portCoquitlamCouncilUrl, [...unique.values()]);
}

export async function scrapeMapleRidgeCouncil(): Promise<Rep[]> {
  return parseMapleRidgeCouncil((await http.get<string>(mapleRidgeCouncilUrl)).data);
}
export async function scrapeNewWestminsterCouncil(): Promise<Rep[]> {
  return parseNewWestminsterCouncil((await http.get<string>(newWestminsterCouncilUrl)).data);
}
export async function scrapePortCoquitlamCouncil(): Promise<Rep[]> {
  return parsePortCoquitlamCouncil((await http.get<string>(portCoquitlamCouncilUrl)).data);
}
