import { parse, type HTMLElement } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

type Role = "Mayor" | "Councillor";
type Entry = { name: string; role: Role; url?: string; email?: string; phone?: string; photo?: string };

function parseTitle(value: string): { name: string; role: Role } | null {
  const match = /^(Mayor|Councillor)\s+(.+)$/i.exec(value.replace(/\s+/g, " ").trim());
  if (!match) return null;
  return { role: match[1].toLowerCase() === "mayor" ? "Mayor" : "Councillor", name: match[2].trim() };
}

function buildCouncil(district: string, url: string, entries: Entry[]): Rep[] {
  const names = entries.map(entry => entry.name.toLowerCase().trim());
  if (entries.length !== 9 || entries.filter(entry => entry.role === "Mayor").length !== 1 ||
      entries.filter(entry => entry.role === "Councillor").length !== 8 ||
      names.some(name => !name || /\bvacan(?:cy|t)\b/.test(name)) || new Set(names).size !== 9) {
    throw new Error(`Incomplete or ambiguous current council directory for ${district}`);
  }
  return entries.map(entry => normalizeRepHonorifics({
    name: entry.name, first_name: "", last_name: "", elected_office: entry.role, district_name: district,
    province: "British Columbia", gov_level: "municipal", party_name: "", email: entry.email ?? "",
    offices: entry.phone ? [{ type: "constituency", tel: entry.phone }] : [],
    quick_links: [{ title: "Official Website", url: new URL(entry.url ?? url, url).href }],
    ...(entry.photo ? { photo_url: new URL(entry.photo, url).href } : {}),
  }));
}

function profileEntry(label: HTMLElement, pageUrl: string): Entry {
  const person = parseTitle(label.text);
  if (!person) throw new Error("Unrecognized municipal official");
  const href = label.querySelector("a")?.getAttribute("href");
  return { ...person, url: href ? new URL(href, pageUrl).href : pageUrl };
}

export const abbotsfordCouncilUrl = "https://www.abbotsford.ca/council/city-council";
export function parseAbbotsfordCouncil(html: string): Rep[] {
  const page = parse(html);
  const labels = page.querySelectorAll("main h3").filter(node => parseTitle(node.text));
  return buildCouncil("Abbotsford", abbotsfordCouncilUrl, labels.map(label => profileEntry(label, abbotsfordCouncilUrl)));
}

export const kamloopsCouncilUrl = "https://www.kamloops.ca/city-hall/city-council/engage-staff-council/council-bios-contact-information";
export function parseKamloopsCouncil(html: string): Rep[] {
  const page = parse(html);
  const labels = page.querySelectorAll("main .field--name-body h3").filter(node => parseTitle(node.text));
  return buildCouncil("Kamloops", kamloopsCouncilUrl, labels.map(label => profileEntry(label, kamloopsCouncilUrl)));
}

export const princeGeorgeCouncilUrl = "https://www.princegeorge.ca/city-hall/mayor-council/council-members";
export function parsePrinceGeorgeCouncil(html: string): Rep[] {
  const page = parse(html);
  const cards = page.querySelectorAll("main .o-accordion-group__list-row");
  const entries = cards.map(card => {
    const person = parseTitle(card.querySelector("button.m-accordion__trigger")?.text ?? "");
    if (!person) throw new Error("Unrecognized Prince George council member");
    const email = card.querySelector('a[href^="mailto:"]')?.getAttribute("href")?.slice(7).trim();
    return { ...person, email };
  });
  return buildCouncil("Prince George", princeGeorgeCouncilUrl, entries);
}

export const victoriaCouncilUrl = "https://www.victoria.ca/city-government/mayor-council/members-council";
export function parseVictoriaCouncil(html: string): Rep[] {
  const page = parse(html);
  const mayorLinks = page.querySelectorAll("nav a").map(link => ({
    person: parseTitle(link.text), href: link.getAttribute("href"),
  })).filter(item => item.person?.role === "Mayor" && item.href?.startsWith("/city-government/mayor-council/mayor-"));
  const mayors = new Map(mayorLinks.map(item => [`${item.person!.name}|${item.href}`, item]));
  if (mayors.size !== 1) throw new Error("Victoria mayor is missing or ambiguous");
  const mayor = [...mayors.values()][0];
  const councillors = page.querySelectorAll("main h3.list-item__title").map(label => profileEntry(label, victoriaCouncilUrl));
  return buildCouncil("Victoria", victoriaCouncilUrl, [
    { ...mayor.person!, url: mayor.href! }, ...councillors,
  ]);
}

export const nanaimoCouncilUrl = "https://www.nanaimo.ca/your-government/city-council/contact-mayor-and-council";
export function parseNanaimoCouncil(html: string): Rep[] {
  const page = parse(html);
  const blocks = page.querySelectorAll("main .maincontent > div");
  const entries: Entry[] = [];
  let role: Role | undefined;
  for (const block of blocks) {
    const heading = block.querySelector("h2")?.text.trim();
    if (heading === "Mayor") { role = "Mayor"; continue; }
    if (heading === "Councillors") { role = "Councillor"; continue; }
    if (!role || !block.classList.contains("sf_cols")) continue;
    const contact = block.querySelector(".sfContentBlock");
    const name = contact?.querySelector("strong")?.text.trim();
    if (!name) continue;
    // Some cards contain hidden mailto links for other members. Only accept a
    // visible email address when it agrees with the link's destination.
    const emailLink = contact?.querySelectorAll('a[href^="mailto:"]').find(link => {
      const address = link.getAttribute("href")?.slice(7).split("?")[0].trim();
      return address && link.text.trim().toLowerCase() === address.toLowerCase();
    });
    const email = emailLink?.getAttribute("href")?.slice(7).split("?")[0].trim();
    const phone = contact?.text.match(/(?:Phone|Office):\s*([\d(). -]+\d)/i)?.[1].trim();
    const photo = block.querySelector("img")?.getAttribute("src");
    entries.push({ name, role, email, phone, photo });
  }
  return buildCouncil("Nanaimo", nanaimoCouncilUrl, entries);
}

export async function scrapeAbbotsfordCouncil(): Promise<Rep[]> {
  return parseAbbotsfordCouncil((await http.get<string>(abbotsfordCouncilUrl)).data);
}
export async function scrapeKamloopsCouncil(): Promise<Rep[]> {
  return parseKamloopsCouncil((await http.get<string>(kamloopsCouncilUrl)).data);
}
export async function scrapePrinceGeorgeCouncil(): Promise<Rep[]> {
  return parsePrinceGeorgeCouncil((await http.get<string>(princeGeorgeCouncilUrl)).data);
}
export async function scrapeVictoriaCouncil(): Promise<Rep[]> {
  return parseVictoriaCouncil((await http.get<string>(victoriaCouncilUrl)).data);
}
export async function scrapeNanaimoCouncil(): Promise<Rep[]> {
  return parseNanaimoCouncil((await http.get<string>(nanaimoCouncilUrl)).data);
}
