# Proposed YouCount merge for 13 serving BC municipal officials

Each row recommends one representative ID for the current seat and one politician ID for the person. The current representative is the ID already matched by the December 2, 2026 comparison. For the person, the proposed destination is the identity already linked to the legacy CivicInfo record or earlier councillor seat. This preserves a traceable identity across terms. Whistler's current representative already points to the proposed politician. The source for the existing ID pairs is the [17-record follow-up](bc-municipal-followup-17.md).

The national public feed contained 25,259 distinct representative IDs at review time. Each of the 26 politician IDs below appeared on exactly one public representative row. Unpublished terms and references held by other services still need to be checked in the owning database before a merge. [YouCount representatives](https://www.youcount.ca/representatives?limit=1000)

## ID decisions

Read the politician arrow from the ID to consolidate to the ID to keep. In the representative columns, **same office** means the other ID can become an alias for current-seat lookups once its term-specific links have been accounted for. **Former councillor** means keep that representative ID as a historical seat under the surviving politician. Its council business and dates belong to that term.

| Municipality and official | Keep current representative | Other representative and disposition | Politician ID to consolidate → keep |
| --- | ---: | --- | --- |
| Campbell River · Kermit Dahl | 97757 | 70942 · same office | 65369 → **39680** |
| Chilliwack · Jason Lum | 97767 | 72010 · former councillor | 65379 → **40748** |
| Courtenay · Wendy Morin | 97775 | 71809 · same office | 65387 → **40547** |
| Mission · Jag Gill | 98117 | 71221 · former councillor | 65729 → **39959** |
| North Vancouver **District** · Jim Hanson | 97789 | 70856 · same office | 65401 → **39594** |
| Port Coquitlam · Nancy McCurrach | 97797 | 71338 · same office | 65409 → **40076** |
| Tofino · Al Anderson | 97807 | 71063 · same office | 65419 → **39801** |
| Tofino · Ali Sawyer | 97806 | 71065 · same office | 65418 → **39803** |
| Tofino · Sarah Sloman | 97805 | 71066 · same office | 65417 → **39804** |
| Tofino · Kat Thomas | 97809 | 71068 · same office | 65421 → **39806** |
| Vernon · Kari Gares | 97811 | 71188 · former councillor | 65423 → **39926** |
| West Kelowna · Rick de Jong | 97813 | 72043 · same office | 65425 → **40781** |
| Whistler · Arthur De Jong | 71642 | 97814 · same office | 65426 → **40380** |

## Fields to carry forward

Retain each legacy CivicInfo profile as a source link. The numbers in the table identify the profile in the original record. Preserve the original spelling as an alias wherever it differs from the municipal display name. Store a dated copy of disputed or superseded contact values with their source. Use verified current contact details for display. An empty email, photo or office list on one side should never clear a populated value on the other.

| Official | CivicInfo profile | What to transfer or reconcile |
| --- | ---: | --- |
| Kermit Dahl | 7278 | Keep the mayoral photo on 97757 and the alias Kermit H Dahl. Carry forward the city office entry from 70942, including 301 St. Ann’s Road. The mayoral email on the two records differs only in capitalization. [Council record](https://www.campbellriver.ca/government/news/2026-11-03-council-highlights-november-2-2026) |
| Jason Lum | 7294 | Keep 72010 and its councillor contacts as history. The mayor’s page confirms 8550 Young Road and 604-793-2900. Use the mayor’s current photo, email contact link and profile 2082. The saved link on 97767 points to profile 2083, now Sue Knott’s. Keep the old councillor email as historical unless confirmed for the mayor. [Mayor’s profile](https://www.chilliwack.com/main/page.cfm?id=2082) · [Profile 2083](https://www.chilliwack.com/main/page.cfm?id=2083) |
| Wendy Morin | 9677 | Transfer the alias Wendy E Morin, wmorin@courtenay.ca and the legacy city office entry with its source. Replace the stale contact-council link with the current directory, which gives 250-334-4441. Keep 250-897-5568 with the old office record. [Council directory](https://www.courtenay.ca/city-hall/mayor-and-council) |
| Jag Gill | 7771 | Link both offices to politician 39959. Keep the previous councillor office at 8645 Stave Lake Street and its number on 71221. Use the mayor’s published 604-832-9488 and the shared municipal email. Check the portrait against the mayor’s entry when updating the saved councillor-era image. [Mayor and council](https://www.mission.ca/council-government/mayor-council) |
| Jim Hanson | 9999 | Transfer the alias Jim M Hanson and the district mailing address from 70856. The two telephone entries normalize to 604-984-7555. Preserve their office labels and publish the number once for the same contact. Keep the matching individual email and the district’s council link. [District council](https://www.dnv.org/government-administration/mayor-and-councillors) |
| Nancy McCurrach | 7483 | Preserve the municipal spelling, email, portrait and individual profile. Carry over the city hall address at 2580 Shaughnessy Street. The current profile gives 604-968-4563. Retain the legacy number 778-222-8896 with its source as historical. [Councillor profile](https://www.portcoquitlam.ca/our-government/city-council/councillor-nancy-mccurrach) |
| Al Anderson | 7895 | Transfer Allen Anderson as an alias and anderson@tofino.ca from 71063. Keep the portrait from 97807 and the municipal office contact described below. [Council directory](https://tofino.ca/your-government/council/mayor-council/) |
| Ali Sawyer | 14933 | Transfer Ali Elizabeth Sawyer as an alias and sawyer@tofino.ca from 71065. Keep the portrait from 97806 and the municipal office contact. [Council directory](https://tofino.ca/your-government/council/mayor-council/) |
| Sarah Sloman | 14935 | Transfer Sarah Rae Sloman as an alias and sloman@tofino.ca from 71066. Keep the portrait from 97805 and the municipal office contact. [Council directory](https://tofino.ca/your-government/council/mayor-council/) |
| Kat Thomas | 14936 | Transfer Kat Rae Thomas as an alias and thomas@tofino.ca from 71068. Keep the portrait from 97809 and the municipal office contact. [Council directory](https://tofino.ca/your-government/council/mayor-council/) |
| Kari Gares | 11672 | Keep Kari L. Gares and the old office contact on councillor record 71188. Link the mayoral seat to the same person. Use the current mayoral portrait, kgares@vernon.ca and 250-306-4655. Retain the earlier councillor portrait and 250-545-1361 with their original source. [Mayor and council](https://www.vernon.ca/government-services/mayor-council) |
| Rick de Jong | 7921 | Keep the city’s display spelling and parse the name as Rick / de Jong. Preserve the differently capitalized name and email for matching. The city lists 778-214-0174 for Rick and 778-797-2210 for council. Use 3731 Old Okanagan Highway, V4T 0G7 for mail and retain 2760 Cameron Road as historical. [Council contacts](https://www.westkelownacity.ca/city-hall/mayor-and-council/contact-mayor-and-council/) |
| Arthur De Jong | 8143 | Keep the individual email and office entry on 71642. Bring over the portrait and council organization from 97814, retain its municipal contact-page link and add the individual’s council listing. Use Arthur / De Jong and retain Arthur DeJong as an alias. The directory gives 604-935-8225 as his contact. Keep the legacy office number separately with its source. [Council directory](https://www.whistler.ca/mayor-council/your-council/) |

Tofino’s four legacy records give PO Box 9 and the same office number, 250-725-3229. The district directory also gives the street address, 121 Third Street. Keep the mailing address and number as a municipal office contact associated with each seat. Each councillor retains their own individual email and portrait. [District directory](https://tofino.ca/your-government/council/mayor-council/)

## Relationships and acceptance checks for a future migration

1. **Inventory the references for each pair.** Record each representative’s current politician, municipality, office, term dates if present, and the two person profiles. Count incoming references by table and key in the YouCount backend and check application references to public IDs. The public representative feed exposes the person link and the geographic boundary. It does not expose the full database relationship graph. If the inventory shows another person, an independently meaningful term, or a public ID that cannot be redirected, keep that part of the pair separate for review.
2. **Attach each reference to the right entity.** Repoint person-level references to the proposed surviving politician, including every representative belonging to that person across offices and levels of government. Reconcile candidate, biographical, media or external-ID links if present and keep their source identifiers. Move references to the current seat to the chosen representative. Preserve links to a specific term, vote or appointment on the original historical seat if present. For same-office pairs with distinct terms, preserve both terms and let historical ID lookups resolve to the original term. Add a current-seat alias only where the data service can distinguish that lookup from a historical one. For the three promotions, the former councillor IDs must still resolve to their own offices under the same surviving person.
3. **Preserve public lookups and data shape.** Save the old-to-new person mapping and any representative aliases in the owning data service. Preserve original source records and URLs. Keep the same municipality boundary and related URL, which agree on both sides of all 13 pairs. Use the council-specific organization for the active seat. For Whistler this means assigning `whistler-municipal-council` to 71642. Emit the original flat `quick_links` entries and `offices[].postal` for legacy `post` values. Compare links by destination and contacts by office, purpose and normalized value.
4. **Verify a dry run before applying it.** Capture the original rows and links, process each pair atomically, and check the reference counts, historical term assignments, aliases, transferred fields and current-seat lookups. Keep a reversible mapping and a copy of the original relationships for each pair. A repeat run should make zero additional changes. Recompute the BC diff and check that each of the 13 officials has one current seat, the three former councillor records retain their histories, and the service decisions below agree with the current audit. A duplicate consolidation must never appear as a person's departure.

The four service records are outside this duplicate merge. John Ranta (71781), Christine Añonuevo (71379) and Knut Bjorndal (71472) have confirmed departures in the December 2 audit. Christine Mackenzie (71475) remains pending. [Evidence for the four service records](bc-municipal-followup-17.md#further-evidence-for-the-four-service-records)
