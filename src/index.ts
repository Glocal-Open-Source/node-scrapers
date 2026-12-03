import "dotenv/config";
import { env } from "./env";
import { startBcMunicipalScheduler } from "./bcMunicipalScheduler";
import { triggerScrapeAll } from "./scrapeJobs";
import { getServer, startServer } from "./server";
import { countStoredRunFiles, getDataDir } from "./storage/runStore";
import { startYtPartyScheduler } from "./ytPartyScheduler";

let stopBcMunicipalScheduler: (() => void) | undefined;
let stopYtPartyScheduler: (() => void) | undefined;

async function bootstrap(): Promise<void> {
  startServer();

  const dataDir = getDataDir();
  const runFiles = await countStoredRunFiles();
  console.log(`[scrapers] DATA_DIR=${dataDir} (${runFiles} run files on disk)`);

  if (runFiles === 0) {
    console.warn(
      "[scrapers] No scrape JSON on disk — API will return empty/missing until scrape:all runs.",
    );
    if (dataDir === "/app/data") {
      console.warn(
        "[scrapers] DATA_DIR is /app/data (ephemeral). Mount a volume at /data and set DATA_DIR=/data.",
      );
    }
  }

  if (env.SCRAPE_ON_STARTUP) {
    console.log("[scrapers] SCRAPE_ON_STARTUP — running scrape:all in background");
    triggerScrapeAll();
  }
  stopBcMunicipalScheduler = startBcMunicipalScheduler(env.BC_REFRESH_MS);
  stopYtPartyScheduler = startYtPartyScheduler(env.YT_PARTY_MONITOR_MS);
}

void bootstrap();

async function shutdown(signal: string): Promise<void> {
  console.log(`[scrapers] ${signal} received — shutting down`);
  stopBcMunicipalScheduler?.();
  stopYtPartyScheduler?.();
  const s = getServer();
  if (s) {
    await new Promise<void>((resolve, reject) => {
      s.close((err) => (err ? reject(err) : resolve()));
    }).catch(() => {
      /* ignore close errors */
    });
  }
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
