import { http } from "../http";
import { parse } from "node-html-parser";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";
import { parseBcLiveDirectoryPage, type BcLiveDirectory } from "./bcLiveDirectory";
import { isCurrentBcCouncilTerm } from "./bcTerm";

/** Current council directory sections checked against the 2026 election and municipal records. */
export const bcLiveAHDirectories: Record<string, BcLiveDirectory> = {
  "anmore-village-council": { district: "Anmore", url: "https://anmore.com/village-hall/mayor-council/", selector: "", councillorSeats: 4 },
  "bowen-island-island-municipality-council": { district: "Bowen Island", url: "https://bowenislandmunicipality.ca/our-government/council/", selector: ".entry-content > ul.wp-block-list > li", councillorSeats: 6 },
  "central-saanich-district-council": { district: "Central Saanich", url: "https://www.centralsaanich.ca/municipal-hall/mayor-council", selector: "button.accordion__trigger", councillorSeats: 6 },
  "campbell-river-city-council": { district: "Campbell River", url: "https://www.campbellriver.ca/government/city-council", selector: "", councillorSeats: 6 },
  "chetwynd-district-council": { district: "Chetwynd", url: "https://www.gochetwynd.com/municipal-office/mayor-and-council/", selector: ".fl-rich-text > ul > li", councillorSeats: 6 },
  "colwood-city-council": { district: "Colwood", url: "https://www.colwood.ca/local-government/mayor-council/council-profiles", selector: ".views-row h2.field-content", councillorSeats: 6 },
  "clearwater-district-council": { district: "Clearwater", url: "https://districtofclearwater.civicweb.net/portal/members.aspx?id=10", selector: "", councillorSeats: 6 },
  "courtenay-city-council": { district: "Courtenay", url: "https://www.courtenay.ca/city-hall/mayor-and-council", selector: "", councillorSeats: 6 },
  "cranbrook-city-council": { district: "Cranbrook", url: "https://cranbrook.ca/our-city/mayor-and-council/meet-our-councillors/", selector: "", councillorSeats: 6 },
  "daajing-giids-village-council": { district: "Daajing Giids", url: "https://daajinggiids.ca/contact/", selector: "", councillorSeats: 4 },
  "duncan-city-council": { district: "Duncan", url: "https://duncan.ca/city-hall/mayor-council/", selector: "h4", councillorSeats: 6 },
  "enderby-city-council": { district: "Enderby", url: "https://www.cityofenderby.com/mayor-council/mayor-and-council/", selector: ".wp-block-media-text__content > p > strong", councillorSeats: 6 },
  "esquimalt-township-council": { district: "Esquimalt", url: "https://esquimalt.ca.legistar.com/DepartmentDetail.aspx?GUID=D178B520-D2B9-4451-BA1F-AC46E1968801&ID=63&Mode=MainBody", selector: "", councillorSeats: 6 },
  "fernie-city-council": { district: "Fernie", url: "https://www.fernie.ca/EN/meta/contact-us/staff-directory.html", selector: "", councillorSeats: 6 },
  "gibsons-town-council": { district: "Gibsons", url: "https://gibsons.ca/town-hall/mayor-council/", selector: "h4.panel-title", councillorSeats: 4 },
  "comox-town-council": { district: "Comox", url: "https://www.comox.ca/towncouncil", selector: "button.m-accordion__trigger", councillorSeats: 6 },
  "fort-st-james-district-council": { district: "Fort St. James", url: "https://www.fortstjames.ca/government/mayor-council", selector: "button.m-accordion__trigger", councillorSeats: 4 },
  "harrison-hot-springs-village-council": { district: "Harrison Hot Springs", url: "https://www.harrisonhotsprings.ca/village-office/mayor-council", selector: "button.m-accordion__trigger", councillorSeats: 4 },
  "highlands-district-council": { district: "Highlands", url: "https://www.highlands.ca/mayor-council", selector: "button.accordion__trigger", councillorSeats: 6 },
  "cumberland-village-council": { district: "Cumberland", url: "https://cumberland.ca/council/", selector: ".text-content > ul > li > a", councillorSeats: 4 },
  "golden-town-council": { district: "Golden", url: "https://www.golden.ca/town-hall/town-council", selector: "", councillorSeats: 6 },
  "granisle-village-council": { district: "Granisle", url: "https://villageofgranisle.ca/contact/", selector: "", councillorSeats: 4 },
  "greenwood-city-council": { district: "Greenwood", url: "https://www.greenwoodcity.com/government/mayor-council/", selector: "", councillorSeats: 4 },
};

