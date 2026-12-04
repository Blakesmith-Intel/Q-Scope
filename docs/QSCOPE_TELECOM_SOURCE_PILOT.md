# Q-Scope telecommunications — initial source pilot
Approved scope: Telstra, Optus and Vodafone only. Current unplanned service disruptions, including voice, mobile data, fixed service and expressly confirmed emergency-call disruption. Exclude planned maintenance, individual faults, crowd reports, media/social scraping and speculative coverage estimates. No additional providers or paid/credentialed sources.

## Official source inventory
- Telstra: https://www.telstra.com.au/outages
- Optus: https://www.optus.com.au/living-network/service-status (links public SpatialBuzz checker)
- Vodafone: https://www.vodafone.com.au/network/status
- ACMA: https://www.acma.gov.au/industry-rules-outage-registers — historical resolved major/significant local outage register requirements, not a complete live feed.
- Historical validation: https://www.telstra.com.au/outages/outage-register ; https://www.optus.com.au/living-network/service-status/national-outage-register ; https://www.vodafone.com.au/network/status/outage-register .

One-off browser probe observes normal public network requests, endpoint paths, methods, response schema, query parameter names only; no query values, cookies, authentication headers, customer addresses or record bodies retained. No guessed endpoints, address sweeps, rate-limit bypass, logins, or fault submissions. Successful landing-page or HTTP retrieval alone is not evidence of usable active outage coverage. Validate positive unplanned incident, explicit current/restored status, reference, affected locality/geometry, public anonymous repeatability, and source freshness before production. Historical registers only support test fixtures.

## Intended operator presentation
Existing consolidated LGA report: confirmed provider outage counts and clickable details (provider, locality, affected service, official link, last checked). Reuse numeric telecomCount sort hook. Deduplicate by provider incident ID per LGA; never infer unique impacted people from service counts or site points, and never distribute cross-LGA totals. Nil reported means no confirmed notice retrieved, not proof of functioning network; established source failures separately Data unavailable. Distinguish verified emergency call impact from ordinary voice outages. Prefer single cached lightweight snapshot if public access is confirmed. No changes to live map, water, road, power, wallboard, relay or scheduled data collection during feasibility trial.

## Second-stage public retrieval validation

Run 47389383770 completed. Telstra public landing page HTTP 200, observed GET https://prod.okapi.ogw.evolve.okapi.telstra.com/tcom-ext/v1/outages/global-outage with state query parameter; JSON data.last_updated and data.mass_events (empty at test). This is a major-outage list, not local coverage; anonymous direct fetch and state scope still unverified. The second probe records only allowed state codes, tests the exact observed URL independently without session headers, and attempts one normal Townsville QLD suburb lookup (no address sweep). Optus landing page 403; official page links https://opt-au.spatialbuzz.net/cust/6E867DF0/au-opt-integration-health-iframe-src.html ; test published checker directly without copied session IDs. Vodafone landing page 503; no live endpoint found. Telstra enterprise Outage API is a separate customer offering and is not included. No operational data until positive incident and locality evidence are verified.

## Scope decision — 5 December

Second probe 47389943984: Telstra major-outage response HTTP 200 but mass_events empty; independent anonymous GET and local lookup were not exercised (state/UI selectors did not match). Optus direct published SpatialBuzz checker HTTP 200, global notice response JSON, but dynamic public-checker sessions use token-bearing routes; not a verified credential-free standalone incident feed. Vodafone HTTP 503 twice, no verified source. Operator approved stopping Vodafone investigation; no further automated requests to Vodafone. Explicitly show Vodafone not included in report, not Nil reported. Final narrow public form probe uses a single Townsville locality per provider, sanitizes customer/auth path segments, does not copy session tokens into direct requests. Positive event schema and LGA allocation remain unproven; no fabricated outage counts.

## National/region coverage decision test

Run 47390450432 established Telstra uses state=NAT for its public national major-outage query. Prior independent request was skipped because NAT was missing from the allowlist. The exact observed URL is now tested in a standalone anonymous GET before any browser action; no keys, cookies or copied session headers. Optus public checker successfully searched Townsville but used a location-specific token-bound POST. Inspect public configuration's layer names and visible map zoom controls for a broader published incident layer; ordinary zoom out only, no manipulated radius parameters, guessed API routes or locality sweep. Even a successful empty national response does not prove local or LGA coverage. Vodafone excluded. No production integration until evidence supports it.
