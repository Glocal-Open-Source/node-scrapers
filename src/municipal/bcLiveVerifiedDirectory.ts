import { http } from "../http";
import type { Rep } from "../interfaces";
import { parseBcLiveDirectoryPage, type BcLiveDirectory } from "./bcLiveDirectory";

/** Municipal council directories cross-checked against their 2026 election results. */
export const bcLiveVerifiedDirectories: Record<string, BcLiveDirectory> = {
  "mackenzie-district-council": {
    district: "Mackenzie",
    url: "https://districtofmackenzie.ca/government-town-hall/council/",
    selector: "a.fl-accordion-button-label",
    councillorSeats: 6,
  },
  "midway-village-council": {
    district: "Midway",
    url: "https://midwaybc.ca/mayor-council/",
    selector: ".elementor-widget-container > p",
    councillorSeats: 4,
  },
  "slocan-village-council": {
    district: "Slocan",
    url: "https://www.slocancity.com/council/",
    selector: "td",
    councillorSeats: 4,
  },
};

export function parseBcLiveVerifiedDirectory(slug: string, html: string): Rep[] {
  const directory = bcLiveVerifiedDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  return parseBcLiveDirectoryPage(directory, html);
}

export async function scrapeBcLiveVerifiedDirectory(slug: string): Promise<Rep[]> {
  const directory = bcLiveVerifiedDirectories[slug];
  if (!directory) throw new Error(`Unknown BC council directory: ${slug}`);
  const { data } = await http.get<string>(directory.url);
  return parseBcLiveVerifiedDirectory(slug, data);
}
