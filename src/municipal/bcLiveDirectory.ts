import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

export interface BcLiveDirectory {
  district: string;
  url: string;
  selector: string;
  councillorSeats: number;
}

/**
 * These selectors were checked against each municipality's current council
 * directory. The seat count validates the selected section on every fetch.
 */
export const bcLiveDirectories: Record<string, BcLiveDirectory> = {
  "burns-lake-village-council": {
    district: "Burns Lake",
    url: "https://www.burnslake.ca/local-government/mayor-council",
    selector: ".field--name-body h2",
    councillorSeats: 4,
  },
  "coldstream-district-council": {
    district: "Coldstream",
    url: "https://www.coldstream.ca/mayor-council",
    selector: "td > h4",
    councillorSeats: 6,
  },
  "coquitlam-city-council": {
    district: "Coquitlam",
    url: "https://coquitlam.ca/619/City-Council",
    selector: ".fr-view > h2",
    councillorSeats: 8,
  },
  "creston-town-council": {
    district: "Creston",
    url: "https://www.creston.ca/our-council",
    selector: ".field__item > h2",
    councillorSeats: 6,
  },
  "dawson-creek-city-council": {
    district: "Dawson Creek",
    url: "https://www.dawsoncreek.ca/our-government/council/councillors/",
    selector: ".base-text h3",
    councillorSeats: 6,
  },
  "fort-st-john-city-council": {
    district: "Fort St. John",
    url: "https://www.fortstjohn.ca/local-government/council",
    selector: ".accordion__heading",
    councillorSeats: 6,
  },
  "invermere-district-council": {
    district: "Invermere",
    url: "https://invermere.net/local-government/meet-your-council/",
    selector: "h2.vc_custom_heading",
    councillorSeats: 4,
  },
  "mission-city-council": {
    district: "Mission",
    url: "https://www.mission.ca/council-government/mayor-council",
    selector: "h3.list-item__title",
    councillorSeats: 6,
  },
  "parksville-city-council": {
    district: "Parksville",
    url: "https://www.parksville.ca/members-of-council",
    selector: "p > strong",
    councillorSeats: 6,
  },
  "peachland-district-council": {
    district: "Peachland",
    url: "https://www.peachland.ca/government/mayor-council",
    selector: ".accordion__heading",
    councillorSeats: 6,
  },
  "pitt-meadows-city-council": {
    district: "Pitt Meadows",
    url: "https://www.pittmeadows.ca/city-hall/council/mayor-and-council-biographies",
    selector: ".views-field-title h2",
    councillorSeats: 6,
  },
  "qualicum-beach-town-council": {
    district: "Qualicum Beach",
    url: "https://qualicumbeach.com/government/mayor-town-council/",
    selector: "h2.title",
    councillorSeats: 4,
  },
  "quesnel-city-council": {
    district: "Quesnel",
    url: "https://www.quesnel.ca/city-hall/mayor-council/meet-council",
    selector: "h2.list-item__title",
    councillorSeats: 6,
  },
  "whistler-municipal-council": {
    district: "Whistler",
    url: "https://www.whistler.ca/mayor-council/your-council/",
    selector: ".brxe-post-content h2",
    councillorSeats: 6,
  },
  "white-rock-city-council": {
    district: "White Rock",
    url: "https://www.whiterockcity.ca/736/Mayor-and-Council",
    selector: ".fr-view h2",
    councillorSeats: 6,
  },
};

export function parseBcLiveDirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);

  return parseBcLiveDirectoryPage(directory, html);
}

/** Parse a configured current-council section and require a complete roster. */
export function parseBcLiveDirectoryPage(directory: BcLiveDirectory, html: string): Rep[] {
  const root = parse(html);
  const reps: Rep[] = [];
  for (const heading of root.querySelectorAll(directory.selector)) {
    const text = heading.structuredText.replace(/\s+/g, " ").trim();
    const match = /^(?:(Mayor|Councillor)\s+(.+?)|(.+?),?\s+(Mayor|Councillor))$/i.exec(text);
    if (!match) continue;
    const office = (match[1] ?? match[4]).toLowerCase() === "mayor" ? "Mayor" : "Councillor";
    const name = (match[2] ?? match[3]).replace(/,$/, "").trim();
    if (!name || /^(?:(?:and|&)\s+(?:council|councillors?)(?:\s*\(.*\))?|and|council|councillors?|vacant|vacancy)$/i.test(name)) continue;
    reps.push(normalizeRepHonorifics({
      name, first_name: "", last_name: "", elected_office: office,
      district_name: directory.district, province: "British Columbia", gov_level: "municipal",
      party_name: "", email: "", offices: [],
      quick_links: [{ title: "Official Website", url: directory.url }],
    }));
  }

  const names = new Set(reps.map(rep => rep.name.normalize("NFC").toLowerCase()));
  if (reps.length !== directory.councillorSeats + 1 || names.size !== reps.length ||
      reps.filter(rep => rep.elected_office === "Mayor").length !== 1 ||
      reps.filter(rep => rep.elected_office === "Councillor").length !== directory.councillorSeats) {
    throw new Error(`Incomplete or ambiguous council directory for ${directory.district}`);
  }
  return reps;
}

export async function scrapeBcLiveDirectory(slug: string): Promise<Rep[]> {
  const directory = bcLiveDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const { data } = await http.get<string>(directory.url);
  return parseBcLiveDirectory(slug, data);
}
