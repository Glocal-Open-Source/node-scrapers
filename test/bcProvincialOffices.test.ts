import assert from "node:assert/strict";
import { test } from "node:test";
import { bcConstituencyOffices } from "../src/provincial/bcOffices";

test("the confirmed Mable Elmore office keeps the existing constituency JSON format", () => {
  const offices = bcConstituencyOffices([{
    address: "6106 Fraser Street",
    city: "Vancouver",
    province: "BC",
    postalcode: "V5W 3A1",
    email: "Mable.Elmore.MLA@leg.bc.ca",
    phoneNumber: "6047751033",
    fax: "6047751330",
  }], "mable.elmore.mla@leg.bc.ca");

  assert.deepEqual(offices, [{
    type: "constituency",
    postal: "6106 Fraser Street, Vancouver, BC, V5W 3A1",
    tel: "6047751033",
    fax: "6047751330",
    email: "Mable.Elmore.MLA@leg.bc.ca",
  }]);
});

test("a previous member's office and an unverified office are not assigned to the current member", () => {
  const priorOffice = {
    address: "2708 St. Johns Street",
    city: "Port Moody",
    province: "BC",
    postalcode: "V3H 2B7",
    email: "Rick.Glumac.MLA@leg.bc.ca",
  };
  assert.deepEqual(bcConstituencyOffices([priorOffice], "John.McEwen.MLA@leg.bc.ca"), []);
  assert.deepEqual(bcConstituencyOffices([{ ...priorOffice, email: null }], "John.McEwen.MLA@leg.bc.ca"), []);
  assert.deepEqual(bcConstituencyOffices([priorOffice], ""), []);
});
