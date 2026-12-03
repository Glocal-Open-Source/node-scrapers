import { parse, type HTMLElement } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";
import { isCurrentBcCouncilTerm } from "./bcTerm";
import { parseBcLiveDirectoryPage } from "./bcLiveDirectory";

type Role = "Mayor" | "Councillor" | "Water Councillor";
type Entry = { name: string; role: Role };
type Source = { district: string; url: string; councillorSeats: number; waterSeats?: number; api?: string };

/** Current council pages checked against the 2026 municipal results. */
export const bcLiveCentralDirectories: Record<string, Source> = {
  "kaslo-village-council": { district: "Kaslo", url: "https://kaslo.ca/p/council", councillorSeats: 4 },
  "kent-district-council": { district: "Kent", url: "https://www.kentbc.ca/district-hall/mayor-and-council/council-members/", councillorSeats: 4 },
  "kitimat-district-council": { district: "Kitimat", url: "https://www.kitimat.ca/municipal-office/mayor-and-council", api: "https://api.kitimat.ca/public/webpage/path/detailed/%2Fmunicipal-office%2Fmayor-and-council", councillorSeats: 6 },
  "ladysmith-town-council": { district: "Ladysmith", url: "https://www.ladysmith.ca/", councillorSeats: 6 },
  "lantzville-district-council": { district: "Lantzville", url: "https://www.lantzville.ca/cms.asp?wpID=465", councillorSeats: 4 },
  "langford-city-council": { district: "Langford", url: "https://langford.ca/city-hall/council-committees/mayor-council/", councillorSeats: 6 },
  "lillooet-district-council": { district: "Lillooet", url: "https://lillooet.civicweb.net/portal/members.aspx?id=27", councillorSeats: 4 },
  "lytton-village-council": { district: "Lytton", url: "https://www.lytton.ca/local-government/mayor-council/meet-mayor-council", councillorSeats: 4 },
  "metchosin-district-council": { district: "Metchosin", url: "https://www.metchosin.ca/contact-us-0", councillorSeats: 4 },
  "nelson-city-council": { district: "Nelson", url: "https://www.nelson.ca/FormCenter/Contact-Mayor-and-Council-4", councillorSeats: 6 },
  "north-vancouver-district-council": { district: "North Vancouver", url: "https://www.dnv.org/government-administration/mayor-and-councillors", api: "https://simplicity-api.dnv.org/public/webpage/path/detailed/%2Fgovernment-administration%2Fmayor-and-councillors", councillorSeats: 6 },
  "north-saanich-district-council": { district: "North Saanich", url: "https://www.northsaanich.ca/local-government/mayor-council/contact-mayor-council", councillorSeats: 6 },
  "northern-rockies-regional-municipality-council": { district: "Northern Rockies", url: "https://nr.civicweb.net/portal/members.aspx?id=8", councillorSeats: 6 },
  "oliver-town-council": { district: "Oliver", url: "https://www.oliver.ca/town-hall/mayor-council", councillorSeats: 4, waterSeats: 2 },
  "osoyoos-town-council": { district: "Osoyoos", url: "https://www.osoyoos.ca/contact-us/contact-directory", councillorSeats: 4, waterSeats: 2 },
  "penticton-city-council": { district: "Penticton", url: "https://www.penticton.ca/city-hall/city-council/meet-your-city-council", councillorSeats: 6 },
  "port-alberni-city-council": { district: "Port Alberni", url: "https://www.portalberni.ca/meet-your-council", councillorSeats: 6 },
  "port-hardy-district-council": { district: "Port Hardy", url: "https://porthardy.ca/municipal-hall/our-council/current-council-members-bios/", councillorSeats: 6 },
  "port-mcneill-town-council": { district: "Port McNeill", url: "https://portmcneill.ca/town-hall/council/", councillorSeats: 4 },
  "pouce-coupe-village-council": { district: "Pouce Coupe", url: "https://poucecoupe.ca/government/administration/mayor-council-2/", councillorSeats: 4 },
  "powell-river-city-council": { district: "Powell River", url: "https://powellriver.civicweb.net/portal/members.aspx?id=51", councillorSeats: 6 },
  "princeton-town-council": { district: "Princeton", url: "https://princeton.civicweb.net/portal/members.aspx?id=10", councillorSeats: 4 },
  "revelstoke-city-council": { district: "Revelstoke", url: "https://revelstoke.civicweb.net/portal/members.aspx?id=8", councillorSeats: 6 },
  "rossland-city-council": { district: "Rossland", url: "https://rossland.civicweb.net/portal/members.aspx?id=17", councillorSeats: 6 },
};

