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
