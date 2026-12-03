function envFlag(name: string): boolean {
  const v = process.env[name]?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

function bcMunicipalInterval(): number {
  const raw = process.env.BC_REFRESH_MS?.trim();
  if (raw === undefined || raw === "") return 6 * 60 * 60 * 1000;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0 || value > 2_147_483_647) {
    throw new Error("BC_REFRESH_MS must be an integer from 0 to 2147483647");
  }
  return value;
}

function ytPartyMonitorInterval(): number {
  const raw = process.env.YT_PARTY_MONITOR_MS?.trim();
  if (raw === undefined || raw === "") return 6 * 60 * 60 * 1000;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0 || value > 2_147_483_647) {
    throw new Error("YT_PARTY_MONITOR_MS must be an integer from 0 to 2147483647");
  }
  return value;
}

export const env = {
  /** Same semantics as mq: if unset or empty, data routes do not require auth. */
  API_TUNNEL_SECRET: process.env.API_TUNNEL_SECRET ?? "",
  PORT: Number(process.env.PORT ?? "3101"),
  /** When true, run scrape:all in the background after HTTP starts (e.g. fresh volume). */
  SCRAPE_ON_STARTUP: envFlag("SCRAPE_ON_STARTUP"),
  /** Six hours by default; zero disables scheduled BC provincial and municipal refreshes. */
  BC_REFRESH_MS: bcMunicipalInterval(),
  /** Six hours by default; zero disables Yukon party-page monitoring. */
  YT_PARTY_MONITOR_MS: ytPartyMonitorInterval(),
} as const;
