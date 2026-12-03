import { http } from "../http";
import type { Rep } from "../interfaces";
import { parseBcLiveDirectoryPage, type BcLiveDirectory } from "./bcLiveDirectory";

/** Municipality-maintained council directories checked against the current term. */
export const bcLiveExtraDirectories: Record<string, BcLiveDirectory> = {
  "barriere-district-council": {
    district: "Barriere",
    url: "https://www.barriere.ca/p/recreation",
    selector: "h4.accordionTitle",
    councillorSeats: 6,
  },
  "elkford-district-council": {
    district: "Elkford",
    url: "https://www.elkford.ca/town-hall/departmental-directory",
    selector: "p > strong",
    councillorSeats: 6,
  },
  "fraser-lake-village-council": {
    district: "Fraser Lake",
    url: "https://www.fraserlake.ca/municipal-hall/mayor-council",
    selector: "li > strong",
    councillorSeats: 4,
  },
  "houston-district-council": {
    district: "Houston",
    url: "https://houston.ca/contact/",
    selector: "h3.contact-name",
    councillorSeats: 6,
  },
  "hudsons-hope-district-council": {
    district: "Hudson's Hope",
    url: "https://hudsonshope.ca/district-office/mayor-council/",
    selector: ".entry-content > h3",
    councillorSeats: 6,
  },
  "mcbride-village-council": {
    district: "McBride",
    url: "https://www.mcbride.ca/government-bylaws/council",
    selector: "h5.card-title",
    councillorSeats: 4,
  },
  "nakusp-village-council": {
    district: "Nakusp",
    url: "https://www.nakusp.com/mayor-council-biographies",
    selector: "h3.h5",
    councillorSeats: 4,
  },
  "north-cowichan-district-council": {
    district: "North Cowichan",
    url: "https://www.northcowichan.ca/municipal-hall/mayor-council/current-council",
    selector: ".field__item > h3",
    councillorSeats: 6,
  },
  "oak-bay-district-council": {
    district: "Oak Bay",
    url: "https://www.oakbay.ca/council-administration/mayor-council/council-profiles/",
    selector: "h2.elementor-heading-title",
    councillorSeats: 6,
  },
  "port-moody-city-council": {
    district: "Port Moody",
    url: "https://www.portmoody.ca/city-government/council/",
    selector: "strong",
    councillorSeats: 6,
  },
  "prince-rupert-city-council": {
    district: "Prince Rupert",
    url: "https://www.princerupert.ca/city-hall/mayor-and-council",
    selector: ".field__item > h2",
    councillorSeats: 6,
  },
  "radium-hot-springs-village-council": {
    district: "Radium Hot Springs",
    url: "https://radiumhotsprings.ca/administration/mayor-council/",
    selector: "h2.bde-heading",
    councillorSeats: 4,
  },
  "salmo-village-council": {
    district: "Salmo",
    url: "https://salmo.ca/council/",
    selector: "h3.elementor-heading-title",
    councillorSeats: 4,
  },
  "sidney-town-council": {
    district: "Sidney",
    url: "https://www.sidney.ca/government/your-council/",
    selector: "h2._30._bold, h3._30._bold",
    councillorSeats: 6,
  },
  "stewart-district-council": {
    district: "Stewart",
    url: "https://districtofstewart.com/district-hall/district-council/mayor-and-councillors",
    selector: "h3.mt-0",
    councillorSeats: 6,
  },
};

export function parseBcLiveExtraDirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveExtraDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  return parseBcLiveDirectoryPage(directory, html);
}

export async function scrapeBcLiveExtraDirectory(slug: string): Promise<Rep[]> {
  const directory = bcLiveExtraDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const { data } = await http.get<string>(directory.url);
  return parseBcLiveExtraDirectory(slug, data);
}
