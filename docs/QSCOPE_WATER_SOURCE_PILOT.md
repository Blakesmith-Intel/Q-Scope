# Q-Scope water source pilot — 5 December 2026

This branch is a source feasibility check only. It does not change the production report, relay, map or wallboard. No new polling schedule or source credentials.

* Redland City Council: official current interruption register, published notice references, location and planned/unplanned category. Reject count mismatches, changed notice formats and pagination; exclude planned works and sewerage.
* Tablelands Regional Council: dedicated ongoing boil-water notice register. Initial adapter deliberately only recognises the explicit Ravenshoe property-specific advisory; any change is a review-required failure, not an all-clear. No private addresses or assumed town-wide coverage.
* Unitywater: official current outages section separated from completed and future work. Pilot collects section evidence only; no operational allocation until official locality/LGA mapping and completeness are verified.

Sources:
- https://www.redland.qld.gov.au/Water-supply-and-sewerage/Water-outages
- https://www.trc.qld.gov.au/services-and-facilities/water/bwn/
- https://www.unitywater.com/faults-and-outages/check-for-outages
- https://www.health.qld.gov.au/public-health/industry-environment/environment-land-water/water/quality/drinking

Quality advisories and unplanned supply interruptions require separate coverage states. A missing/unavailable feed must never produce zero or an assertion of safe drinking water. No automatic expiration of a public-health advisory based only on an estimated end time. Retrieval timestamp is not publisher issue time.

Next gate: inspect actual GitHub runner retrieval and parser evidence, then design bounded publication and operational integration. Unverified providers remain not integrated.

## Verified retrieval and approved presentation (5 December)

Run 47378957575 passed all six parser fixtures. Actual retrieval: Tablelands quality notice successfully parsed; Unitywater current section accessible (one unplanned label, LGA allocation not verified); Redland HTTP 403. No operational data publication yet.

Keep the statewide table water column short: e.g. "1 drinking-water advisory", "1 unplanned supply disruption", "None reported in monitored sources", "Unavailable", "Not monitored". Individual LGA detail: two headings, **Water supply** and **Drinking-water advisories**; plain notice type, affected locality or explicitly limited property scope, source link and checked time. Never infer customer counts, suburb-wide impacts or safe drinking water. Positive notices remain distinct from supply status. Use one coverage note rather than technical status suffixes. A provisional 30-minute pilot freshness threshold applies to checked evidence, not to the advisory itself; stale evidence is unavailable, never an automatic all-clear. The presentation model is tested in isolation before production wiring; the source evidence remains non-operational.

## Guardian common-platform investigation

Pause expansion of individual council adapters until common public retrieval has been assessed. Authoritative inventory: https://www.qld.gov.au/community/disasters-emergencies/disasters/resources-translations/local-government-disaster-dashboards ; government locality/URL companion: https://www.getready.qld.gov.au/during/find-your-local-council . QRA reports 71 QIT Plus dashboards; this does not establish water module coverage. Public landing pages confirmed for Tablelands, Redland, Burdekin and Richmond; shared-host Barcaldine included as a contrasting sample. Browser probe records only normal public page fetch/XHR paths, status and JSON structure, checks displayed water category controls, and captures no authentication credentials or personal record bodies. No guessed endpoints, no production polling, no login, no live integration. Compare actual response schemas and source-specific water availability before selecting one shared adapter. If a public water module is absent, do not interpret this as zero notices. Keep operator labels unchanged: supply disruption and drinking-water advisory, locality and official notice link.

## Approved hybrid source pathway

Run 47382172670 confirmed all five Guardian public dashboards responded. GET endpoints observed: legacy /dashboard/imsBulletin and /dashboard/dashOutages; newer /dashboard/bulletin and /dashboard/outages. Redland did not request the bulletin endpoint in the probe. No positive water notice found, including Tablelands where the official council register has an active advisory. Guardian empty feeds therefore never establish water coverage. The hybrid collector uses a fixed tested subset of the government dashboard directory, bounded parallel anonymous GETs (four workers), one evidence JSON combining providers and Guardian, no browser automation in the collector and no Facebook or other social-media scraping. It validates collections and records candidate field names for review, but deliberately does not publish unverified keyword matches. A direct anonymous retrieval test is required because browser success does not establish server-to-server access or CORS. Positive verified provider notices remain the only operational candidates. No production schedule or publication until the collection and positive Guardian record schema are verified. Initial coverage gaps are accepted. Presentation remains the existing two-category model; dashboard coverage failure cannot override a confirmed provider notice.

## Sunwater positive advisory source (5 December)

User identified Clare; official alert https://www.sunwater.com.au/2026/12/03/boil-water-alert-clare-township-6/ confirms township-wide advice effective 3 December 2026 19:00 AEST. Source inventory https://www.sunwater.com.au/category/recreation-safety-alerts/ . Historical cancellation example https://www.sunwater.com.au/2026/01/23/boil-water-alert-clare-township-5/ . This is a rolling archive, not a complete active register; use positive and cancellation fixtures before production, never infer an all-clear from an empty page. Source trial now discovers official dated water notice links and checks Clare issue/lift wording; other locality mappings and pagination/cancellation discovery remain unverified. No production publishing or new schedule.
