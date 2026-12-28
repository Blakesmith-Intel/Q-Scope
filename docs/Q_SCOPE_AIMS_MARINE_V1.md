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
  every 15 seconds; independent refresh and status, no new panel. AIMS refresh
  every 10 minutes: one small direct GET, no additional relay traffic.
- No changes to BoM, rainfall/AEP, flooding, radar, cyclone warning, impact or
  activation logic. AIMS is supplementary context, not a warning or a substitute
  for BoM safety-critical products; research station exposure/design may differ.
- Darwin and Ningaloo intentionally excluded. Review newly published station
  IDs before adding them.

## Future expansion

A tested station detail endpoint returned 12-hour series for maximum wind over
10 minutes and cumulative rainfall. Their aggregation windows, gust definition
and rainfall reset behaviour must be verified before integration with official
gust/day maxima or rainfall/AEP. No derived rainfall, historical maximum or
pressure tendency is presented as part of this initial integration.
