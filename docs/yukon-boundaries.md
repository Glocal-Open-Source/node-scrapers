# Yukon electoral boundaries

The 2025 Yukon election used 21 electoral districts under the 2024 Electoral
District Boundaries Act. Many boundaries changed, including some districts whose
names stayed the same. [Elections Yukon's 2025 maps](https://electionsyukon.ca/en/electoral-districts-21)
and the [Yukon open data](https://open.yukon.ca/en/data/yukon-electoral-districts)
describe the current districts and their geometry.

On December 3, 2026, YouCount's
[`boundary-sets` API](https://www.youcount.ca/boundary-sets/?limit=1000)
listed one Yukon set, [`yukon-electoral-districts`](https://www.youcount.ca/boundaries/yukon-electoral-districts/?limit=1000),
containing the 19 old districts. It does not include Whistle Bend North,
Whistle Bend South, Marsh Lake-Mount Lorne-Golden Horn,
Watson Lake-Ross River-Faro, Southern Lakes, or Takhini. Neither these missing
names nor a surviving name proves equivalence to an old geometry.

The Yukon scraper therefore emits current district names without inventing
boundary URLs or attaching the obsolete map. Import the current official
geometries into YouCount and verify the returned boundary set and slugs before
enabling boundary enrichment for Yukon. The old boundary data remains available
for historical records; it is not a current map.
