import { http } from "./http";

// These pages contain current directories but have rejected automated requests
// in at least one environment. This checks connectivity, not roster validity.
export const bcDirectoryAccessTargets = [
  { name: "Kelowna", url: "https://www.kelowna.ca/city-hall/council/our-council" },
  { name: "Masset", url: "https://www.masset.ca/government/mayor-and-council/2026-2030-council" },
  { name: "Vancouver council", url: "https://vancouver.ca/your-government/vancouver-city-council.aspx" },
  { name: "Vancouver councillors", url: "https://vancouver.ca/your-government/city-councillors.aspx" },
  { name: "Vancouver Park Board", url: "https://vancouver.ca/your-government/park-board-commissioners.aspx" },
  { name: "West Vancouver", url: "https://www.westvancouver.ca/mayor-council" },
] as const;

export async function checkBcDirectoryAccess(target: { name: string; url: string }): Promise<string> {
  try {
    const response = await http.get<string>(target.url, {
      timeout: 20_000,
      responseType: "text",
      transformResponse: [(data: string) => data],
      validateStatus: () => true,
    });
    const challenge = response.headers["cf-mitigated"] === "challenge";
    const protectionPage = /<title>\s*(?:just a moment(?:\.\.\.)?|attention required!)(?:\s*\|\s*Cloudflare)?\s*<\/title>/i.test(response.data);
    const accessible = response.status >= 200 && response.status < 300 && !challenge && !protectionPage;
    const protection = challenge ? " (Cloudflare challenge)" : protectionPage ? " (possible Cloudflare protection page)" : "";
    return `${target.name}: HTTP ${response.status}${protection}; ${accessible ? "response received; roster not validated" : "not accessible to the scraper"}`;
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
      ? error.code : "request failed";
    return `${target.name}: ${code}; not accessible to the scraper`;
  }
}

async function main(): Promise<void> {
  const results = await Promise.all(bcDirectoryAccessTargets.map(checkBcDirectoryAccess));
  for (const result of results) console.log(result);
}

if (require.main === module) void main();
