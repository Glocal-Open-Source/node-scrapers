import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { YT_PARTY_SOURCES, type YtPartyResult } from "../src/provincial/ytPartyMonitor";
import { refreshYtPartyMonitor } from "../src/provincial/ytPartyState";
import { writeRunError } from "../src/storage/runStore";

test("Yukon review monitor remains available when the official scrape fails and requires API authentication", async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "yt-party-api-"));
  const oldEnv = { DATA_DIR: process.env.DATA_DIR, PORT: process.env.PORT, API_TUNNEL_SECRET: process.env.API_TUNNEL_SECRET };
  process.env.DATA_DIR = dir;
  process.env.PORT = "0";
  process.env.API_TUNNEL_SECRET = "yt-test-api-secret";
  t.after(async () => {
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await fs.rm(dir, { recursive: true, force: true });
  });

  const results = (suffix: string): YtPartyResult[] => YT_PARTY_SOURCES.map(({ party, url }, i) => ({
    party, url, status: "success", names: [`Person ${i}${i < 2 ? suffix : ""}`],
  }));
  await refreshYtPartyMonitor(async () => results(" A"));
  const state = await refreshYtPartyMonitor(async () => results(" B"));
  assert.equal(state.alerts.length, 2);
  const ids = state.alerts.map(a => a.id);
  const now = new Date();
  await writeRunError("provincial", "yt", now, now, new Error("HTTP 403"));

  // Environment is read at module initialization, so load server after setting it.
  const { startServer } = await import("../src/server");
  const server = startServer();
  t.after(async () => new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve())));
  if (!server.listening) await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const auth = { authorization: "Bearer yt-test-api-secret" };

  assert.equal((await fetch(`${base}/provincial/yt/party-monitor`)).status, 401);
  assert.equal((await fetch(`${base}/diff`)).status, 401);
  assert.equal((await fetch(`${base}/provincial/yt/party-monitor/ack`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }),
  })).status, 401);

  const getMonitor = await fetch(`${base}/provincial/yt/party-monitor`, { headers: auth });
  assert.equal(getMonitor.status, 200);
  const monitorBody = await getMonitor.json() as { monitor: typeof state };
  assert.deepEqual(monitorBody.monitor.alerts.map(a => a.id), ids);

  const diffResponse = await fetch(`${base}/diff`, { headers: auth });
  assert.equal(diffResponse.status, 200);
  const aggregate = await diffResponse.json() as { scrapers: Array<{ slug: string; status: string; diff: unknown; partyMonitor?: typeof state }> };
  const yt = aggregate.scrapers.find(s => s.slug === "yt")!;
  assert.equal(yt.status, "error");
  assert.equal(yt.diff, null);
  assert.deepEqual(yt.partyMonitor?.alerts.map(a => a.id), ids);

  for (const body of [{}, { ids: [] }, { ids: [1] }, { ids: [""] }, { ids: "one" }]) {
    const invalid = await fetch(`${base}/provincial/yt/party-monitor/ack`, {
      method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body),
    });
    assert.equal(invalid.status, 400);
  }
  const ack = await fetch(`${base}/provincial/yt/party-monitor/ack`, {
    method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ ids: [ids[0]] }),
  });
  assert.equal(ack.status, 200);
  const ackBody = await ack.json() as { monitor: typeof state };
  assert.deepEqual(ackBody.monitor.alerts.map(a => a.id), [ids[1]]);
  const after = await fetch(`${base}/provincial/yt/party-monitor`, { headers: auth });
  const afterBody = await after.json() as { monitor: typeof state };
  assert.deepEqual(afterBody.monitor.alerts.map(a => a.id), [ids[1]]);
});