function text(node: HTMLElement | undefined | null): string {
  return node?.structuredText.replace(/\s+/g, " ").trim() ?? "";
}
function labelled(value: string): Entry | null {
  const m = /^(Mayor|Councillor|Water Councillor)\s+(.+)$/i.exec(value.trim());
  return m ? { role: /^mayor$/i.test(m[1]) ? "Mayor" : /^water councillor$/i.test(m[1]) ? "Water Councillor" : "Councillor", name: m[2].trim() } : null;
}
function role(value: string): Role | null {
  return /^mayor$/i.test(value) ? "Mayor" : /^councillor$/i.test(value) ? "Councillor" : null;
}
function requireTerm(value: string, city: string): void {
  const term = /(20\d{2})\s*(?:-|–|to)\s*(20\d{2})/i.exec(value);
  if (!term || !isCurrentBcCouncilTerm(Number(term[1]), Number(term[2]))) {
    throw new Error(`Missing or expired ${city} council term`);
  }
}
function build(directory: Source, entries: Entry[]): Rep[] {
  const names = entries.map(e => e.name.normalize("NFC").toLowerCase());
  if (entries.length !== directory.councillorSeats + (directory.waterSeats ?? 0) + 1 || new Set(names).size !== entries.length ||
      entries.filter(e => e.role === "Mayor").length !== 1 || entries.filter(e => e.role === "Councillor").length !== directory.councillorSeats ||
      entries.filter(e => e.role === "Water Councillor").length !== (directory.waterSeats ?? 0) ||
      names.some(name => !name.trim() || /\bvacan(?:t|cy)\b/.test(name))) throw new Error(`Incomplete or ambiguous ${directory.district} council`);
  return entries.map(e => normalizeRepHonorifics({
    name: e.name, first_name: "", last_name: "", elected_office: e.role, district_name: directory.district,
    province: "British Columbia", gov_level: "municipal", party_name: "", email: "", offices: [],
    quick_links: [{ title: "Official Website", url: directory.url }],
  }));
}