type Entry = { name: string; role: "Mayor" | "Councillor" };

function bcCalendarDay(date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date);
  const number = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return number("year") * 10000 + number("month") * 100 + number("day");
}

function legistarDay(value: string): number | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const month = +match[1], day = +match[2], year = +match[3];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  return year * 10000 + month * 100 + day;
}

function formatEntries(directory: BcLiveDirectory, entries: Entry[]): Rep[] {
  if (entries.length !== directory.councillorSeats + 1 ||
      entries.filter(entry => entry.role === "Mayor").length !== 1 ||
      entries.filter(entry => entry.role === "Councillor").length !== directory.councillorSeats ||
      entries.some(entry => !entry.name || /\bvacan(?:cy|t)\b/i.test(entry.name)) ||
      new Set(entries.map(entry => entry.name.normalize("NFC").toLowerCase())).size !== entries.length) {
    throw new Error(`Incomplete or ambiguous current council directory for ${directory.district}`);
  }
  return entries.map(entry => normalizeRepHonorifics({
    name: entry.name, first_name: "", last_name: "", elected_office: entry.role,
    district_name: directory.district, province: "British Columbia", gov_level: "municipal", party_name: "",
    email: "", offices: [], quick_links: [{ title: "Official Website", url: directory.url }],
  }));
}

