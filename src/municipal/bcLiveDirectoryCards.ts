import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";

interface CardDirectory {
  district: string;
  url: string;
  cardSelector: string;
  nameSelector: string;
  roleSelector: string;
  councillorSeats: number;
}

/** Current council cards with separate name and office fields. */
export const bcLiveCardDirectories: Record<string, CardDirectory> = {
  "armstrong-city-council": {
    district: "Armstrong", url: "https://cityofarmstrong.bc.ca/council/",
    cardSelector: ".elementor-hidden-mobile .elementor-flip-box__front .elementor-flip-box__layer__inner",
    nameSelector: ".elementor-flip-box__layer__title", roleSelector: ".elementor-flip-box__layer__description", councillorSeats: 6,
  },
  "castlegar-city-council": {
    district: "Castlegar", url: "https://castlegar.ca/government/city-council/",
    cardSelector: ".float-left", nameSelector: "h3", roleSelector: "p.title", councillorSeats: 6,
  },
  "fruitvale-village-council": {
    district: "Fruitvale", url: "https://fruitvale.ca/council/",
    cardSelector: ".elementor-top-column", nameSelector: "h2", roleSelector: "h3", councillorSeats: 4,
  },
  "new-hazelton-district-council": {
    district: "New Hazelton", url: "https://newhazelton.ca/mayor-and-council/",
    cardSelector: "#_dynamic_list-16-143 > .ct-div-block", nameSelector: "[data-id=span-27-143]", roleSelector: "[data-id=span-34-143]", councillorSeats: 6,
  },
  "hope-district-council": {
    district: "Hope", url: "https://hope.ca/mayor-and-councillors",
    cardSelector: ".titlepositionabout", nameSelector: "h2", roleSelector: ".position .value", councillorSeats: 6,
  },
  "montrose-village-council": {
    district: "Montrose", url: "https://www.montrose.ca/people/",
    cardSelector: ".post__inner", nameSelector: ".post__title", roleSelector: ".post__subtitle", councillorSeats: 4,
  },
  "vernon-city-council": {
    district: "Vernon", url: "https://www.vernon.ca/government-services/mayor-council",
    cardSelector: ".col-3-4", nameSelector: "h3", roleSelector: "h4", councillorSeats: 6,
  },
  "zeballos-village-council": {
    district: "Zeballos", url: "https://www.zeballos.com/home/municipal-services/council-staff/",
    cardSelector: ".feature-inner", nameSelector: ".feature-title", roleSelector: ".feature-content p", councillorSeats: 4,
  },
};

export function parseBcLiveCardDirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveCardDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const reps: Rep[] = [];
  for (const card of parse(html).querySelectorAll(directory.cardSelector)) {
    const name = card.querySelector(directory.nameSelector)?.structuredText.replace(/\s+/g, " ").trim();
    // Zeballos puts contact details after a line break in the same paragraph.
    const role = card.querySelector(directory.roleSelector)?.structuredText.split(/\n/)[0].trim();
    if (!name || /^(?:vacant|vacancy)$/i.test(name) || !role || !/^(mayor|councillor)$/i.test(role)) continue;
    const office = /^mayor$/i.test(role) ? "Mayor" : "Councillor";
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

export async function scrapeBcLiveCardDirectory(slug: string): Promise<Rep[]> {
  const directory = bcLiveCardDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const { data } = await http.get<string>(directory.url);
  return parseBcLiveCardDirectory(slug, data);
}
