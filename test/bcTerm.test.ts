import assert from "node:assert/strict";
import { test } from "node:test";
import { isCurrentBcCouncilTerm } from "../src/municipal/bcTerm";

test("term validation switches to the next four-year council term in BC local time", () => {
  const october = new Date("2030-10-30T18:00:00Z");
  const november = new Date("2030-11-02T18:00:00Z");
  assert.equal(isCurrentBcCouncilTerm(2026, 2030, october), true);
  assert.equal(isCurrentBcCouncilTerm(2030, 2034, october), false);
  assert.equal(isCurrentBcCouncilTerm(2026, 2030, november), false);
  assert.equal(isCurrentBcCouncilTerm(2030, 2034, november), true);
  assert.equal(isCurrentBcCouncilTerm(2030, 2035, november), false);
});
