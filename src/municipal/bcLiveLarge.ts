import { parse } from "node-html-parser";
import { http } from "../http";
import type { Rep } from "../interfaces";
import { normalizeRepHonorifics } from "../util/repName";
import { isCurrentBcCouncilTerm } from "./bcTerm";

type Role = "Mayor" | "Councillor";

function member(name: string, role: Role, district: string, url: string, image?: string): Rep {
  return normalizeRepHonorifics({
    name, first_name: "", last_name: "", elected_office: role, district_name: district,
    province: "British Columbia", gov_level: "municipal", party_name: "", email: "",
    offices: [], quick_links: [{ title: "Official Website", url }],
    ...(image && !/placeholder/i.test(image) ? { photo_url: image } : {}),
  });
}

function title(text: string): { role: Role; name: string } | null {
  const match = /^(?:Deputy Mayor and )?(Mayor|Councillor)\s+(.+)$/i.exec(text.replace(/\s+/g, " ").trim());
  if (!match) return null;
  return { role: match[1].toLowerCase() === "mayor" ? "Mayor" : "Councillor", name: match[2].trim() };
}

function verifiedRoster(district: string, seats: number, reps: Rep[]): Rep[] {
  const names = reps.map(rep => rep.name.toLocaleLowerCase("en-CA").trim());
  if (reps.length !== seats + 1 ||
      reps.filter(rep => rep.elected_office === "Mayor").length !== 1 ||
      reps.filter(rep => rep.elected_office === "Councillor").length !== seats ||
      names.some(name => !name || /\bvacan(?:cy|t)\b/.test(name)) ||
      new Set(names).size !== names.length) {
    throw new Error(`Incomplete or ambiguous current council directory for ${district}`);
  }
  return reps;
}

export const burnabyCouncilUrl = "https://www.burnaby.ca/our-city/mayor-and-council";

export function parseBurnabyCouncil(html: string): Rep[] {
  const page = parse(html);
  const cards = page.querySelectorAll("li.biography__item");
  const reps = cards.map(card => {
    const label = card.querySelector("h3.biography__title");
    const parsed = title(label?.text ?? "");
    const href = card.querySelector("a.biography__link")?.getAttribute("href");
    if (!parsed || !href) throw new Error("Unrecognized Burnaby council card");
    const image = card.querySelector("img")?.getAttribute("src");
    return member(parsed.name, parsed.role, "Burnaby", new URL(href, burnabyCouncilUrl).href,
      image ? new URL(image, burnabyCouncilUrl).href : undefined);
  });
  return verifiedRoster("Burnaby", 8, reps);
}

export const surreyCouncilUrl = "https://www.surrey.ca/city-government/mayor-council";

export function parseSurreyCouncil(html: string): Rep[] {
  const page = parse(html);
  const blocks = page.querySelectorAll(".l-content .wysiwyg");
  const mayorBlocks = blocks.filter(block => title(block.querySelector("h3")?.text ?? "")?.role === "Mayor");
  const councilBlocks = blocks.filter(block => block.querySelector("h3")?.text.trim() === "City Councillors");
  if (mayorBlocks.length !== 1 || councilBlocks.length !== 1) {
    throw new Error("Missing or ambiguous Surrey council sections");
  }
  const termYear = /\b(20\d{2})\b/.exec(councilBlocks[0].querySelector("p")?.text ?? "");
  if (!termYear || !isCurrentBcCouncilTerm(Number(termYear[1]), Number(termYear[1]) + 4)) {
    throw new Error("Surrey council directory is for an expired or unverified term");
  }
  const mayorBlock = mayorBlocks[0];
  const mayor = title(mayorBlock.querySelector("h3")!.text)!;
  const mayorUrl = mayorBlock.querySelector("a")?.getAttribute("href");
  if (!mayorUrl) throw new Error("Surrey mayor profile is missing");
  const reps = [member(mayor.name, mayor.role, "Surrey", new URL(mayorUrl, surreyCouncilUrl).href)];
  for (const item of councilBlocks[0].querySelectorAll("ul > li")) {
    const link = item.querySelector("a");
    const parsed = title(link?.text ?? "");
    const href = link?.getAttribute("href");
    if (!parsed || parsed.role !== "Councillor" || !href) throw new Error("Unrecognized Surrey councillor");
    reps.push(member(parsed.name, parsed.role, "Surrey", new URL(href, surreyCouncilUrl).href));
  }
  const navigation = page.querySelectorAll("aside.l-upper-nav a").map(link => title(link.text)).filter(Boolean);
  const current = new Set(reps.map(rep => `${rep.elected_office}:${rep.name}`.toLowerCase()));
  const navigated = new Set(navigation.map(item => `${item!.role}:${item!.name}`.toLowerCase()));
  if (current.size !== navigated.size || [...current].some(name => !navigated.has(name))) {
    throw new Error("Surrey directory and council navigation disagree");
  }
  return verifiedRoster("Surrey", 8, reps);
}

export const richmondCouncilUrl = "https://www.richmond.ca/city-hall/city-council/members.htm";

