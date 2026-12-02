import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

interface Directory {
  district: string;
  url: string;
  cards: string;
  heading: string;
  sectionTitle?: string;
  councillorSeats: number;
}

export const sunPeaks: Directory = {
  district: "Sun Peaks",
  councillorSeats: 4,
  url: "https://www.sunpeaksmunicipality.ca/municipal-hall/council",
  // The page also names former councillors in its history of the municipality.
  cards: ".view-council-members .views-row",
  heading: "h4",
};

export const lakeCountry: Directory = {
  district: "Lake Country",
  councillorSeats: 6,
  url: "https://www.lakecountry.bc.ca/mayorandcouncil",
  sectionTitle: "Lake Country Council members",
  cards: ".accordion",
  heading: ".accordion__heading",
};

export function hasFullDirectoryRoster(directory: Directory, reps: Rep[]): boolean {
  const names = reps.map(rep => rep.name.trim().toLowerCase());
  return reps.length === directory.councillorSeats + 1 &&
    names.every(Boolean) && new Set(names).size === reps.length &&
    reps.filter(rep => rep.elected_office === "Mayor").length === 1 &&
    reps.filter(rep => rep.elected_office === "Councillor").length === directory.councillorSeats;
}

export async function scrapeDirectory(directory: Directory): Promise<Rep[]> {
  const { data } = await http.get<string>(directory.url);
  const page = parse(data);
  const section = directory.sectionTitle
    ? page.querySelectorAll("h2").find((h) => h.text.trim() === directory.sectionTitle)?.parentNode
    : page;
  const reps = (section?.querySelectorAll(directory.cards) ?? []).map((card) => {
    const heading = card.querySelector(directory.heading)?.text.trim();
    const match = /^(Mayor|Councillor)\s+(.+)$/i.exec(heading ?? "");
    if (!match) {
      throw new Error(`Unrecognized member in ${directory.district}: ${heading}`);
    }
    const [name, ward] = match[2].split(/\s+[-–—]\s+/);
    const email = card.querySelector('a[href^="mailto:"]')?.getAttribute("href")?.slice(7) ?? "";
    const phone = card.text.match(/Phone:\s*([\d (][\d() .-]{7,}\d)/i)?.[1].trim();
    const photo = card.querySelector("img")?.getAttribute("src");
    return normalizeRepHonorifics({
      name, first_name: "", last_name: "", email: email.trim(),
      elected_office: match[1].toLowerCase() === "mayor" ? "Mayor" : "Councillor",
      district_name: ward && !/^at[ -]large$/i.test(ward) ? ward : directory.district,
      province: "British Columbia",
      gov_level: "municipal",
      party_name: "",
      photo_url: photo ? new URL(photo, directory.url).href : undefined,
      offices: phone ? [{ type: "constituency", tel: phone }] : [],
      quick_links: [{ title: "Official Website", url: directory.url }],
    });
  });
  // A partially rendered directory must not mark the remaining seats as departed.
  if (!hasFullDirectoryRoster(directory, reps)) {
    throw new Error(`Incomplete or duplicate council members in ${directory.district}`);
  }
  return reps.filter((rep) => !/^(?:seat )?vacant$|^vacancy$/i.test(rep.name));
}