export function parseBcLiveCentralDirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveCentralDirectories[slug];
  if (!directory) throw new Error(`Unknown council directory: ${slug}`);
  if (slug === "metchosin-district-council" || slug === "port-mcneill-town-council" || slug === "kent-district-council" || slug === "nelson-city-council") {
    const selector = slug.startsWith("metchosin") ? 'td > a[href*="/council/council-members/"]' : slug.startsWith("kent") ? "p.tab > a.nav-link" : slug.startsWith("nelson") ? "#section4 ol > li > a" : ".column-content > .title";
    return parseBcLiveDirectoryPage({ ...directory, selector }, html);
  }
  const page = parse(html);
  const entries: Entry[] = [];
  const add = (name: string, office: Role | null) => {
    if (!name || !office) throw new Error(`Unrecognized ${directory.district} member`);
    entries.push({ name: name.trim(), role: office });
  };
  if (slug.startsWith("kaslo-")) {
    const article = page.querySelector("article.articlePost");
    const mayors = article?.querySelectorAll("h2").map(text).filter(t => /^Mayor\s*[-–]\s*/i.test(t)) ?? [];
    const councilHeadings = article?.querySelectorAll("h2").filter(h => text(h) === "Councillors") ?? [];
    if (mayors.length !== 1 || councilHeadings.length !== 1) throw new Error("Kaslo sections missing");
    add(mayors[0].replace(/^Mayor\s*[-–]\s*/i, ""), "Mayor");
    let sibling = councilHeadings[0].nextElementSibling;
    while (sibling && !/^(H2|HR)$/i.test(sibling.tagName)) {
      if (sibling.tagName === "TABLE") for (const h of sibling.querySelectorAll("h3")) if (text(h)) add(text(h), "Councillor");
      sibling = sibling.nextElementSibling;
    }
  } else if (slug.startsWith("ladysmith-")) {
    const mayors = page.querySelectorAll(".mayor-council .mayor-row .mayor-image .sfContentBlock");
    if (mayors.length !== 1 || text(mayors[0].querySelector("p")) !== "Mayor") throw new Error("Ladysmith mayor card missing");
    add(text(mayors[0].querySelector("h3")), "Mayor");
    for (const card of page.querySelectorAll(".mayor-council .council-row li")) {
      add(text(card.querySelector("h3")), role(text(card.querySelector("p"))));
    }
  } else if (slug.startsWith("langford-")) {
    for (const card of page.querySelectorAll(".bio-content")) {
      const label = text(card.querySelector(".bio-position"));
      add(text(card.querySelector(".bio-title")), label === "Council Member" ? "Councillor" : role(label));
    }
  } else if (slug.startsWith("lantzville-")) {
    const candidates = page.querySelectorAll("div").filter(n => /^(Mayor|Councillor)$/i.test(text(n)));
    for (const label of candidates) {
      const children = label.parentNode?.querySelectorAll(":scope > div") ?? [];
      if (children[0] !== label || !children[1]) throw new Error("Lantzville member card is ambiguous");
      add(text(children[1]), role(text(label)));
    }
    const terms = page.querySelectorAll("div").map(text).filter(t => /^Meet Your 20\d{2}[-–]20\d{2} Council$/i.test(t));
    if (terms.length !== 1) throw new Error("Lantzville term missing");
    requireTerm(terms[0], directory.district);
  } else if (slug.startsWith("lytton-")) {
    for (const card of page.querySelectorAll(".image-text__text > .field__item")) {
      const office = role(text(card.querySelector("h2")));
      if (!office) continue;
      const name = card.querySelector("p")?.structuredText.split(/\n/)[0].trim() ?? "";
      add(name, office);
    }
  } else if (slug.startsWith("oliver-")) {
    for (const button of page.querySelectorAll("button.m-accordion__trigger")) {
      const entry = labelled(text(button));
      if (!entry) throw new Error("Invalid Oliver council contact");
      entries.push(entry);
    }
  } else if (slug.startsWith("osoyoos-")) {
    const groups = page.querySelectorAll(".view-grouping").filter(g => /^Mayor\s*&\s*Council$/i.test(text(g.querySelector(".view-grouping-header"))));
    if (groups.length !== 1) throw new Error("Osoyoos council directory missing or ambiguous");
    for (const cell of groups[0].querySelectorAll("td.views-field-title")) {
      const label = text(cell);
      const entry = labelled(label); if (!entry) throw new Error("Invalid Osoyoos council contact"); entries.push(entry);
    }
  } else if (slug.startsWith("penticton-")) {
    requireTerm(text(page.querySelector("article .field--name-body")), directory.district);
    for (const heading of page.querySelectorAll("main .views-field-title h3")) {
      const card = heading.parentNode?.parentNode;
      add(text(heading), role(text(card?.querySelector?.(".views-field-field-title"))));
    }
  } else if (slug.startsWith("north-saanich-")) {
    for (const card of page.querySelectorAll(".list-item__content")) {
      add(text(card.querySelector("h3.list-item__title")), role(text(card.querySelector(".field--name-field-position"))));
    }
  } else if (slug.startsWith("port-alberni-")) {
    const content = page.querySelector("article .field-name-body");
    if (!content) throw new Error("Port Alberni directory missing");
    requireTerm(text(content), directory.district);
    let current: Role | null = null;
    for (const row of content.querySelectorAll("table tr")) {
      const labels = row.querySelectorAll("td > strong");
      if (labels.length && /^MAYOR$/i.test(text(labels[0]))) { current = "Mayor"; continue; }
      if (labels.length && /^COUNCILLORS$/i.test(text(labels[0]))) { current = "Councillor"; continue; }
      const name = text(row.querySelector("td > p > strong"));
      if (name) add(name, current);
    }
  } else if (slug.startsWith("port-hardy-")) {
    for (const card of page.querySelectorAll(".member-top")) {
      const heads = card.querySelectorAll("h4").map(text);
      if (heads.length !== 2) throw new Error("Port Hardy member card ambiguous");
      add(heads[1], role(heads[0]));
    }
  } else if (slug.startsWith("pouce-coupe-")) {
    for (const h of page.querySelectorAll("h2.fl-module-heading")) {
      const label = text(h), entry = labelled(label);
      if (entry) entries.push(entry);
      // The official card for Brianna Carriere omits her title, but its own
      // biography explicitly identifies her as elected to Village Council.
      else if (/\s/.test(label) && /\belected to Village Council\b/i.test(text(h.parentNode as HTMLElement)) &&
        h.parentNode?.querySelector?.('a[href^="mailto:"]')) add(label, "Councillor");
    }
  } else if (["revelstoke-", "northern-rockies-", "powell-river-", "lillooet-", "princeton-", "rossland-"].some(prefix => slug.startsWith(prefix))) {
    for (const card of page.querySelectorAll(".item-template")) {
      const name = text(card.querySelector("h2.member-name"));
      const label = text(card.querySelector('span[id$="_Title"]'));
      const office = /^Regional Councillor$/i.test(label) ? "Councillor" : role(label);
      // Some meeting lists also contain municipal staff; only officials in
      // the mayor or councillor offices belong in this roster.
      if (!office) continue;
      const term = text(card.querySelector('span[id$="_Term"]'));
      const years = [...term.matchAll(/20\d{2}/g)].map(m => Number(m[0]));
      if (slug.startsWith("revelstoke-") && (years.length !== 2 || !isCurrentBcCouncilTerm(years[0], years[1]))) throw new Error("Expired Revelstoke member term");
      add(name, office);
    }
  }
  return build(directory, entries);
}