function structuredEntries(slug: string, html: string): Entry[] {
  const root = parse(html);
  if (slug === "esquimalt-township-council") {
    const body = root.querySelector("#ctl00_ContentPlaceHolder1_lstName_Input")?.getAttribute("value");
    const grid = root.querySelector("#ctl00_ContentPlaceHolder1_gridPeople");
    if (body !== "Council" || grid?.getAttribute("Term") !== "Current" || grid.getAttribute("Count") !== "7") {
      throw new Error("Esquimalt current council grid missing or incomplete");
    }
    const today = bcCalendarDay();
    return grid.querySelectorAll("tr.rgRow,tr.rgAltRow").map(row => {
      const cells = row.querySelectorAll("td");
      const name = cells[0]?.structuredText.trim() ?? "";
      const role = cells[1]?.structuredText.trim();
      const start = legistarDay(cells[2]?.structuredText.trim() ?? "");
      const end = legistarDay(cells[3]?.structuredText.trim() ?? "");
      if ((role !== "Mayor" && role !== "Councillor") || !start || !end || today < start || today > end) {
        throw new Error("Esquimalt member role or current term unverified");
      }
      return { name, role };
    });
  }
  if (slug === "anmore-village-council") {
    const heading = root.querySelectorAll("h4").map(node => node.structuredText.trim()).find(text => /serve the Village of Anmore during the/i.test(text));
    const term = heading && /(\d{4})\s*[-–]\s*(\d{4})/.exec(heading);
    if (!term || !isCurrentBcCouncilTerm(Number(term[1]), Number(term[2]))) throw new Error("Anmore council term expired or unverified");
    return root.querySelectorAll(".fusion-column-wrapper").map(card => {
      const texts = card.querySelectorAll(":scope > div.fusion-text > p").map(node => node.structuredText.trim());
      const role = texts[1];
      return role === "Mayor" || role === "Councillor" ? { name: texts[0], role } : null;
    }).filter((entry): entry is Entry => entry !== null);
  }
  if (slug === "campbell-river-city-council") {
    const nodes = root.querySelectorAll(".node__content h2,.node__content h3");
    let role: Entry["role"] | undefined;
    const entries: Entry[] = [];
    for (const node of nodes) {
      const label = node.structuredText.trim();
      if (node.tagName === "H2") role = label === "Mayor" ? "Mayor" : label === "Councillors" ? "Councillor" : undefined;
      else if (role) {
        const card = node.parentNode;
        const alt = card?.querySelector("img")?.getAttribute("alt")?.normalize("NFC").toLowerCase() ?? "";
        const bio = card?.querySelector("p")?.structuredText ?? "";
        if (!label || !alt.includes(label.normalize("NFC").toLowerCase()) || !/\bElected(?: Mayor)?:/i.test(bio)) {
          throw new Error("Campbell River council profile is missing or ambiguous");
        }
        entries.push({ name: label, role });
      }
    }
    return entries;
  }
  if (slug === "courtenay-city-council") {
    const cards = root.querySelectorAll(".view-id-councillors_list_view .views-row");
    const entries: Entry[] = cards.map(card => {
      const name = card.querySelector("h3.field-content")?.structuredText.trim() ?? "";
      const role = card.querySelector(".views-field-field-position .field-content")?.structuredText.trim();
      if (role !== "Mayor" && role !== "Councillor") throw new Error("Courtenay member role is missing");
      return { name, role };
    });
    // The site publishes two contact cards for the same mayor. Only this exact
    // duplicate is permitted; duplicate councillors remain ambiguous.
    const mayors = entries.filter(entry => entry.role === "Mayor");
    if (mayors.length === 2 && mayors[0].name === mayors[1].name) entries.splice(entries.indexOf(mayors[1]), 1);
    return entries;
  }
  if (slug === "daajing-giids-village-council") {
    return root.querySelectorAll("span.pagelayer-list-item").map(node => {
      const match = /^(Mayor|Councillor)\s*[-–]\s*(.+)$/i.exec(node.structuredText.trim());
      return match ? { name: match[2].trim(), role: /^mayor$/i.test(match[1]) ? "Mayor" as const : "Councillor" as const } : null;
    }).filter((entry): entry is Entry => entry !== null);
  }
  if (slug === "fernie-city-council") {
    let inCouncil = false;
    let sections = 0;
    const entries: Entry[] = [];
    for (const row of root.querySelectorAll("tr")) {
      const heading = row.querySelector("th.title")?.structuredText.trim();
      if (heading) { inCouncil = heading === "Council Members"; if (inCouncil) sections++; continue; }
      if (!inCouncil) continue;
      const name = row.querySelector("td.staff-name")?.structuredText.trim() ?? "";
      const role = row.querySelector("td.staff-title")?.structuredText.trim();
      if (role !== "Mayor" && role !== "Councillor") throw new Error("Fernie council member role is missing");
      entries.push({ name, role });
    }
    if (sections !== 1) throw new Error("Fernie council section missing or ambiguous");
    return entries;
  }
  if (slug === "clearwater-district-council") {
    return root.querySelectorAll(".list-content .item-template").map(card => {
      const name = card.querySelector("h2.member-name")?.structuredText.trim() ?? "";
      const role = card.querySelector('span[id$="_Title"]')?.structuredText.trim();
      if (role !== "Mayor" && role !== "Councillor") throw new Error("Clearwater member role is missing");
      const repeatedName = card.querySelector('span[id$="_UserName"]')?.structuredText.trim();
      if (repeatedName !== name) throw new Error("Clearwater member names disagree");
      return { name, role };
    });
  }
  if (slug === "golden-town-council") {
    const sections = root.querySelectorAll(".field--name-field-content").filter(section => /Golden.s Council for the term/i.test(section.structuredText));
    if (sections.length !== 1) throw new Error("Golden council term section missing");
    const term = /term\s+(\d{4})\s*[-–]\s*(\d{4})/i.exec(sections[0].structuredText);
    if (!term || !isCurrentBcCouncilTerm(Number(term[1]), Number(term[2]))) throw new Error("Golden council term expired or unverified");
    let role: Entry["role"] | undefined;
    const entries: Entry[] = [];
    for (const node of sections[0].querySelectorAll("h3,h4,table")) {
      if (node.tagName === "H3" || node.tagName === "H4") {
        const label = node.structuredText.trim();
        role = label === "Mayor" ? "Mayor" : label === "Councillors" ? "Councillor" : undefined;
      } else {
        if (!role) throw new Error("Golden council table has no verified role");
        for (const row of node.querySelectorAll("tr")) entries.push({ name: row.querySelector("td strong")?.structuredText.trim() ?? "", role });
      }
    }
    return entries;
  }
  if (slug === "granisle-village-council") {
    const blocks = root.querySelectorAll("div.content-column.content-right-sm").filter(node => /^Mayor & Council$/i.test(node.querySelector("h2")?.structuredText.trim() ?? ""));
    if (blocks.length !== 1) throw new Error("Granisle council contact section missing");
    const content = blocks[0].querySelector("p")?.structuredText ?? "";
    return [...content.matchAll(/(Mayor|Councillor)\s+([^\n]+?)\s+[l|]\s+[^\s]+@[^\s]+/gi)]
      .map(match => ({ name: match[2].trim(), role: /^mayor$/i.test(match[1]) ? "Mayor" : "Councillor" }));
  }
  if (slug === "greenwood-city-council") {
    const blocks = root.querySelectorAll("main .component-main.listing_basic-grid");
    if (blocks.length !== 2 || blocks[0].querySelector(".info > p.heading")?.structuredText.trim() !== "Mayor" ||
        blocks[1].parentNode?.querySelector(".component-introduction .heading")?.structuredText.trim() !== "Council Members") {
      throw new Error("Greenwood council sections missing or ambiguous");
    }
    const mayor = blocks[0].querySelector(".info > p.secondary-heading")?.structuredText.trim() ?? "";
    const councillors = blocks[1].querySelectorAll(".item").map(card => {
      const name = card.querySelector(".info > p.heading")?.structuredText.trim() ?? "";
      const parts = name.toLowerCase().split(/\s+/);
      const bio = card.querySelector(".info .text")?.structuredText.toLowerCase() ?? "";
      if (parts.length < 2 || !card.querySelector("img") || !parts.every(part => bio.includes(part))) {
        throw new Error("Greenwood council profile is missing or ambiguous");
      }
      return { name, role: "Councillor" as const };
    });
    return [{ name: mayor, role: "Mayor" }, ...councillors];
  }
  throw new Error(`Unknown structured BC directory: ${slug}`);
}

