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
