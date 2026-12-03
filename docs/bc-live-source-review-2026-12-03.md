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
| Clinton | The council biographies still list the previous mayor. | [Council biographies](https://village.clinton.bc.ca/local-government/your-council/council-biographies/) |
| Gold River | The full 2026 list appears only in a fixed group photo caption; the contact list is incomplete or contains former members. | [Council page](https://goldriver.ca/village-hall/council/) |
| Grand Forks | The municipal council page is for the previous term and conflicts with 2026 election results. The existing election scraper retains its special ballot-name checks. | [Council page](https://www.grandforks.ca/city-hall/city-council/) |
| Hazelton | The municipal page lists members of the previous council; its names conflict with the 2026 results. | [Council page](https://hazelton.ca/village-office/mayor-and-council/); [BC Gazette results](https://www.bclaws.gov.bc.ca/civix/document/id/bcgaz1/bcgaz1/535971132) |
| Port Edward | The municipal page lists Knut Bjorndal as mayor and Dan Franzen as councillor, while its 2026 results declare Franzen elected mayor. | [Council page](https://www.portedward.ca/municipal-hall/mayor-and-council); [municipal election results](https://www.portedward.ca/alerts/election_results/168) |
| Vancouver | The council page returned HTTP 403 to this scraper environment. The city's open-data contacts endpoint is reachable but still lists Ken Sim as mayor and Pete Fry as councillor, conflicting with the 2026 inauguration. A one-time announcement cannot track subsequent changes. Vancouver's existing scraper also returns Park Board commissioners; any replacement must retain those records. | [Council page](https://vancouver.ca/your-government/mayor-and-council.aspx); [open-data endpoint](https://opendata.vancouver.ca/api/explore/v2.1/catalog/datasets/elected-officials-contact-information/records?limit=100); [inauguration](https://vancouver.ca/news-calendar/vancouver-mayor-and-council-officially-sworn-in-today-nov-2026.aspx) |
| Kelowna | The current council page returned HTTP 403 to this scraper environment. The official election announcement is a fixed result, not a changing council directory. | [Council page](https://www.kelowna.ca/city-hall/council/our-council); [official election result](https://www.kelowna.ca/node/614777) |
| Keremeos | The Node runtime cannot verify the site's TLS certificate chain. Certificate validation remains enabled. | [Council page](https://www.keremeos.ca/council-contact) |
| Kimberley | The profile headings lack role labels, so unrelated headings can be mistaken for councillors. | [Council page](https://www.kimberley.ca/council/mayor-council) |
| Lake Cowichan | The council page includes a former member; the new roster was found only in fixed inaugural minutes. | [Council page](https://www.town.lakecowichan.bc.ca/councillors.php); [inaugural minutes](https://www.lakecowichan.ca/dl/5c%2026-11-03INAUG.pdf) |
| Logan Lake | The council page includes former members; the newer list is a one-time announcement. | [Council page](https://loganlake.ca/your-municipality/mayor-council/); [inauguration](https://loganlake.ca/news-releases/welcoming-the-2026-2030-district-of-logan-lake-council/) |
| Masset | The current-term council page returned HTTP 403 to the Node runtime. | [Council page](https://www.masset.ca/government/mayor-and-council/2026-2030-council) |
| Merritt | The list on the former website matches the 2026 results, but the current site no longer links to that directory and its future maintenance is unverified. | [Former council page](https://old.merritt.ca/council/); [current council page](https://www.merritt.ca/council/) |
| New Denver | The municipal council page returned HTTP 403 to the Node runtime. | [Council page](https://newdenver.ca/village-business/mayor-and-council/) |
| Okanagan Falls | The newly incorporated municipality has an election announcement but no verified dynamic municipal directory. | [Election announcement](https://rec.rdos.bc.ca/newsandevents/rdos-news/electoral-area-news/area-i-skaha-west-kaleden-and-apex/article/5960) |
| Pemberton | The municipal site returned HTTP 403; the current roster was found only in a fixed meeting report. | [Meeting report](https://www.pemberton.ca/government/about-the-village-of-pemberton/news/post/council-meeting-highlights-november-3-2026) |
| Port Alice | The council page includes the former mayor; the new list was found in meeting records. | [Council page](https://portalice.ca/town-hall/mayor-council/); [meeting record](https://portalice.ca/wp-content/uploads/2026/11/Council-Meeting-Agenda-Nov-25.pdf) |
| Port Clements | The municipal directory contains former members; the current list was found in inaugural minutes. A later municipal report uses Norman Gould where the inaugural minutes use Ian Gould, so the identity remains under review. | [Council page](https://portclements.ca/municipal-government/mayor-and-council/); [inaugural minutes](https://portclements.ca/wp-content/uploads/2026/11/23-November-2-2026-Inaugural-Council-Meeting-Minutes.pdf) |
| Spallumcheen | The council page is marked 2022–2026, even though the previous councillors were re-elected. | [Council page](https://www.spallumcheentwp.bc.ca/our-council/mayor-and-council.htm) |
| Terrace | The council page is marked for 2022–2026. | [Council page](https://www.terrace.ca/city-hall/mayor-council) |
| Vanderhoof | The municipal contact directory includes former members; a single meeting's attendance may omit sitting members. | [Contact directory](https://www.district.vanderhoof.ca/municipal-hall/contact/); [meeting minutes](https://vanderhoof.civicweb.net/document/99667/2026-11-09%20RCM%20DRAFT.pdf?handle=E2939D063D074594832FC8C4CDD71CF4) |
| West Vancouver | The council page returned HTTP 403 to this scraper environment. | [Council page](https://www.westvancouver.ca/mayor-council) |
| Williams Lake | The council page lists the previous term; the inaugural announcement is a fixed event. | [Council page](https://www.williamslake.ca/218/Mayor-Council); [announcement](https://www.williamslake.ca/m/NewsFlash/Home/Detail/1030) |

For these cases the existing data and uncertain IDs remain protected. If a
municipality updates its page or grants ordinary access, verify the complete
roster, its current-term context, contacts and identity matching before
switching the registered source and rerun the full BC comparison.
