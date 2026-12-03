import assert from "node:assert/strict";
import { test } from "node:test";
import { http } from "../src/http";
import { additionalBcDirectories, scrapeAdditionalBcDirectory } from "../src/municipal/bcLiveAdditional";

const fixture = {
  "100-mile-house-district-council": '<div class="field--name-field-content"><p><strong>Mayor Example Mayor</strong></p><p><strong>Councillor One Member</strong></p><p><strong>Councillor Two Member</strong></p><p><strong>Councillor Three Member</strong></p><p><strong>Councillor Four Member</strong></p></div>',
  "belcarra-village-council": '<div class="staff-item"><h3>Example Mayor Mayor</h3></div><div class="staff-item"><h3>One Member Councillor</h3></div><div class="staff-item"><h3>Two Member Councillor</h3></div><div class="staff-item"><h3>Three Member Councillor</h3></div><div class="staff-item"><h3>Four Member Councillor</h3></div>',
  "canal-flats-village-council": '<div class="wpb_wrapper"><h4>Mayor and Council 2026-2030</h4><p><strong>Mayor Example Mayor email</strong></p><p><strong>Councillor One Member email</strong></p><p><strong>Councillor Two Member email</strong></p><p><b>Councillor Three Member email</b></p><p><strong>Councillor Four Member email</strong></p></div>',
  "tahsis-village-council": '<div class="member"><div class="detail"><h4>Example Mayor Mayor</h4></div></div><div class="member"><div class="detail"><h4>One Member Councillor</h4></div></div><div class="member"><div class="detail"><h4>Two Member Councillor</h4></div></div><div class="member"><div class="detail"><h4>Three Member Councillor</h4></div></div><div class="member"><div class="detail"><h4>Four Member Councillor</h4></div></div><h4>Former Mayor</h4>',
  "taylor-district-council": '<div class="et_pb_accordion_0"><h5 class="et_pb_toggle_title">Mayor Example Mayor</h5><h5 class="et_pb_toggle_title">Councillor One Member</h5><h5 class="et_pb_toggle_title">Councillor Two Member</h5><h5 class="et_pb_toggle_title">Councillor Three Member</h5><h5 class="et_pb_toggle_title">Councillor Four Member</h5></div>',
  "tofino-district-council": '<div class="fl-rich-text"><h3>Mayor Example Mayor</h3><h3>Councillor One Member</h3><h3>Councillor Two Member</h3><h3>Councillor Three Member</h3><h3>Councillor Four Member</h3><h3>Councillor Five Member</h3><h3>Councillor Six Member</h3></div>',
  "tumbler-ridge-district-council": '<p><strong>Mayor Example Mayor</strong></p><p><strong>Councillor One Member</strong></p><p><strong>Councillor Two Member</strong></p><p><strong>Councillor Three Member</strong></p><p><strong>Councillor Four Member</strong></p><p><strong>Councillor Five Member</strong></p><table><tr><td><strong>Councillor Six Member</strong></td></tr></table>',
  "ucluelet-district-council": '<h2>Mayor and Council (2026-2030)</h2><div class="accordion-item"><h2 class="accordion-header">Mayor Example Mayor</h2></div><div class="accordion-item"><h2 class="accordion-header">Councillor One Member</h2></div><div class="accordion-item"><h2 class="accordion-header">Councillor Two Member</h2></div><div class="accordion-item"><h2 class="accordion-header">Councillor Three Member</h2></div><div class="accordion-item"><h2 class="accordion-header">Councillor Four Member</h2></div>',
  "whistler-municipal-council": '<div class="brxe-post-content"><h2>Mayor Example Mayor</h2><h2>Councillor One Member</h2><h2>Councillor Two Member</h2><h2>Councillor Three Member</h2><h2>Councillor Four Member</h2><h2>Councillor Five Member</h2><h2>Councillor Six Member</h2></div>',
  "white-rock-city-council": '<div class="fr-view"><h2>Mayor Example Mayor</h2><h2>Councillor One Member</h2><h2>Councillor Two Member</h2><h2>Councillor Three Member</h2><h2>Councillor Four Member</h2><h2>Councillor Five Member</h2><h2>Councillor Six Member</h2></div>',
} as const;

for (const directory of additionalBcDirectories) {
  test(`${directory.district} accepts a changed current member and rejects a partial directory`, async (t) => {
    let page: string = fixture[directory.slug as keyof typeof fixture];
    t.mock.method(http, "get", async () => ({ data: page }));
    const current = await scrapeAdditionalBcDirectory(directory);
    assert.equal(current.length, directory.councillors + 1);
    assert.equal(current[0].name, "Example Mayor");
    assert.ok(current.some(member => member.name === "Four Member"));

    page = page.replace("Four Member", "Replacement Member");
    const changed = await scrapeAdditionalBcDirectory(directory);
    assert.ok(changed.some(member => member.name === "Replacement Member"));
    assert.ok(!changed.some(member => member.name === "Four Member"));

    page = page.replace("Replacement Member", "One Member");
    await assert.rejects(scrapeAdditionalBcDirectory(directory), /Incomplete|ambiguous/);
  });
}
