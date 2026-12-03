import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getDataDir } from "../storage/runStore";
import { fetchYtPartyRosters, YT_PARTY_SOURCES, type YtParty, type YtPartyMember, type YtPartyResult } from "./ytPartyMonitor";

export interface YtPartySourceState {
  party: YtParty;
  url: string;
  status: "pending" | "success" | "error";
  lastSuccessAt: string | null;
  names: string[];
  members?: YtPartyMember[];
  error: string | null;
}

export interface YtPartyAlert {
  id: string;
  party: YtParty;
  url: string;
  detectedAt: string;
  appeared: string[];
  noLongerListed: string[];
  districtChanges: Array<{ name: string; before: string; after: string }>;
}

export interface YtPartyMonitor {
  checkedAt: string | null;
  sources: YtPartySourceState[];
  alerts: YtPartyAlert[];
}

function emptyMonitor(): YtPartyMonitor {
  return {
    checkedAt: null,
    sources: YT_PARTY_SOURCES.map(({ party, url }) => ({
      party, url, status: "pending", lastSuccessAt: null, names: [], error: null,
    })),
    alerts: [],
  };
}

function monitorPath(): string {
  return path.join(getDataDir(), "monitor", "yukon-party.json");
}

export async function getYtPartyMonitor(): Promise<YtPartyMonitor> {
  try {
    const state: unknown = JSON.parse(await fs.readFile(monitorPath(), "utf8"));
    if (!state || typeof state !== "object" || !Array.isArray((state as YtPartyMonitor).sources) ||
        !Array.isArray((state as YtPartyMonitor).alerts)) {
      throw new Error("Invalid Yukon party monitor state; review the stored file");
    }
    return state as YtPartyMonitor;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyMonitor();
    throw error;
  }
}

async function writeMonitor(state: YtPartyMonitor): Promise<void> {
  const file = monitorPath();
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temporary, JSON.stringify(state, null, 2), "utf8");
    await fs.rename(temporary, file);
  } finally {
    await fs.rm(temporary, { force: true });
  }
}

// Serialize refreshes and acknowledgements within this service process.
let queue: Promise<void> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const task = queue.then(fn);
  queue = task.then(() => undefined, () => undefined);
  return task;
}

function nameKey(name: string): string {
  return name.normalize("NFC").replace(/\s+/g, " ").trim().toLocaleLowerCase("en-CA");
}

/** Compare party pages with their own previous observations, not with YouCount. */
export function refreshYtPartyMonitor(
  fetchRosters: () => Promise<YtPartyResult[]> = fetchYtPartyRosters,
): Promise<YtPartyMonitor> {
  return serialized(async () => {
    const state = await getYtPartyMonitor();
    const checkedAt = new Date().toISOString();
    let results: YtPartyResult[];
    try {
      results = await fetchRosters();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results = YT_PARTY_SOURCES.map(({ party, url }) => ({ party, url, status: "error", error: message }));
    }
    for (const expected of YT_PARTY_SOURCES) {
      let source = state.sources.find(s => s.party === expected.party);
      if (!source) {
        source = { ...expected, status: "pending", lastSuccessAt: null, names: [], error: null };
        state.sources.push(source);
      }
      const matches = results.filter(r => r.party === expected.party && r.url === expected.url);
      const result = matches.length === 1 ? matches[0] : undefined;
      if (!result || result.status === "error") {
        source.status = "error";
        source.error = result?.status === "error" ? result.error : "Missing or duplicated source result";
        console.warn(`[yukon-party-monitor] ${expected.party} check failed: ${source.error}`);
        continue;
      }
      if (!Array.isArray(result.names) || !result.names.length || result.names.some(n => typeof n !== "string" || !nameKey(n)) ||
          new Set(result.names.map(nameKey)).size !== result.names.length ||
          (result.members !== undefined && (!Array.isArray(result.members) || result.members.length !== result.names.length ||
            result.members.some(m => !m || typeof m.name !== "string" || typeof m.district !== "string" || !m.district.trim()) ||
            new Set(result.members.map(m => nameKey(m.name))).size !== result.names.length ||
            result.members.some(m => !result.names.some(n => nameKey(n) === nameKey(m.name)))))) {
        source.status = "error";
        source.error = "Invalid or empty source roster";
        console.warn(`[yukon-party-monitor] ${expected.party} check failed: ${source.error}`);
        continue;
      }
      const before = new Map(source.names.map(name => [nameKey(name), name]));
      const after = new Map(result.names.map(name => [nameKey(name), name]));
      const appeared = [...after].filter(([key]) => !before.has(key)).map(([, name]) => name);
      const noLongerListed = [...before].filter(([key]) => !after.has(key)).map(([, name]) => name);
      const previousDistricts = new Map((source.members ?? []).map(m => [nameKey(m.name), m.district]));
      const districtChanges = (result.members ?? []).flatMap(({ name, district }) => {
        const old = previousDistricts.get(nameKey(name));
        return old !== undefined && nameKey(old) !== nameKey(district)
          ? [{ name, before: old, after: district }]
          : [];
      });
      if (source.lastSuccessAt && (appeared.length || noLongerListed.length || districtChanges.length)) {
        state.alerts.push({ id: randomUUID(), party: expected.party, url: expected.url, detectedAt: checkedAt, appeared, noLongerListed, districtChanges });
        console.warn(`[yukon-party-monitor] ${expected.party} page changed; manual review required`);
      }
      source.names = result.names;
      source.members = result.members ?? [];
      source.status = "success";
      source.lastSuccessAt = checkedAt;
      source.error = null;
    }
    state.checkedAt = checkedAt;
    await writeMonitor(state);
    return state;
  });
}

/** Acknowledgement clears only the specified alerts, never changes the roster. */
export function ackYtPartyAlerts(ids: string[]): Promise<YtPartyMonitor> {
  return serialized(async () => {
    const state = await getYtPartyMonitor();
    const requested = new Set(ids);
    state.alerts = state.alerts.filter(alert => !requested.has(alert.id));
    await writeMonitor(state);
    return state;
  });
}
