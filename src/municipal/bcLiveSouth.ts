import { parse, type HTMLElement } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";
import { isCurrentBcCouncilTerm } from "./bcTerm";

type Role = "Mayor" | "Councillor";
type Entry = { name: string; role: Role };
interface Directory { district: string; url: string; councillors: number }

/** Current municipal council sections, checked against 2026 local election results. */
export const southBcDirectories: Record<string, Directory> = {
  "saanich-district-council": { district: "Saanich", url: "https://www.saanich.ca/EN/main/local-government/mayor-council/council-remuneration-and-expenses.html", councillors: 8 },
  "salmon-arm-city-council": { district: "Salmon Arm", url: "https://www.salmonarm.ca/103/Mayor-and-Council", councillors: 6 },
  "sayward-village-council": { district: "Sayward", url: "https://www.sayward.ca/government-bylaws/mayor-council", councillors: 4 },
  "sechelt-district-council": { district: "Sechelt", url: "https://www.sechelt.ca/our-government/council/", councillors: 6 },
  "smithers-town-council": { district: "Smithers", url: "https://www.smithers.ca/node/490", councillors: 6 },
  "sooke-district-council": { district: "Sooke", url: "https://www.sooke.ca/municipal-hall/council-and-governance/elected-officials/", councillors: 6 },
  "summerland-district-council": { district: "Summerland", url: "https://www.summerland.ca/your-city-hall/mayor-council", councillors: 6 },
  "telkwa-village-council": { district: "Telkwa", url: "https://www.telkwa.ca/mayor-and-council", councillors: 4 },
  "trail-city-council": { district: "Trail", url: "https://trail.ca/city-hall/mayor-council/council-members/", councillors: 6 },
  "valemount-village-council": { district: "Valemount", url: "https://valemount.ca/village-office/mayor-council/", councillors: 4 },
  "view-royal-town-council": { district: "View Royal", url: "https://www.viewroyal.ca/EN/main/town/mayor-council/faq.html", councillors: 6 },
  "warfield-village-council": { district: "Warfield", url: "https://warfield.ca/village-office/mayor-council/", councillors: 4 },
  "wells-district-council": { district: "Wells", url: "https://www.wells.ca/district-wells/mayor-council", councillors: 4 },
  "west-kelowna-city-council": { district: "West Kelowna", url: "https://www.westkelownacity.ca/city-hall/mayor-and-council/contact-mayor-and-council/", councillors: 6 },
};

const text = (value: string) => value.replace(/\s+/g, " ").trim();
function title(value: string): Entry | null {
  const match = /^(Mayor|Councillor)\s+(?:[-–—]\s*)?(.+)$/i.exec(text(value));
  if (!match) return null;
  const name = match[2].replace(/\s*\((?:she\/her|he\/him|they\/them)\)\s*$/i, "").replace(/\s*\(Bill\)\s*/i, " ").trim();
  if (/^(?:and\s+council|council|vacan(?:t|cy))\b/i.test(name)) return null;
  return { role: /^mayor$/i.test(match[1]) ? "Mayor" : "Councillor", name };
}
function headings(root: HTMLElement, selector: string): Entry[] {
  return root.querySelectorAll(selector).map(node => title(node.structuredText)).filter((x): x is Entry => x !== null);
}
function currentTerm(textValue: string, district: string): void {
  const term = /\b(\d{4})\s*(?:[-–]|November to)\s*(\d{4})\b/i.exec(textValue);
  if (!term || !isCurrentBcCouncilTerm(Number(term[1]), Number(term[2]))) throw new Error(`Missing or expired council term for ${district}`);
}
function output(directory: Directory, entries: Entry[]): Rep[] {
  const names = entries.map(entry => entry.name.normalize("NFC").toLowerCase());
  if (entries.length !== directory.councillors + 1 || new Set(names).size !== entries.length ||
      entries.filter(entry => entry.role === "Mayor").length !== 1 || entries.filter(entry => entry.role === "Councillor").length !== directory.councillors ||
      names.some(name => !name || /\bvacan(?:t|cy)\b/.test(name))) throw new Error(`Incomplete or ambiguous council directory for ${directory.district}`);
  return entries.map(({ name, role }) => normalizeRepHonorifics({
    name, first_name: "", last_name: "", elected_office: role, district_name: directory.district,
    province: "British Columbia", gov_level: "municipal", party_name: "", email: "", offices: [],
    quick_links: [{ title: "Official Website", url: directory.url }],
  }));
}

