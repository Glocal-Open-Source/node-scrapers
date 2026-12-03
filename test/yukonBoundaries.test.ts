import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveDistrict } from "../src/boundaries";
import { loadYtStaticRoster } from "../src/provincial/ytStatic";
import { registry } from "../src/registry";

test("Yukon runs without attaching the obsolete 19-district boundary set", () => {
  // A name can survive redistribution while its geometry changes. Until the
  // new map is available, no current MLA should receive an old boundary URL.
  assert.equal(registry.yt, loadYtStaticRoster);
  for (const district of [
    "Whistle Bend North",
    "Whistle Bend South",
    "Marsh Lake-Mount Lorne-Golden Horn",
    "Watson Lake-Ross River-Faro",
    "Southern Lakes",
    "Takhini",
  ]) {
    assert.equal(resolveDistrict("yukon-electoral-districts", district), null);
  }
});
