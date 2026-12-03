import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

/** Municipal contact sections verified against current electoral results. */
export const bcLiveRemainingB: Record<string, { district: string; url: string; councillors: number }> = {
  "kimberley-city-council": {
    district: "Kimberley",
    url: "https://www.kimberley.ca/contact/department-directory",
    councillors: 6,
  },
  "okanagan-falls-district-council": {
    // The Regional District identifies this as the municipality's website:
    // https://www.rdos.bc.ca/development-services/planning/application-forms-resources/district-of-okanagan-falls-land-use-application-forms/
    district: "Okanagan Falls",
    url: "https://okanaganfalls.ca/",
    councillors: 4,
  },
  "new-denver-village-council": {
    district: "New Denver",
    url: "https://newdenver.ca/wp-json/wp/v2/pages?slug=mayor-and-council",
    councillors: 4,
  },
};

const newDenverCouncilPage = "https://newdenver.ca/village-business/mayor-and-council/";

export function parseNewDenverCouncilResponse(data: unknown): string {
  if (!Array.isArray(data) || data.length !== 1) throw new Error("Missing or ambiguous New Denver council page");
  const page = data[0] as { status?: unknown; slug?: unknown; link?: unknown; content?: { rendered?: unknown } };
  if (page?.status !== "publish" || page.slug !== "mayor-and-council" || page.link !== newDenverCouncilPage ||
      typeof page.content?.rendered !== "string" || !page.content.rendered.trim()) {
    throw new Error("Unverified New Denver council page response");
  }
  return page.content.rendered;
}

export function parseBcLiveRemainingB(slug: string, html: string): Rep[] {
  const source = bcLiveRemainingB[slug];
  if (!source) throw new Error(`Unknown municipal directory: ${slug}`);
  const page = parse(html);
  let labels: string[];
  if (slug === "kimberley-city-council") {
    const headings = page.querySelectorAll("h3.accordion-title").filter(node =>
      /^Mayor\s*&\s*Council$/i.test(node.structuredText.replace(/\s+/g, " ").trim()));
    if (headings.length !== 1) throw new Error(`Missing or ambiguous ${source.district} council section`);
    const content = headings[0].nextElementSibling;
    if (!content?.classList.contains("accordion-description")) throw new Error(`Missing ${source.district} council details`);
    labels = content.querySelectorAll("strong").map(node => node.structuredText.replace(/\s+/g, " ").trim());
  } else if (slug === "okanagan-falls-district-council") {
    const lists = page.querySelectorAll("ul.council-list").filter(list =>
      list.previousElementSibling?.tagName === "H3" &&
      /^District of Okanagan Falls Council$/i.test(list.previousElementSibling.structuredText.trim()));
    if (lists.length !== 1) throw new Error("Missing or ambiguous Okanagan Falls council section");
    labels = lists[0].querySelectorAll("li").map(row => {
      const office = row.querySelector("strong")?.structuredText.trim() ?? "";
      const full = row.structuredText.replace(/\s+/g, " ").trim();
      if (!/^(Mayor|Councillor)$/i.test(office) || !full.startsWith(office + " ")) throw new Error("Unrecognized Okanagan Falls council member");
      return `${full.slice(office.length).trim()}, ${office}`;
    });
  } else if (slug === "new-denver-village-council") {
    // The published page presents current individual profiles first and a
    // separate council photo afterwards. Stop at the next section so later
    // former-member profiles can never fill an incomplete current roster.
    labels = [];
    for (const heading of page.querySelectorAll(":scope > h2, :scope > h3, :scope > h4")) {
      if (heading.tagName !== "H4") break;
      const match = /^(Mayor|Councillor)\s+(.+)$/i.exec(heading.structuredText.replace(/\s+/g, " ").trim());
      if (!match) break;
      if (!labels.length && !/^Mayor$/i.test(match[1])) throw new Error("New Denver mayor profile is missing");
      labels.push(`${match[2]}, ${match[1]}`);
    }
  } else {
    throw new Error(`Unknown municipal directory parser: ${slug}`);
  }
  const members: Rep[] = [];
  for (const label of labels) {
    const match = /^(.+?),\s*(Mayor|Councillor)$/i.exec(label);
    if (!match) continue;
    const name = match[1].trim();
    const elected_office = /^Mayor$/i.test(match[2]) ? "Mayor" : "Councillor";
    if (!/\s/.test(name) || /\b(?:vacant|vacancy)\b/i.test(name)) throw new Error(`Invalid ${source.district} council member`);
    members.push(normalizeRepHonorifics({
      name, first_name: "", last_name: "", elected_office, district_name: source.district,
      province: "British Columbia", gov_level: "municipal", party_name: "", email: "", offices: [],
      quick_links: [{ title: "Official Website", url: slug === "new-denver-village-council" ? newDenverCouncilPage : source.url }],
    }));
  }
  const names = new Set(members.map(member => member.name.normalize("NFC").toLowerCase()));
  if (members.length !== source.councillors + 1 || names.size !== members.length ||
      members.filter(member => member.elected_office === "Mayor").length !== 1 ||
      members.filter(member => member.elected_office === "Councillor").length !== source.councillors) {
    throw new Error(`Incomplete or ambiguous ${source.district} council directory`);
  }
  return members;
}

export async function scrapeBcLiveRemainingB(slug: string): Promise<Rep[]> {
  const source = bcLiveRemainingB[slug];
  if (!source) throw new Error(`Unknown municipal directory: ${slug}`);
  const { data } = await http.get<unknown>(source.url);
  if (slug === "new-denver-village-council") return parseBcLiveRemainingB(slug, parseNewDenverCouncilResponse(data));
  if (typeof data !== "string") throw new Error(`Unexpected ${source.district} directory response`);
  return parseBcLiveRemainingB(slug, data);
}
