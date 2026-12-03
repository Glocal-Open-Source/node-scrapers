import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { checkBcDirectoryAccess } from "../src/checkBcDirectoryAccess";

test("directory connectivity never treats a challenge or an error as an accessible response", async t => {
  const response = { status: 200, headers: {} as Record<string, string>, data: "<html></html>" };
  t.mock.method(http, "get", async () => response);
  const target = { name: "Example", url: "https://example.com/" };
  assert.match(await checkBcDirectoryAccess(target), /response received; roster not validated/);
  response.status = 403;
  assert.match(await checkBcDirectoryAccess(target), /not accessible/);
  response.status = 200;
  response.headers["cf-mitigated"] = "challenge";
  assert.match(await checkBcDirectoryAccess(target), /Cloudflare challenge.*not accessible/);
  delete response.headers["cf-mitigated"];
  response.data = "<title>Just a moment...</title>";
  assert.match(await checkBcDirectoryAccess(target), /possible Cloudflare protection page.*not accessible/);
});