export function parseRichmondCouncil(html: string): Rep[] {
  const page = parse(html);
  const content = page.querySelector("main .content");
  const heading = content?.querySelectorAll("h2").find(item =>
    /^Mayor and Councillors for the \d{4}\s*[-–]\s*\d{4} term:$/i.test(item.text.trim()));
  if (!content || !heading) throw new Error("Richmond council term heading is missing");
  const term = /(?:for the )?(\d{4})\s*[-–]\s*(\d{4}) term/i.exec(heading.text);
  if (!term || !isCurrentBcCouncilTerm(Number(term[1]), Number(term[2]))) {
    throw new Error("Richmond council directory is for an expired or future term");
  }
  const table = content.querySelector("table");
  if (!table) throw new Error("Richmond council list is missing");
  const reps = table.querySelectorAll("a").map(link => {
    const parsed = title(link.text);
    const href = link.getAttribute("href");
    if (!parsed || !href || !href.startsWith("/city-hall/city-council/members/")) {
      throw new Error("Unrecognized Richmond council member");
    }
    return member(parsed.name, parsed.role, "Richmond", new URL(href, richmondCouncilUrl).href);
  });
  const navigation = page.querySelector("main nav #pageid92");
  if (!navigation) throw new Error("Richmond council navigation is missing");
  const links = navigation.querySelectorAll("ul > li > a").map(link => title(link.text));
  if (links.some(link => !link)) throw new Error("Unrecognized Richmond council navigation");
  const names = new Set(reps.map(rep => `${rep.elected_office}:${rep.name}`.toLowerCase()));
  const navNames = new Set(links.map(link => `${link!.role}:${link!.name}`.toLowerCase()));
  if (names.size !== navNames.size || [...names].some(name => !navNames.has(name))) {
    throw new Error("Richmond directory and council navigation disagree");
  }
  return verifiedRoster("Richmond", 8, reps);
}

export const chilliwackCouncilUrl = "https://www.chilliwack.com/main/page.cfm?id=13";

type ChilliwackProfile = { name: string; url: string };

export function parseChilliwackProfileLinks(html: string): ChilliwackProfile[] {
  const page = parse(html);
  const bios = page.querySelectorAll(".pageChildren").filter(block =>
    block.querySelector("h2")?.text.trim() === "Mayor & Council Bios");
  if (bios.length !== 1) throw new Error("Chilliwack council profiles section is missing");
  const links = bios[0].querySelectorAll("p a").map(link => ({
    name: link.text.replace(/\s+/g, " ").trim(),
    url: new URL(link.getAttribute("href") ?? "", chilliwackCouncilUrl).href,
  }));
  if (links.length !== 7 || new Set(links.map(link => link.name.toLowerCase())).size !== 7 ||
      links.some(link => !link.name || link.url === chilliwackCouncilUrl)) {
    throw new Error("Incomplete Chilliwack council profiles");
  }
  return links;
}

export function parseChilliwackProfiles(profiles: Array<ChilliwackProfile & { html: string }>): Rep[] {
  const reps = profiles.map(profile => {
    const page = parse(profile.html);
    const lines = page.querySelectorAll("#moreInfo ul > li").map(item => item.text.replace(/\s+/g, " ").trim());
    if (lines[0] !== profile.name) throw new Error(`Chilliwack profile identity differs: ${profile.name}`);
    const role: Role | undefined = /^Mayor$/i.test(lines[1]) ? "Mayor"
      : /^(?:City )?Councillor$/i.test(lines[1]) ? "Councillor" : undefined;
    if (!role) throw new Error(`Chilliwack profile office is missing: ${profile.name}`);
    const rep = member(profile.name, role, "Chilliwack", profile.url);
    const bodyImage = page.querySelector("#mainContent img, .content-area img")?.getAttribute("src");
    if (bodyImage && !/placeholder/i.test(bodyImage)) rep.photo_url = new URL(bodyImage, profile.url).href;
    const phone = lines.find(line => /^Phone:/i.test(line))?.replace(/^Phone:\s*/i, "");
    if (phone) rep.offices = [{ type: "constituency", tel: phone }];
    return rep;
  });
  return verifiedRoster("Chilliwack", 6, reps);
}

export async function scrapeBurnabyCouncil(): Promise<Rep[]> {
  const { data } = await http.get<string>(burnabyCouncilUrl);
  return parseBurnabyCouncil(data);
}

export async function scrapeSurreyCouncil(): Promise<Rep[]> {
  const { data } = await http.get<string>(surreyCouncilUrl);
  return parseSurreyCouncil(data);
}

export async function scrapeRichmondCouncil(): Promise<Rep[]> {
  const { data } = await http.get<string>(richmondCouncilUrl);
  return parseRichmondCouncil(data);
}

export async function scrapeChilliwackCouncil(): Promise<Rep[]> {
  const { data } = await http.get<string>(chilliwackCouncilUrl);
  const links = parseChilliwackProfileLinks(data);
  const profiles = await Promise.all(links.map(async link => ({
    ...link, html: (await http.get<string>(link.url)).data,
  })));
  return parseChilliwackProfiles(profiles);
}
