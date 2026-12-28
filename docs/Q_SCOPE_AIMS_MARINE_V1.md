# AIMS complementary marine observations

## Verified live source (28 Dec 2026 AEST)

The AIMS portal uses the anonymous public JSON endpoint
`https://api.aims.gov.au/weather/latestreadings`. A live GET returned HTTP 200,
`Access-Control-Allow-Origin: *`, 13 stations, 11 Queensland/Torres Strait.
The registered Data Platform API is not required. Source: Australian Institute
of Marine Science (AIMS), https://weather.aims.gov.au/#/overview.

The existing Q-Scope relay returned 141 BoM IDQ60920 stations. This is a
nearest-coordinate comparison (great-circle distance), NOT identity matching.
Reviewed AIMS station IDs are retained with source-specific keys and actual
coordinates; proximity is neither grounds to merge nor a substitute observation.

| AIMS station | ID | Nearest BoM wind station | Distance km |
|---|---:|---|---:|
| Bramble Cay | 2381 | Horn Island | 236.4 |
| Masig Island | 2601 | Horn Island | 152.2 |
| Hardy Reef | 6 | Hamilton Island Airport | 73.0 |
| Davies Reef | 4 | Alva Beach | 71.3 |
| Agincourt Reef Number 3 | 1 | Low Isles Lighthouse | 52.8 |
| Lizard Island | 1166 | Cape Flattery | 34.9 |
| Yongala | 1165 | Alva Beach | 22.3 |
| Cleveland Bay | 3 | Townsville Aero | 18.5 |
| Square Rocks | 5 | Rosslyn Bay NTC AWS | 12.0 |
| Thursday Island | 921 | Torres Strait NTC AWS | 4.9 |
| Heron Island | 130 | Heron Island Res Stn | 2.6 |

## Operational contract

- AIMS overlay off by default, in existing Layers menu; all reviewed sites,
  independent source badges, mean-wind marker colour based on verified
  10-minute mean thresholds used in Q-Scope (not an official warning).
- Mean wind km/h, direction, station air pressure hPa, air/water temperature °C,
  each with its own observation time and quality. Link to original station
  including its history and instrumentation. Do not infer mean sea-level
  pressure or common sensor height/depth.
- QC numeric value only; Good and Probably Good allowed, latter identified in
  details. Source/sensor offline, bad QC, unsupported units, future beyond five
  minutes, and readings older than 30 minutes excluded from current summaries.
  Source fetch failure must not display a verified nil. Last available readings
  only while individually current; no fabricated values.
- Wallboard Wind summary alternates BoM daily gust and AIMS marine mean/pressure
  every 15 seconds on the common dashboard presentation clock; independent refresh and status, no new panel. AIMS refresh
  every 10 minutes: one small direct GET, no additional relay traffic.
- No changes to BoM, rainfall/AEP, flooding, radar, cyclone warning, impact or
  activation logic. AIMS is supplementary context, not a warning or a substitute
  for BoM safety-critical products; research station exposure/design may differ.
- Darwin and Ningaloo intentionally excluded. Review newly published station
  IDs before adding them.

## Rainfall extension (28 December 2026)

The AIMS station table at `https://weather.aims.gov.au/#/table/{site_id}`
uses the public `https://api.aims.gov.au/weather/station/{site_id}` JSON
endpoint. All eleven station details were successfully fetched and
RainAccumulation (mm) sensor-series IDs were checked. The portal's seven-day
hourly table contains NoQaqc records; these were inspected only to establish
reset schedules, never used to calculate current operational totals.

Ten station counters reset after the 09:00 AEST closing record, with the
09:10 record being the first of the new reporting day. Evidence includes
Lizard Island's 193.2 mm at 09:00 followed by 0 mm at 09:10, and
Agincourt Reef's 22.7 mm followed by 0 mm. Masig Island's 09:10 value
can exceed the earlier day's closing total, so detecting resets only by
falling readings is invalid. Yongala's seven-day record instead shows
its counter falling between 19:00 and 20:00 AEST; the 09:00 baseline must
be subtracted from a complete, non-decreasing QC'd 10-minute sequence.
If that baseline, a complete sequence or a verified non-reset interval
is missing, report since-9-am unavailable, not zero.

- Rolling last hour: exactly six ten-minute intervals ending at the latest
  verified station observation. Compute counter differences and account
  for the reviewed 09:00 rollover; unexpected decreases, missing values,
  duplicate timestamps, stale or bad-quality records invalidate the period.
- Since 9 am: reviewed AIMS daily counter (not a sum of samples), excludes
  yesterday's closing reading and unexpected same-day counter decreases.
  Yongala uses the different baseline method described above.
- Map: independent AIMS rainfall toggle, period selector, source-labelled
  mm marker, clickable station detail with both periods and direct source
  table link, plus all-station report. No mixing with BoM station identifiers.
- Dashboard: existing Rain gauges tile rotates between BoM and the two
  AIMS observation periods on the common 15-second clock; independent countdown and per-period coverage.
  No new panel and no alterations to BoM rain or AEP logic.
- AIMS rain refresh: 11 station-detail requests, at most three in flight,
  every ten minutes while visible; no polling when map rainfall/report is
  inactive. Failures shown as unavailable, not zero.
- Live audit at 16:50 AEST: Agincourt Reef 34.1 mm since 9 am, 0.7 mm last
  hour; Masig Island 22.1 mm since 9 am; all eleven stations provided both
  verified periods at the audit time. Source: Australian Institute of Marine
  Science (AIMS).

No pressure tendency enhancement is included. AIMS rainfall is not included
in BoM AEP rarity: offshore cells and source-specific IFD suitability have
not been validated. The BoM products and associated warnings remain unchanged.
