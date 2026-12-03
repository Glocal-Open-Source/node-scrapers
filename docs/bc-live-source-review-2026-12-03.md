# BC municipal live-source review — December 3, 2026

The scheduled refresh polls current municipal directories where they can be
verified. Election results are the fallback for a municipality that has no
usable current directory. A successful election-result scrape does not imply
that later vacancies or by-elections have been captured. The public JSON shape
does not change; `currentSource` identifies the source actually used.

The following sources need fresh evidence before they can replace the election
fallback. A full number of names alone is insufficient to establish currency.

| Municipality | Finding | Evidence |
| --- | --- | --- |
| Alert Bay | The council page lists the previous mayor; only an individual meeting record was found for the new council. | [Council page](https://www.alertbay.ca/council-news); [meeting record](https://alertbay.civicweb.net/document/10941) |
| Ashcroft | The municipal council page is labelled for the 2022 term. | [Council page](https://ashcroftbc.ca/governance/council/) |
| Cache Creek | The municipal council page still labels its list as the 2022 election and identifies John Ranta as mayor. The 2026 mayoral result names Wendy Coomber. | [Council page](https://cachecreek.ca/council); [2026 recount report](https://cfjctoday.com/2026/10/19/cache-creek-council-election-recount-finds-miscounted-tiebreaking-vote/) |
| Chase | The council page still lists the previous mayor. | [Council page](https://chasebc.ca/council-meetings) |
| Clinton | The council biographies still list former councillor David Park and omit newly elected Jessica Lawrence. | [Council biographies](https://village.clinton.bc.ca/local-government/your-council/council-biographies/); [election report](https://cfjctoday.com/2026/10/18/newcomer-lawrence-acclaimed-to-clinton-council-along-with-incumbent-mayor-stanke-three-councillors/) |
| Grand Forks | The municipal council page is for the previous term and conflicts with 2026 election results. The existing election scraper retains its special ballot-name checks. | [Council page](https://www.grandforks.ca/city-hall/city-council/) |
| Hazelton | The municipal page lists members of the previous council; its names conflict with the 2026 results. | [Council page](https://hazelton.ca/village-office/mayor-and-council/); [BC Gazette results](https://www.bclaws.gov.bc.ca/civix/document/id/bcgaz1/bcgaz1/535971132) |
| Port Edward | The municipal page lists Knut Bjorndal as mayor and Dan Franzen as councillor, while its 2026 results declare Franzen elected mayor. | [Council page](https://www.portedward.ca/municipal-hall/mayor-and-council); [municipal election results](https://www.portedward.ca/alerts/election_results/168) |
| Vancouver | The council page returned HTTP 403 to this scraper environment. The city's open-data contacts endpoint is reachable but still lists Ken Sim as mayor and Pete Fry as councillor, conflicting with the 2026 inauguration. A one-time announcement cannot track subsequent changes. Vancouver's existing scraper also returns Park Board commissioners; any replacement must retain those records. | [Council page](https://vancouver.ca/your-government/mayor-and-council.aspx); [open-data endpoint](https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/elected-officials-contact-information/records?limit=100); [inauguration](https://vancouver.ca/news-calendar/vancouver-mayor-and-council-officially-sworn-in-today-nov-2026.aspx) |
| Kelowna | The current council page returned HTTP 403 to this scraper environment. The city-owned ArcGIS contact dataset is reachable but was last modified in 2023 and still lists former councillors. The official election announcement is a fixed result, not a changing council directory. | [Council page](https://www.kelowna.ca/city-hall/council/our-council); [ArcGIS metadata](https://www.arcgis.com/sharing/rest/content/items/9333b66380424479816685a9fe44f06f?f=json); [official election result](https://www.kelowna.ca/node/614777) |
| Lake Cowichan | The council page includes a former member; the new roster was found only in fixed inaugural minutes. | [Council page](https://www.town.lakecowichan.bc.ca/councillors.php); [inaugural minutes](https://www.lakecowichan.ca/dl/5c%2026-11-03INAUG.pdf) |
| Logan Lake | The council page includes former members. Its meeting membership directory supplies only surnames, which cannot reliably identify a same-surname successor or provide a new member's full name. | [Council page](https://loganlake.ca/your-municipality/mayor-council/); [meeting directory](https://loganlake.civicweb.net/portal/members.aspx?id=20); [inauguration](https://loganlake.ca/news-releases/welcoming-the-2026-2030-district-of-logan-lake-council/) |
| Masset | The current-term council page returned HTTP 403 to the Node runtime. | [Council page](https://www.masset.ca/government/mayor-and-council/2026-2030-council) |
| Merritt | The former website's list matches the 2026 election, but the current site no longer links to it. A new-domain candidate page also matches, but is dated before the election, contains placeholder biographies and is not linked from current government navigation; continued maintenance is unverified. | [Former council page](https://old.merritt.ca/council/); [candidate page](https://www.merritt.ca/mayor-council/) |
| Pemberton | The municipal site returned HTTP 403 to the scraper. Its indexed council page omits newly elected James Linklater and includes an explicitly unofficial cat; it cannot establish a complete current council. | [Council page](https://www.pemberton.ca/government/council-meetings/mayor-council); [meeting report](https://www.pemberton.ca/government/about-the-village-of-pemberton/news/post/council-meeting-highlights-november-3-2026) |
| Port Alice | The council page includes the former mayor; the new list was found in meeting records. | [Council page](https://portalice.ca/town-hall/mayor-council/); [meeting record](https://portalice.ca/wp-content/uploads/2026/11/Council-Meeting-Agenda-Nov-25.pdf) |
| Port Clements | The municipal directory contains former members; the current list was found in inaugural minutes. The minutes identify Councillor Ian Gould and signing officer Norman Ian Gould, resolving the name variant, but the old directory is still unsuitable for live updates. | [Council page](https://portclements.ca/municipal-government/mayor-and-council/); [inaugural minutes, page 9](https://portclements.ca/wp-content/uploads/2026/11/24-November-16-2026-Regular-Council-Meeting-Agenda-Package.pdf#page=9) |
| Terrace | The council page is marked for 2022–2026. | [Council page](https://www.terrace.ca/city-hall/mayor-council) |
| Vanderhoof | The municipal contact directory includes former members; a single meeting's attendance may omit sitting members. | [Contact directory](https://www.district.vanderhoof.ca/municipal-hall/contact/); [meeting minutes](https://vanderhoof.civicweb.net/document/99667/2026-11-09%20RCM%20DRAFT.pdf?handle=E2939D063D074594832FC8C4CDD71CF4) |
| West Vancouver | The council page returned HTTP 403 to this scraper environment. | [Council page](https://www.westvancouver.ca/mayor-council) |
| Williams Lake | The council page lists the previous term; the inaugural announcement is a fixed event. | [Council page](https://www.williamslake.ca/218/Mayor-Council); [announcement](https://www.williamslake.ca/m/NewsFlash/Home/Detail/1030) |

For these cases the existing data and uncertain IDs remain protected. If a
municipality updates its page or grants ordinary access, verify the complete
roster, its current-term context, contacts and identity matching before
switching the registered source and rerun the full BC comparison.