const trailMayorUrl = "https://trail.ca/city-hall/mayor-council/mayor/";
export function parseSouthBcDirectory(slug: string, html: string, mayorHtml?: string): Rep[] {
  const directory = southBcDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const root = parse(html);
  let entries: Entry[] = [];
  switch (slug) {
    case "saanich-district-council": entries = headings(root, 'main a[href*="/mayor-council/meet-your-council/"]'); break;
    case "salmon-arm-city-council": entries = headings(root, "a.navMainItem.secondaryNavItem"); break;
    case "sayward-village-council": entries = headings(root, "button.m-accordion__trigger"); break;
    case "smithers-town-council": entries = headings(root, "button.m-accordion__trigger"); break;
    case "west-kelowna-city-council": entries = headings(root, "p.tab > a"); break;
    case "sooke-district-council":
      entries = headings(root, "h6").map(entry => ({ ...entry, name: entry.name.replace(/,\s+.+$/, "") })); break;
    case "sechelt-district-council": {
      for (const section of root.querySelectorAll("section.component")) {
        const biography = text(section.structuredText);
        for (const anchor of section.querySelectorAll(".item .inner > a")) {
          const label = text(anchor.querySelector(".info p.heading")?.structuredText ?? "");
          const person = title(label);
          if (person?.role === "Mayor") { entries.push(person); continue; }
          if (!label || !anchor.getAttribute("href")?.startsWith("/our-government/council/")) continue;
          // Profile headings have no title. Require the nearby biography to
          // independently label the same surname as a councillor.
          const last = label.split(/\s+/).at(-1) ?? "";
          const escaped = last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          if (!last || !new RegExp(`\\bCouncillor\\s+${escaped}\\b`, "i").test(biography)) {
            throw new Error("Sechelt profile is not identified as a councillor");
          }
          entries.push({ role: "Councillor", name: label });
        }
      }
      break;
    }
    case "summerland-district-council": {
      const h3 = root.querySelectorAll("h3").map(x => text(x.structuredText));
      const mayors = h3.map(value => /^Mayor:\s*(.+)$/i.exec(value)).filter(Boolean);
      const lists = h3.map(value => /^Councillors:\s*(.+)$/i.exec(value)).filter(Boolean);
      if (mayors.length !== 1 || lists.length !== 1) throw new Error("Missing or ambiguous Summerland council list");
      entries = [{ role: "Mayor", name: mayors[0]![1] }, ...lists[0]![1].replace(/,?\s+and\s+/i, ", ").split(/\s*,\s*/).map(name => ({ role: "Councillor" as const, name }))];
      break;
    }
    case "telkwa-village-council": {
      const sections = root.querySelectorAll("section").filter(section => /^MAYOR AND COUNCIL\s*\|\s*\d{4}\s*[-–]\s*\d{4}/i.test(text(section.structuredText)));
      if (sections.length !== 1) throw new Error("Missing or ambiguous Telkwa current council section");
      currentTerm(text(sections[0].structuredText).slice(0, 50), "Telkwa");
      for (const node of sections[0].querySelectorAll("h1,p.font_8")) {
        if (/^Past Mayors and Council$/i.test(text(node.structuredText))) break;
        const person = title(node.structuredText);
        if (person) entries.push(person);
      }
      break;
    }
    case "trail-city-council": {
      if (!mayorHtml) throw new Error("Trail mayor page is missing");
      entries = [...headings(parse(mayorHtml), "h2.fusion-title-heading"), ...headings(root, "h2.fusion-title-heading")];
      break;
    }
    case "valemount-village-council": {
      const sections = root.querySelectorAll(".et_pb_text_inner");
      for (const section of sections) {
        const label = text(section.querySelector("h2")?.structuredText ?? "");
        const role: Role | undefined = /^Mayor$/i.test(label) ? "Mayor" : /^Councillors$/i.test(label) ? "Councillor" : undefined;
        if (role) entries.push(...section.querySelectorAll("h5").map(node => ({ role, name: text(node.structuredText).replace(/\s*\(Acting Mayor\)$/i, "") })));
      }
      break;
    }
    case "view-royal-town-council": {
      const matches = root.querySelectorAll("main p").map(node => /^The current Mayor of View Royal is Mayor (.+?)\. There are six Councillor positions on Council\. The current Councillors are:\s*(.+?)\.$/i.exec(text(node.structuredText))).filter(Boolean);
      if (matches.length !== 1) throw new Error("Missing or ambiguous View Royal council list");
      entries = [{ role: "Mayor", name: matches[0]![1] }, ...matches[0]![2].replace(/,?\s+and\s+/i, ", ").split(/\s*,\s*/).map(name => ({ role: "Councillor" as const, name }))];
      break;
    }
    case "warfield-village-council":
      entries = root.querySelectorAll(".w-person").map(card => ({ name: text(card.querySelector(".w-person-name")?.structuredText ?? ""), role: text(card.querySelector(".w-person-role")?.structuredText ?? "") as Role })).filter(entry => entry.role === "Mayor" || entry.role === "Councillor"); break;
    case "wells-district-council": {
      const blocks = root.querySelectorAll(".col-sm-7").filter(block => /Mayor & Council\s+\d{4}\s+November to\s+\d{4}/i.test(text(block.structuredText)));
      if (blocks.length !== 1) throw new Error("Missing or ambiguous Wells council section");
      currentTerm(text(blocks[0].structuredText), "Wells");
      let role: Role | undefined;
      for (const node of blocks[0].querySelectorAll("p")) {
        const label = text(node.structuredText);
        if (/^Mayor:?$/i.test(label)) { role = "Mayor"; continue; }
        if (/^Councillors:?$/i.test(label)) { role = "Councillor"; continue; }
        if (role && label.includes(" - ")) entries.push({ role, name: label.split(" - ")[0].trim() });
      }
      break;
    }
    default: throw new Error(`Unknown BC council directory: ${slug}`);
  }
  return output(directory, entries);
}

export async function scrapeSouthBcDirectory(slug: string): Promise<Rep[]> {
  const directory = southBcDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  // Warfield's host drops the connection for the shared long browser UA.
  const { data } = await http.get<string>(directory.url, slug === "warfield-village-council"
    ? { headers: { "User-Agent": "Mozilla/5.0" } } : undefined);
  const mayorHtml = slug === "trail-city-council" ? (await http.get<string>(trailMayorUrl)).data : undefined;
  return parseSouthBcDirectory(slug, data, mayorHtml);
}
