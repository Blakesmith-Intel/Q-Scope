# Q-SCOPE — FAQ and troubleshooting

**Edition: 1 January 2027 AEST.** Operator support companion to the [current operator guide](OPERATOR_GUIDE_CURRENT.md).

Q-SCOPE is a browser-based situational-awareness viewer. It is not an issuing authority or a dispatch system. A missing, failed or stale data feed is not an all-clear. Where an operational decision depends on the information, consult the issuing authority.

## Start here: a 60-second check

1. Confirm you are on the [operational map](https://blakesmith-intel.github.io/Q-Scope/) or [wallboard](https://blakesmith-intel.github.io/Q-Scope/dashboard.html), not a saved screenshot or historical test page.
2. Check the affected panel or layer's source, last successful check, observation/issue time and countdown. These times have different meanings.
3. Confirm the layer, site, selected observation period and filter; keep the browser tab visible.
4. Open the original source link. Compare like-for-like timestamps and identifiers; do not assume that a blank Q-SCOPE display means nil.
5. If the source itself is available but Q-SCOPE remains wrong after its normal refresh, capture the evidence listed at the end of this guide.

## General display and data

### Why is a panel blank, unavailable, partial or stale?

- **No current warnings / confirmed nil:** a successful source check has verified the absence of relevant current items within its coverage.
- **Unavailable:** the required data could not be verified. No conclusion about the hazard can be drawn.
- **Partial:** only part of the expected dataset or source coverage has been confirmed.
- **Retained / stale:** Q-SCOPE is showing last-known evidence, not necessarily the current condition.
- **Updating… / paused:** retrieval is underway or a hidden browser tab has suspended updates.

Wait for the source's normal refresh; if it persists, check the original agency feed and report the source status and time. Do not repeatedly reload the entire application. If a new release has been announced, refresh or relaunch once to load the latest build.

### Why have the dashboard tiles stopped rotating?

Keep the dashboard tab visible and check that the browser has not suspended it. Rotating tiles share a 15-second presentation clock. The cyclone/flood tile always alternates, even when both faces show verified nil. Other single-page and verified-empty tiles remain static. Source refreshes are independent. A long warning may omit its area lists to fit; follow its original source link for full advice.

### Why did closing a menu not remove the mapped data?

Menu sections collapse controls only. Disable the specific map layer to remove its data. For overlapping markers, select the higher-severity marker or temporarily disable the competing layer.

### What should I do if the map is sluggish or unresponsive?

Allow the current source check to finish; reduce the number of simultaneously enabled overlays or additional radar sites. On a persistent failure, record the device/browser and enabled layers, then reload once. Do not mistake hiding the controls for disabling data requests.

## SDCC activation posture and warnings

### Where do LDMG and DDMG activation statuses come from?

Q-SCOPE checks public, read-only SDCC SAP ArcGIS layers every five minutes: [LDMG status](https://services-ap1.arcgis.com/4z1c8UDtmlbV0cw9/arcgis/rest/services/Local_Disaster_Management_Groups_LDMG_Boundary_Status_Url/FeatureServer/0) and [DDMG status](https://services-ap1.arcgis.com/4z1c8UDtmlbV0cw9/arcgis/rest/services/District_Disaster_Management_Groups_DDMG_Boundary_Status_Url/FeatureServer/0). Q-SCOPE does not sign in to EMS or the DM Portal. If direct retrieval fails, it uses the relay, a verified public mirror, and dated official council/QPS notices as applicable; previously verified values may be retained. Read their source and time qualifications.

### Why do two LGAs appear as one Torres Strait LDMG?

The verified joint LDMG covers Torres Shire and Torres Strait Island Regional LGAs. The display combines their names only when the constituent records report matching posture and provenance; conflicting or missing records remain explicitly unverified. Warning intersection results use the same name mapping without changing the official geometries.

### Does a missing LDMG or DDMG mean Stand Down?

No. Missing or unverified evidence is not an activation decision. A source-reported status or confirmed official notice is required. Stand Down is a formal reported posture, not an assumption from silence. Where a retained status differs from a current official notice, consult the authoritative source.

### Why is a severe weather or thunderstorm warning missing its polygon?

Warning text and geometry may publish independently, particularly on a reissue. Inspect the product ID, original issue time and map status. A qualified last-published boundary may remain while an update is pending; it is not the revised footprint. Use the official [BoM warnings](https://www.bom.gov.au/) if the updated geometry is not verified. Use the dedicated warning refresh control if needed.

### Why is flash flooding or a temporarily eased thunderstorm not listed on the wallboard?

The severe weather/thunderstorm tile displays only approved hazards explicitly named in the current official warning header: heavy rainfall, intense rainfall, damaging wind, large hailstones, giant hail, flash flooding and tornadoes. Narrative impacts such as rainfall leading to flash flooding are not separate header hazards. An official thunderstorm bulletin with no header phenomena whose opening forecast confirms temporary easing is omitted from the active count and rotation. This is a suspension, not an all-clear or a final cancellation; a new active issue returns automatically. Consult the original BoM warning for full advice.

### Why does a cyclone warning display without a track, or vice versa?

The warning/advice and forecast track are separate products. Missing or unavailable track imagery does not cancel a verified warning. Check the separate advice and track source status, and use the official BoM source. The issued watch/warning area is distinct from the forecast uncertainty extent. An amended track may supersede a previous edition without changing its nominal issue time.

### Why does the flood/cyclone tile alternate when neither hazard is active?
Both faces rotate on the shared 15-second clock. Each reports confirmed nil only after authoritative current source verification. The flood face independently checks the live Queensland BoM warning summary and the issued geographic snapshot; explicit final notices remove matching older active warnings. It can verify nil when the old empty snapshot is late. Initial and subsequent bulletins are classified immediately by their stated severity; ungraded flood warnings are General. Explicitly interstate-only bulletins are excluded, even from cached results; joint Queensland/interstate warnings remain eligible. Counts are exact integers of distinct listed bulletins; source gaps are qualified separately, never with a plus sign. Genuine source failure is reported as awaiting a current update. The separate flood gauge tile is not a warning count.

## Radar, lightning and observations

### Why are fewer than seven rain radar frames available?

The 30-minute loop uses up to seven actual five-minute frames, not fabricated replacements. A recent visit or delayed BoM publication can leave a gap. Allow genuine frame recovery. Extra radars have separate availability; Doppler is a separate scan history and not all sites supply it.

### Why is lightning not shown, or why do markers change colour?

Enable **Observed lightning** in Radar & Storm Analysis and check its opacity and source status. Markers persist through the 30-minute window and age relative to the displayed radar frame. Newest strikes use white on Satellite or charcoal on Street; older bands are purple. The legend differentiates strike types. Allow automatic refresh. Observed lightning is not comprehensive detection or an official warning.

### Why is 3-D reflectivity or a storm track different from BoM warnings?

The 3-D volume and tracked-storm projections are derived visualisations, not directly measured vertical radar structure or official warning areas. For safety decisions use the original BoM warning and official advice.

### Why does the flood gauge differ from another source?

Compare the same station ID, observation time and datum. A gauge's stage (minor/moderate/major) is distinct from a flood warning classification. A rapid-rise marker can expire when the qualifying trend stops; a bridge/crossing threshold is separately defined. Check the official gauge table. Do not infer road passability from a gauge alone.

## Rainfall and community impacts

### Why is the rainfall total different from the BoM number?

Match the station ID, timestamp and selected period: **Since 9 am AEST**, **Last hour**, or **24 hrs to 9 am**. The last is the completed reporting day, not a rolling 24 hours. At 9 am, the new reporting day starts; delayed reset verification can temporarily withhold a reading. Compare with the [BoM gauge information](https://www.bom.gov.au/qld/flood/).

### Why is an AEP label absent or Unrated?

A rainfall measurement can be valid without a verified design-rainfall benchmark for its location and duration. The label is rainfall rarity, not the measured millimetres or a flood warning. The operational table is BoM Rare: 1 in 100, 200, 500, 1,000 and 2,000. These are annual exceedance probability benchmarks, not a prediction of how often an event repeats. Since 9 am uses the next-longer published comparison duration if needed; last-hour and completed 24-hour totals use the exact published rows. Below comparison is not evidence the shorter event was non-rare. All 2,037 previous IFD cells have verified Rare reference data. Lady Elliot Island (039059) and Lucinda Point (032141) were missing previously too; measured totals are retained and the cells are marked Unrated (unverified) until the automatic collector retrieves an exact table. No neighbouring grid or estimate is substituted. Unrated and below benchmark do not enter the Rare pies. AIMS totals are supplementary and excluded from BoM AEP.

### Why is AIMS wind different from BoM?

The 11 Australian Institute of Marine Science (AIMS) marine monitoring stations and BoM stations are independent observations with different sites and timing. AIMS ten-minute mean wind is not the BoM gust; rainfall periods and data quality are also checked separately. Use the [AIMS station portal](https://weather.aims.gov.au/#/overview) for its source measurement.

### Why are power outage numbers or the top-five LGA list different?

Check the provider and its current publication time. Q-SCOPE retrieves unplanned Energex and Ergon incidents directly, then assigns each whole customer count once using the event geometry and official Queensland Government LGA boundaries. Cross-boundary customer splits are not available from the direct feeds, so the primary LGA receives the whole event. No third-party outage data is used. Unlocated or unavailable records remain unallocated or partial; customers are never counted twice and unavailable is not a verified nil. Provider statewide totals remain separate; the Top 5 cannot sum to the statewide total unless all affected customers happen to be in those five LGAs.

### Why is a road closure or water notice absent or still listed?

Road closure reporting uses unplanned closures to all traffic, with separate verified state-road ownership for the wallboard. A road warning does not necessarily mean full closure. Water notices depend on verified official public coverage and remain listed until an official lift/replacement is verified. Cross-check [QLDTraffic](https://qldtraffic.qld.gov.au/) or the responsible local provider; do not assume an old or missing notice is an all-clear.


## Report a persistent problem

Capture the following before contacting the Q-SCOPE maintainer through your normal support channel:

- A screenshot including the affected panel, map or report and its source/status footer.
- Date and time (AEST), browser/device, and whether the tab was visible.
- Data layer/product ID, site/station ID or LGA, selected filter and observation period.
- Exact mismatch or error, expected behaviour, and the original source URL and issue/check timestamp.
- Whether the problem persisted after the normal refresh and one page reload.

**Useful links:** [Full operator guide](OPERATOR_GUIDE_CURRENT.md) · [Map](https://blakesmith-intel.github.io/Q-Scope/) · [Wallboard](https://blakesmith-intel.github.io/Q-Scope/dashboard.html) · [BoM](https://www.bom.gov.au/) · [QLDTraffic](https://qldtraffic.qld.gov.au/).

## Recent operational refinements

### Why does the transport tile alternate, or show a service as unverified?
The existing road closure tile alternates with regional rail cancellations and MSQ warnings/port closures every 15 seconds. Multiple records page on successive visits; the map List buttons show all items, including those awaiting location verification. Only confirmed no-alternative incident-related rail cancellations and MSQ formal warning levels or explicit port closures qualify. Rail and maritime are retrieved centrally every ten minutes, with independent fallback. A fresh complete empty result displays “No current cancellations” or “No current warnings”; a failed check or data older than 20 minutes is unverified, not zero. Aviation is excluded pending approval.

### Why are some rainfall gauges absent from the HTML export?

Both rainfall HTML reports are Queensland-only. The verified station ID and coordinates must match the state-jurisdiction register. Interstate and location-unverified stations remain available to monitor but are omitted from exported operational reports. The report displays exclusion counts. The Rare dashboard reports the verified catchment of the highest rainfall gauge for each period; unavailable catchments are not guessed.

The flood gauge dashboard omits ordinary below-minor, unverified and stale stations from both the chart and ranking; qualifying verified crossing or rapid-rise/elevated signals can still be shown below minor. Source health is shown separately; this does not change map or gauge monitoring.

### How does the combined top-five rainfall view work?

The third Rain Gauges page ranks the highest five current positive since-9-am AEST totals across BoM and the reviewed AIMS stations. Every row identifies its network (Land/coastal = BoM; Marine = AIMS); the quantities are independent measurements, never summed or averaged. Positive totals rank greatest first (including below 50 mm), with ties by name then source-qualified station ID. Unverified/interstate BoM locations and stale/incomplete period readings are left out. A partial or unavailable source is flagged rather than treated as zero rainfall; existing source-specific pages remain available.

### Why might the cyclone tile show an outlook, or no current warnings without one?

When Queensland advice is independently confirmed clear, Q-SCOPE attempts to show the official BoM Days ahead outlook for relevant systems. Seven columns take the higher of each pair of original 12-hour intensity probabilities; date ranges identify pairs crossing midnight AEST, and colours match the BoM table. An asterisk means one half-day is missing; a dash is not zero. These are not Queensland impact probabilities. Current or retained advice takes priority. Live outlook retrieval is not guaranteed; if it cannot be verified, the tile falls back to ordinary advice status with outlook unavailable, or a recent retained outlook labelled delayed. No current cyclone advice is not a forecast of no cyclone development. Consult the official BoM outlook and forecasters.

### Why is the Flood Gauges Top 5 not sorted by the tallest river height?

It is a severity-first list, not a statewide ranking of raw heights. First exclude stale, unverified and ordinary below-minor gauges; a verified crossing or rapid-rise/elevated signal can still qualify. Sort Major → Moderate → Minor → Crossing reached → Rapid rise/elevated. Within each stage use the metres above that gauge's own verified local threshold (greatest first, missing threshold last); crossing-only uses its published crossing level. Rapid rise/elevated uses the greatest verified positive rise rate, if available. Equal rankings sort by gauge name then station ID, and the first five are displayed in larger text. This limits the ranking display, not the qualifying summary count. For example, 8.50 m against a local major threshold of 6.00 m (2.50 m over) outranks 12.00 m against a threshold of 11.00 m (1.00 m over); both outrank a Moderate gauge. Absolute river heights do not share a common datum.

### What do the flood arrows and catchment mean?

The height is the station's current measured level in metres; ↑ means rising, ↓ falling, and — steady or tendency unavailable (row detail distinguishes these). The arrow alone does not determine rank. The catchment is the source basin, or Catchment unavailable if absent. The summary and list alternate every 15 seconds; both use the same observations and source footer with the normal ten-minute check. Fewer than five qualifying gauges yields fewer rows; incomplete coverage is not all-clear. Flood warning bulletins, measured flood stages and actual road closures are separate things.

### Why is an initial flood warning shown under General or a named severity?

Initial means first issue, not minor. Initial Major/Moderate/Minor flood warnings are counted in the named severity; if no severity is stated, General. Flood Watch stays separate; multiple levels in one title use the highest. One distinct bulletin counts once; exact integers replace ambiguous plus signs. NSW-only and other interstate-only bulletins are omitted; joint Queensland warnings remain eligible. Final/official cancelled warnings are removed. Source check problems appear as coverage qualifications rather than extra warnings or a false nil.

### Why do Land & coastal and Marine observations have different labels or wind colours?

Land & coastal refers to the BoM weather-station network; Marine to AIMS complementary reef, island and coastal monitoring. They are network names, not an exclusive land/sea classification. The labels are consistent across map, reports and dashboard, while provider and source attribution remain visible. Yellow is sustained gale (verified mean 63–88 km/h); orange is damaging gust (90–124 km/h); red destructive gust (at least 125 km/h) or the existing destructive mean band (at least 89 km/h). Colour uses the value actually displayed: BoM daily maximum gust since midnight AEST, or the AIMS current ten-minute mean. Below-threshold values and zero counts are neutral. These are measured observations, not warning categories.

### Why do multiple severe-weather hazards appear together?

All supported hazards explicitly named in the matching edition of the official BoM title/phenomena summary are shown, including heavy rainfall and destructive winds together if both are stated. Q-SCOPE does not select only the first hazard or infer hazards from polygons or narrative. If the matching header is unavailable, consult the official bulletin. The Southern Hemisphere cyclone symbol uses a clockwise spiral.
