import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

type Entry = { name: string; role: "Mayor" | "Councillor"; url?: string };

function build(district: string, source: string, entries: Entry[], councillorSeats = 6): Rep[] {
  const names = entries.map(x => x.name.normalize("NFC").toLowerCase());
  if (entries.length !== councillorSeats + 1 || entries.filter(x => x.role === "Mayor").length !== 1 ||
      entries.filter(x => x.role === "Councillor").length !== councillorSeats || new Set(names).size !== entries.length ||
      names.some(x => !x || /\bvacan(?:t|cy)\b/.test(x))) {
    throw new Error(`Incomplete or ambiguous current council directory for ${district}`);
  }
  return entries.map(entry => normalizeRepHonorifics({
    name: entry.name, first_name: "", last_name: "", elected_office: entry.role,
    district_name: district, province: "British Columbia", gov_level: "municipal",
    party_name: "", email: "", offices: [],
    quick_links: [{ title: "Official Website", url: new URL(entry.url ?? source, source).href }],
  }));
}

function title(value: string): Entry | null {
  const match = /^(Mayor|Councillor)\s+(.+)$/i.exec(value.replace(/\s+/g, " ").trim().replace(/\s*\(webpage coming soon\)\s*$/i, ""));
  if (!match) return null;
  return { name: match[2].trim(), role: match[1].toLowerCase() === "mayor" ? "Mayor" : "Councillor" };
}

export const deltaCouncilUrl = "https://www.delta.ca/city-hall/delta-council/delta-council-members";
export function parseDeltaCouncil(html: string): Rep[] {
  const entries = parse(html).querySelectorAll(".o-accordion-group__list-row > .m-accordion > button.m-accordion__trigger")
    .map(button => title(button.text)).filter((x): x is Entry => x !== null);
  return build("Delta", deltaCouncilUrl, entries);
}

export const northVancouverCityCouncilUrl = "https://www.cnv.org/City-Hall/Mayor-Council";
export function parseNorthVancouverCityCouncil(html: string): Rep[] {
  const page = parse(html);
  // The directory list is separate from site navigation, which can lag while a
  // newly elected councillor's individual page is being prepared.
  const sections = page.querySelectorAll(".infoPanel").filter(section =>
    /current Mayor and Council members were elected/i.test(section.text));
  if (sections.length !== 1) throw new Error("North Vancouver council directory is missing or ambiguous");
  const list = sections[0].querySelector("ul");
  if (!list) throw new Error("North Vancouver council list is missing");
  const entries = list.querySelectorAll("li").map(li => {
    const person = title(li.text);
    return person && { ...person, url: li.querySelector("a")?.getAttribute("href") };
  }).filter((x): x is NonNullable<typeof x> => x !== null);
  return build("North Vancouver", northVancouverCityCouncilUrl, entries);
}

export const langleyCityCouncilUrl = "https://www.langleycity.ca/city-hall/city-council-0";
export function parseLangleyCityCouncil(html: string): Rep[] {
  const entries: Entry[] = [];
  for (const card of parse(html).querySelectorAll(".card")) {
    const role = card.querySelector("h3.card__title")?.text.trim();
    if (role !== "Mayor" && role !== "Councillor") continue;
    const name = (card.querySelector(".field--name-field-card-content") ?? card.querySelector(".field--name-field-link"))?.text.trim();
    if (!name) throw new Error("Langley City official is missing a name");
    entries.push({ name, role, url: card.querySelector(".field--name-field-link a")?.getAttribute("href") });
  }
  return build("Langley", langleyCityCouncilUrl, entries);
}

export const langleyTownshipCouncilUrl = "https://www.tol.ca/en/the-township/mayor-and-council.aspx";
// This official CMS endpoint supplies the same cards rendered by the Township's
// JavaScript page, including changes between elections.
export const langleyTownshipCouncilApi = "https://web-api.tol.ca/public/webpage/path/detailed/%2Fthe-township%2Fmayor-and-council";
type TownshipData = { webpage?: { path?: string }; model?: { fields?: Array<{ name?: string; values?: Array<{ value?: Array<{ type?: string; cards?: Array<{ title?: string }> }> }> }> } };
export function parseLangleyTownshipCouncil(data: TownshipData): Rep[] {
  if (data.webpage?.path !== "/the-township/mayor-and-council") throw new Error("Wrong Langley Township CMS page");
  const components = data.model?.fields?.filter(field => field.name === "body")
    .flatMap(field => field.values ?? []).flatMap(value => value.value ?? []) ?? [];
  const sets = components.filter(component => component.type === "component.card" && component.cards?.some(card => title(card.title ?? "")));
  if (sets.length !== 1) throw new Error("Langley Township council cards missing or ambiguous");
  const entries = (sets[0].cards ?? []).map(card => title(card.title ?? ""));
  if (entries.some(entry => entry === null)) throw new Error("Unrecognized Langley Township official");
  return build("Langley", langleyTownshipCouncilUrl, entries as Entry[], 8);
}

export async function scrapeDeltaCouncil(): Promise<Rep[]> {
  return parseDeltaCouncil((await http.get<string>(deltaCouncilUrl)).data);
}
export async function scrapeNorthVancouverCityCouncil(): Promise<Rep[]> {
  return parseNorthVancouverCityCouncil((await http.get<string>(northVancouverCityCouncilUrl)).data);
}
export async function scrapeLangleyCityCouncil(): Promise<Rep[]> {
  return parseLangleyCityCouncil((await http.get<string>(langleyCityCouncilUrl)).data);
}
export async function scrapeLangleyTownshipCouncil(): Promise<Rep[]> {
  return parseLangleyTownshipCouncil((await http.get<TownshipData>(langleyTownshipCouncilApi)).data);
}