type RichNode = { type?: string; text?: string; content?: RichNode[]; marks?: Array<{ type?: string; attrs?: { href?: string } }> };
type CmsComponent = { type?: string; label?: string; contacts?: Array<{ contact?: { name?: string; role?: string } }>; richtext?: RichNode };
type CmsPage = { webpage?: { path?: string }; model?: { fields?: Array<{ name?: string; values?: Array<{ value?: CmsComponent[] }> }> } };
function richText(node: RichNode): string {
  return (node.text ?? "") + (node.content ?? []).map(richText).join("");
}
function richLinks(node: RichNode): string[] {
  return [...(node.marks ?? []).filter(m => m.type === "link").map(m => m.attrs?.href ?? ""), ...(node.content ?? []).flatMap(richLinks)];
}

/** Data consumed by the official council pages' public CMS frontend. */
export function parseBcLiveCentralApi(slug: string, data: CmsPage): Rep[] {
  const source = bcLiveCentralDirectories[slug];
  if (!source?.api || data.webpage?.path !== new URL(source.url).pathname) throw new Error(`Wrong council CMS page for ${slug}`);
  const components = data.model?.fields?.filter(f => f.name === "body").flatMap(f => f.values ?? []).flatMap(v => v.value ?? []) ?? [];
  if (slug.startsWith("kitimat-")) {
    const groups = components.filter(c => c.type === "component.contact-group" && c.label === "Council");
    if (groups.length !== 1) throw new Error("Kitimat council contact group missing or ambiguous");
    const members: Entry[] = [];
    for (const item of groups[0].contacts ?? []) {
      const name = item.contact?.name?.trim() ?? "", office = role(item.contact?.role ?? "");
      // The same group includes a general municipal-office contact.
      if (!office) continue;
      if (!name) throw new Error("Invalid Kitimat council contact");
      members.push({ name, role: office });
    }
    return build(source, members);
  }
  const tables = components.filter(c => c.type === "component.rich-text").flatMap(c => c.richtext?.content ?? []).filter(n => n.type === "table");
  const parsed = tables.map(table => (table.content ?? []).filter(r => r.type === "tableRow").map(row => {
    const cell = row.content?.[0];
    if (!cell || cell.type !== "tableCell") return null;
    const name = richText(cell).trim(), links = richLinks(cell);
    if (links.length !== 1) return null;
    const href = links[0];
    if (/\/mayor-[^/]+$/i.test(href) && /^Mayor\s+/i.test(name)) return { name: name.replace(/^Mayor\s+/i, ""), role: "Mayor" as const };
    if (/\/councillor-[^/]+$/i.test(href) && name) return { name: name.replace(/^Councillor\s+/i, ""), role: "Councillor" as const };
    return null;
  }).filter((e): e is NonNullable<typeof e> => e !== null)).filter(entries => entries.some(e => e.role === "Mayor"));
  if (parsed.length !== 1) throw new Error("North Vancouver council table missing or ambiguous");
  return build(source, parsed[0]);
}

export async function scrapeBcLiveCentralDirectory(slug: string): Promise<Rep[]> {
  const source = bcLiveCentralDirectories[slug];
  if (!source) throw new Error(`Unknown council directory: ${slug}`);
  if (source.api) {
    const { data } = await http.get<CmsPage>(source.api);
    return parseBcLiveCentralApi(slug, data);
  }
  const { data } = await http.get<string>(source.url);
  return parseBcLiveCentralDirectory(slug, data);
}