/** Cranbrook publishes the mayor and councillors on separate current pages. */
export function parseCranbrookCouncil(mayorHtml: string, councillorsHtml: string): Rep[] {
  const directory = bcLiveAHDirectories["cranbrook-city-council"];
  const mayorMatches = parse(mayorHtml).querySelectorAll(".blog-content p > strong")
    .map(node => /^Mayor\s+(.+)$/i.exec(node.structuredText.trim())).filter(Boolean);
  if (mayorMatches.length !== 1) throw new Error("Cranbrook mayor profile missing or ambiguous");
  const links = parse(councillorsHtml).querySelectorAll('.blog-content table a[href*="/meet-our-councillors/"]');
  const councillors = links.map(link => link.structuredText.trim()).filter(Boolean);
  return formatEntries(directory, [{ name: mayorMatches[0]![1], role: "Mayor" },
    ...councillors.map(name => ({ name, role: "Councillor" as const }))]);
}

export function parseBcLiveAHDirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveAHDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  if (!directory.selector) return formatEntries(directory, structuredEntries(slug, html));
  // The official Colwood profile currently spells one label "Counillor".
  const fixedHtml = slug === "colwood-city-council" ? html.replace(/\bCounillor(?=\s)/gi, "Councillor")
    : slug === "bowen-island-island-municipality-council" ? html.replace(/\b(Mayor|Councillor) and Islands Trustee\s+/gi, "$1 ")
    : html;
  const reps = parseBcLiveDirectoryPage(directory, fixedHtml);
  // Comox prefixes some names with an academic title. Do not treat that as a
  // given name when matching the same person to their existing record.
  return reps.map(rep => {
    const name = rep.name.replace(/^Dr\.\s+/i, "");
    return name === rep.name ? rep : normalizeRepHonorifics({ ...rep, name, first_name: "", last_name: "" });
  });
}

export async function scrapeBcLiveAHDirectory(slug: string): Promise<Rep[]> {
  const directory = bcLiveAHDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  // Granisle's server drops the shared browser-style UA but accepts a short
  // standard Mozilla UA. Use that host-specific setting without changing others.
  const { data } = await http.get<string>(directory.url, slug === "granisle-village-council"
    ? { headers: { "User-Agent": "Mozilla/5.0" } } : undefined);
  if (slug === "cranbrook-city-council") {
    const mayor = await http.get<string>("https://cranbrook.ca/our-city/mayor-and-council/meet-our-mayor");
    return parseCranbrookCouncil(mayor.data, data);
  }
  return parseBcLiveAHDirectory(slug, data);
}
