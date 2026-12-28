# Q-SCOPE — current operator guide

**Edition: 28 December 2026 AEST.** Consolidated operator-accepted production. [Baseline and evidence](CURRENT_ACCEPTED_BASELINE.md) · [Restore instructions](BASELINE_RESTORE.md) · [Printable quick reference](Q_SCOPE_OPERATOR_QUICK_REFERENCE.pdf).

**Platform:** Q-SCOPE — *Queensland Situational Awareness*. The public application is at `https://blakesmith-intel.github.io/Q-Scope/`. Q-SCOPE is an independent situational-awareness viewer, **not** an official Queensland Government, BoM or emergency-service warning authority.

**Open:** [Operational map](https://blakesmith-intel.github.io/Q-Scope/) · [Operations wallboard](https://blakesmith-intel.github.io/Q-Scope/dashboard.html)  
**Technical handover:** [DEVELOPMENT_HANDOVER_CURRENT.md](DEVELOPMENT_HANDOVER_CURRENT.md) · [Restore instructions](BASELINE_RESTORE.md). This edition and the current quick reference are authoritative; version-specific older guides are historical.

> **Purpose and safety:** Q-SCOPE brings together official source observations and selected public incident information for situational awareness. It is **not** a Bureau of Meteorology (BoM) warning service, an incident dispatch system, or a replacement for agency procedures. For warnings, evacuation advice and operational decisions, consult the original issuing authority. Some displays (3-D clouds, storm tracks, projected cones and rapid-rise arrows) are estimates and **not official warnings**.

**Finding this guide from the map:** select the small **Operator guide ↗** text link in the existing Q-SCOPE sidebar heading. It opens this up-to-date guide in a separate browser tab and leaves the active weather map, controls and information panels unchanged.



## Community impacts and flood warnings
Open **Community Impacts → Consolidated LGA Community Impact Report**. Search for an LGA, sort by closures, affected power customers, water impacts or flood warning severity, select an LGA for details and export the filtered overview as CSV. Standalone road, power and QFD controls remain available. Electricity covers Energex and Ergon only; no statewide coverage is implied. Water notices are from verified available official sources, not comprehensive statewide monitoring. Retained positive water notices show their last verification and stale state until a verified lift or replacement; ambiguous cancellation language is not an all-clear.
Open **Severe Weather → Flooding** to inspect issued flood warnings and watches. Select a verified catchment polygon for the source bulletin and severity. Major, Moderate, Minor, General and Watch are warning types, not gauge stages. Issued warnings persist until official final/cancellation or verified resolution; a delayed check is not an expiry. Flood Watches retain time expiry. Nil reported means no current reported item within checked coverage; stale nil is not a current all-clear. Missing source or geometry is not zero.

## Observed lightning
In **Radar & Storm Analysis**, enable **Observed lightning** (off by default). Use its opacity slider and the map legend. Plus (+) means negative cloud-to-ground; cross (×) means positive cloud-to-ground; square (□) means cloud-to-cloud. The newest 0–10-minute observations are white on Satellite or charcoal on Street; 10–20 minutes are purple and 20–30 minutes darker purple. Age is relative to the displayed genuine radar frame, not the wall clock. Observations persist across frames until 30 minutes old, and future observations are excluded. New data is automatically retrieved every minute while enabled and visible, including catch-up after returning to the tab. The live source may publish late; no manual reload is normally required. A paused browser or unavailable source can delay updates. A blank or unavailable layer does not establish no lightning. Weatherzone observations are not a BoM warning or a complete lightning detection service.

## Rainfall rollover — 26 November correction

At 09:00 AEST, **Since 9 am AEST** starts a new reporting day. Previous-day readings and AEP tags are removed even if the next source refresh fails. During the first hour, an unsupported positive accumulation is withheld rather than carried into the new period or shown as Exceptional. A gauge may temporarily disappear from the rainfall map, AEP/amount reports, export and wallboard: this means coverage or verification is incomplete, not zero rainfall. A corroborated extreme event can still be classified. The independent **24hrs to 9am** total remains the completed reporting-day total. The existing five-minute refresh and local IFD thresholds are unchanged. A source-map issue time is not an individual gauge reading time; cross-check unusual observations with the official BoM gauge information. The consistency screen cannot establish every delayed station reset.

## Operational foundations

- **Radar:** seven genuine five-minute timestamps spanning 30 minutes when all seven are published/readable. No synthetic frames or extended local archive. Separate Doppler loop, source recovery and camera continuity retained.
- **Quiet controls:** source-scheduled countdowns replace routine manual refresh buttons. Severe-weather and cyclone source actions retain manual refresh. A timer is the next check, not the age of the last observation; activating a layer or opening a source report may initiate its approved initial check. Hidden browser tabs may be suspended.
- **Observed wind:** official BoM station gusts and separate AIMS research-station observations; experimental hook-echo/straight-line wind alerts and intrusive popups retired.
- **Reports:** rainfall filters by SES region or BoM forecast district and local HTML export; road reports by council or road type with hazard grouping, search and sorting; provider/council power reports.
- **Operations wallboard:** ten read-only panels with source status and live countdowns, plus same-tab map switching.
- **Warning reissues:** separate bulletin and geometry editions, explicitly qualified valid last-published polygons during update, and automatic replacement with verified district intersections.

## Operations wallboard

Select **Dashboard** in the map toolbar, or open [the direct wallboard URL](https://blakesmith-intel.github.io/Q-Scope/dashboard.html). Select **Map view** in its header to return in the same tab. It is designed for a widescreen operations-room display, reflows on narrow screens, and has no map/layer controls. Keep the tab visible; browsers can suspend hidden tabs. Running the map and wallboard in separate tabs may increase requests.

| Panel | Meaning | Normal wallboard refresh |
|---|---|---|
| DDMG activations | District Disaster Management Group postures; colour-coded and grouped by Stand Up, Lean Forward, Alert, Stand Down. Source-linked names; last reported / stale shown separately. | 5 min |
| LDMG activations | Local Disaster Management Group postures; verified joint LDMGs are listed once (Torres Strait covers Torres and Torres Strait Island); shares the full left column with DDMG, with dynamic height. | 5 min |
| Power outages | Unplanned Energex/Ergon customers and incidents; rotates provider totals with top five provider-published affected LGAs. Ranking unavailable is not verified nil. | 15 min |
| Severe weather and thunderstorms | Four official bulletin IDs; one page per active product, original issue and published next issue, hazards and verified DDMG/LDMG lists when they fit. | 60 s edition; full 15 min clear / 5 min active / bounded 2 min recovery |
| Cyclone summary | Current verified advice, hazards, watch/warning groups and source status; track availability separate. Verified clear only. | 5 min dedicated; warning index fallback |
| Wind summary | BoM highest gust today since midnight AEST and peak time; alternate AIMS 10-minute mean winds and station pressure with source coverage. | Independent 10 min each |
| Flood gauges | Current verified station stages, rapid rise, crossings and stale data. Not a road closure count. | 10 min; paced supplementary checks |
| Rain gauges | BoM 50+/100+ mm, highest current day and completed 24 h; alternate AIMS since 9 am and rolling last hour, independently verified. | BoM 5 min; AIMS 10 min |
| AEP rainfall | Separate since-9-am 50+ mm and last-hour 50+ mm or Notable+ comparison charts, highest totals and coverage. BoM-only exact-cell benchmarks. | Shared BoM rain 5 min |
| State-controlled road closures by hazard | Distinct unplanned all-traffic closures with verified state-road ownership; unverified ownership excluded/identified. | 5 min events; 10 min ownership checks |

All rotating tiles share one **15-second rotation clock**. Single-page or verified-empty tiles stay static. Source refresh, warning reissues and viewport changes do not restart the presentation clock. The warning page displays one active ID at a time without scrolling; long area lists may be omitted to fit. Look at the source link for complete advice. The two activation panels share the entire left column; posture colours are red (Stand Up), orange (Lean Forward), yellow (Alert), green (Stand Down). A retained positive activation is last reported evidence, not necessarily current. Missing status is not Stand Down or no activation. A joint group with missing, conflicting or differently sourced constituent statuses appears as Posture unverified; the separate records remain source-linked.

Each panel shows its own countdown and most recent successful source-check time. **Updating…** means retrieval is underway. **Paused** means the display is hidden. A genuine zero is distinct from **unavailable**, partial or stale coverage. Read source times independently: a successful check does not guarantee a new observation. The flood footer's **Monitoring active · additional station checks underway** is routine; amber indicates actual coverage or freshness limitations, not just the pending queue. During a warning reissue, the last published unexpired GIS outline may remain explicitly marked **update pending** only if independently confirmed by a fresh official index and GIS retrieval. Its intersections are not the revised bulletin footprint. No synthetic geometry or fabricated data is displayed.

## At a glance

1. Open the [Q-SCOPE map](https://blakesmith-intel.github.io/Q-Scope/) in a current desktop or mobile browser.
2. Choose a radar from the selector at the top of the map. **Brisbane (Mt Stapylton)** is the initial site.
3. Expand **Radar & Storm Analysis** to load radar playback, select tracks or inspect the +90-minute cone.
4. Expand **Severe Weather** for BoM warnings, flood gauges and the inline cyclone panel and AIMS marine observations; **Rainfall Observations** for station totals/AEP; and **Community Impacts** for road closures, power outages and QFD incidents. Incident overlays are normally off on page load.
5. Select a marker to open its details, source information and timestamps.
6. Use **Hide controls** for a larger map; **Show controls** restores the sidebar. Select **Dashboard** for the wallboard; **Map view** returns here.

If something is missing or looks wrong, check the time shown for that **specific data source** before assuming the absence of a hazard.

### Menu layout

The original incident-counter shortcuts for **Power outages** and **Road closures** remain visible beneath the Q-SCOPE heading, including existing customer counts, source-check timestamps and council explorers. They do not independently switch a map layer on/off.

Four **independent top-level expandable sections** are collapsed by default. Opening or closing a section only changes the displayed controls; **all enabled map layers, pending source checks, selections, reports and refresh schedules stay unchanged**. The existing Operator guide ↗ link remains in the header.

| Main section | Essential controls immediately visible when expanded | Additional expandable details |
|---|---|---|
| **Radar & Storm Analysis** | Observed lightning; original radar playback time window; Load selected window, refresh countdown, Play, Latest, frame timeline, playback speed and original source-frame/Doppler status. Original Storm tracking labels switch, Details button, track selection, +90-minute threat cone switch and current-track status. | **Display appearance:** original radar and 3-D opacity sliders. **Track scope:** original primary-radar-only explanation. |
| **Severe Weather** | Flooding (issued flood warnings and watches); **BoM Severe Weather and Thunderstorm Warnings** switch, four IDQ product choices (21033, 21035, 21037, 21038), Locate, manual refresh, LDMG/DDMG report and normal warning status (including **No current warnings**). **Observed wind:** BoM observed wind gusts, station report and severity legend. **Flood Gauges:** Flood signals switch, report, refresh countdown. **Cyclones:** the original **Show live cyclone forecasts** switch and verification status are visible directly under the heading, beside a compact **Details** expander. Details presents one card for **each** source-confirmed current cyclone, with an independent **Show issued track** checkbox, **Focus [cyclone]** action, original GML product ID, issue/expiry times and a separate link for checking official BoM cyclone warning bulletins. Original Refresh source and source selector/Focusing actions remain available. AIMS marine observations and separately labelled AIMS rainfall/report are available in their operational controls. | **Flood gauge symbols & severity** expands the original rapid-rise, crossing and minor/moderate/major legend. Individual cyclone track maps are independently shown/hidden; the original current-only source details, warning-provenance notes and BoM links remain expandable. |
| **Rainfall Observations** | **Significant rain** map switch, observation period (**Since 9 am**, **Last hour**, **24hrs to 9am**), refresh countdown and station-source status; **Rainfall totals report** and **AEP Notable+ report** immediately available. | Existing **rainfall colours and local AEP rarity** information, including the annual percentages, remains in its native disclosure. |
| **Community Impacts** | Consolidated LGA report; original **Unplanned road closures**, **Unplanned power outages** and **QFD rescue & assistance** map switches, each retaining its original information cards and council explorers. | Original **QFD jobs symbol legend** disclosure. The quick council report shortcuts remain at the top. |

**Map controls stay outside these four menus.** The primary-radar selector, **Radars** additional-site picker, **Reset view**, **Measure** and compass/map tools remain with the interactive map. The **same original Basemap selector** (Street or Satellite) is now under a compact **Map style** dropdown beside the radar controls, with a small map icon on narrow phones. This moves the existing control rather than introducing a second basemap state.

**A collapsed menu is not a disabled layer.** For example, you can enable road closures inside Community Impacts, collapse that section, and continue seeing mapped road closures and live update results. A real data-source failure is still reported as such, rather than being converted to a false all-clear.

## Radar, Doppler and storm tracking

| What you see | What it means | Important caution |
|---|---|---|
| **Rain radar / reflectivity (dBZ)** | Original BoM radar-derived reflectivity intensity, with a consistent colour scale | dBZ is **not** rainfall in mm/h and does not directly measure hail size |
| **Doppler radial velocity** | Movement of precipitation **towards or away from the radar** | Not a measured ground-level wind gust or storm translation speed |
| **3-D coloured echoes** | An inferred visual volume built from measured 2-D radar echoes; visible threshold starts at **40 dBZ** | Not a measured echo-top or true three-dimensional radar volume |
| **ST0001 etc.** | Q-SCOPE's algorithmic tracked storm identifier | Not an official storm name, identification or BoM warning |
| **+90m cone** | Illustration of the selected tracked storm's possible continued movement | Not a probability cone, warning polygon or guaranteed track |

**Radar site selection.** Use the primary-site dropdown; select **Radars** to include up to **three additional sites**. Tap a radar-site map marker to choose it as primary. The operator interface notes that track labels and projected storm cones are based on the **primary radar**, not the combined radars. Some additional sites support Doppler; **Moree and Grafton are rain-only**. **Brewarrina Doppler** is georeferenced for viewing; research-only circulation and damaging-wind candidates remain unverified and are **not** operational BoM warning alerts.

**Playback.** Expand **Radar & Storm Analysis**. Select an available time window, choose **Load selected window**, then use **Play**, **Latest**, the timeline slider or the refresh countdown. Speeds are **1×, 2× and 3×**. Rain playback is **30 minutes only**, with seven genuine five-minute frames when complete (e.g. 05:00 through 05:30 inclusive). No extended archive. Missing observation times are **not** represented by invented frames.

**Doppler — All available** uses its separate available scan history. In multi-site Doppler playback, the primary radar is the reference clock; supported additional radars display the closest authentic scan within the accepted matching window (up to ±8 minutes). Different sites can have different real observation times.

**Display settings.** Use **Radar opacity** and **3-D volume opacity** to improve map readability. Changing opacity does not change the original radar intensity. Turn on **Storm labels** to see primary-radar track IDs; select a specific storm before enabling its **+90m cone**. Use **Details** for additional storm context.

## Significant rainfall: amount and how unusual it is

Expand **Rainfall Observations** and enable **Significant rain**. The map shows BoM stations reporting **50 mm or more** for the selected observation period. Tap a rain marker for the **exact total in millimetres**, station name and BoM station number, reporting period, source issue time and official source link.

### Choose the right rainfall period

| Filter | Period represented |
|---|---|
| **Since 9 am** | Accumulation since the last 9 am reporting-period start in Queensland (AEST). **Before 9 am**, this can still include rainfall recorded after 9 am *yesterday*. |
| **Last hour** | BoM's separately published latest one-hour rainfall observation |
| **24hrs to 9am** | The completed 24-hour observation period **ending at the most recent 9 am**, not a rolling 24 hours ending now |

**Example:** At 4 am Tuesday, **Since 9 am** covers 9 am Monday through 4 am Tuesday (approximately **19 hours**). At the same time, **24hrs to 9am** describes the completed period ending at 9 am Monday. The filters must not be added together or mistaken for the same clock period.

**What the two parts of the rain marker mean:**
- **Small orange raindrop:** 50–99.9 mm **measured**. **Small red raindrop:** 100 mm or more **measured**. The droplet carries **no numerical text**; open the marker for the amount.
- **Attached full-size coloured text label:** How unusual that amount is *locally*, relative to official BoM 2016 design rainfall for the same duration. The label's colour is **not** the measured rainfall colour.

| Rarity label | Colour | Design rainfall benchmark | Everyday interpretation |
|---|---|---|---|
| **Notable** | Green | 20% annual exceedance probability (AEP) | Around 1-in-5 annual chance |
| **Unusual** | Ochre/yellow | 10% AEP | Around 1-in-10 annual chance |
| **Rare** | Orange/brown | 5% AEP | Around 1-in-20 annual chance |
| **Very rare** | Red | 2% AEP | Around 1-in-50 annual chance |
| **Exceptional** | Purple | 1% AEP | Around 1-in-100 annual chance |
| **Less rare** | Muted blue/grey | Below the 20% benchmark | Significant mm total, but below the local “Notable” threshold |
| **Unrated** | Grey | No verified local reference available | **Unknown**, not zero, normal or safe |

**AEP explained:** “1 in 100” means approximately a **1% chance in any given year** of rainfall of at least that design depth for that location and duration. It does **not** mean such rainfall occurs only once every 100 years. **AEP describes rainfall rarity, not flood severity.**

**Source integrity.** Observed totals come directly from the [BoM Queensland Rainfall and River Conditions maps](https://www.bom.gov.au/qld/flood/). Local rarity benchmarks come separately from the [BoM 2016 Design Rainfall system](https://www.bom.gov.au/water/designRainfalls/revised-ifd/?multipoint). The reference catalogue is progressively populated, so some legitimate gauges may temporarily show **Unrated**. Q-SCOPE never substitutes a design rainfall amount for a measured rainfall amount.

**AEP speed:** Previously verified local design-rainfall references are reused automatically when you reopen Q-SCOPE on the same device. Missing locations are checked in the background, starting with the highest recorded rainfall amounts, and their labels update as the Bureau's official reference becomes available. A grey **Checking** label means a lookup is pending; **Unrated** means no verified match is currently available. The exact station location is never changed to make a match. The shared reference catalogue is also updated regularly for other users.

**Refresh:** while the rainfall layer is on and the tab is visible, Q-SCOPE checks observations every **5 minutes**. The countdown follows the normal check schedule. The original BoM page may itself update less frequently; always compare source issue times. Station rainfall measurements are automated and may receive limited quality checking.

### New: on-screen rainfall reports

The two side-by-side report buttons list **all qualifying BoM stations**, not just the labels that are easy to see at the current map zoom. They use the **same verified station IDs, coordinates, observation totals and local IFD ratings** as the map; they do not relocate, merge or suppress gauges. Each report follows the observation-period selector (**Since 9 am**, **Last hour**, or **24hrs to 9am**).

1. **Rainfall totals report:** Select **Rainfall totals report** directly beneath the **Significant rain** controls. It sits immediately beside **AEP Notable+ report**. A scrollable report lists **100 mm or more** first, then **50–99.9 mm**. Each section gives a station count and every source-qualified station's name, exact measured total, BoM number, rarity, issue time and verified catchment where available. **Less rare** and **Unrated** stations are included in their measured-amount group.
2. **Notable+ locations report:** Select **AEP Notable+ report**, immediately beside **Rainfall totals report** beneath the main rainfall controls. The rarity legend remains expandable separately. Stations are grouped **Exceptional (1% AEP), Very rare (2%), Rare (5%), Unusual (10%), Notable (20%)**, in descending rarity. The report includes every station at or above the **Notable** local benchmark **among those currently reporting at least 50 mm**. **Less rare**, **Unrated** and pending IFD assessments are not misrepresented as Notable; the report indicates how many remain unrated/checking.
3. Use **Group by** to choose SES administrative region (default) or official BoM forecast district, then select a specific region or All. The **Export HTML** action saves the current report, period and region locally without extra source retrieval. Select **Close** or press Escape to return to the map. The report may be opened when the rainfall map layer is off: doing so requests observations without turning on markers. BoM publication may lag the refresh request.

The report window is **read-only**: selecting a category or reviewing a row **does not move the map**, change any station's geographic position, detach the AEP label from its droplet, or alter the original reported totals. Its station counts are based on the chosen period and valid observations, **not the visible map viewport**.

## Flood signals

**10 November 2026 — source and request-load safeguard.** Current authoritative BoM river-height bulletins are shown first on the established ten-minute refresh; supplementary station-history queries never block these readings. Verified active flood-stage/bridge stations receive history priority. The optional background queue uses no more than **four simultaneous station requests**, **one four-station batch per minute**, or **24 station requests per ten minutes per active browser session**. Previously verified recent history, station crossing references and retry cooldowns are reused. BoM rate limits and repeated genuine transport failures pause the optional queue without hiding valid current flood observations. This is a browser scheduling limit, not a BoM gauge count.

For manually reported gauges, a *source-confirmed* minor/moderate/major measurement may remain visible for up to **48 hours**, but it is marked **stale** after 90 minutes, includes its original observation timestamp and cannot produce a new rapid-rise arrow. Only an exact BoM station ID, actual source **Manual** designation and agreement between the measured height and official station flood threshold qualify. All other gauges retain the established 24-hour last-confirmed stage limit. An expired reading is never reported as a confirmed all-clear. Example: Balonne River at Whyenbah **044154** (manual, minor **4.0 m**) must never be confused with Culgoa River at Whyenbah **544018** (automatic, minor **3.5 m**).

Expand **Severe Weather** and turn on **Flood signals** and monitor the countdown. The application normally polls flood data at approximately **10-minute intervals**. Select **Flood gauge symbols & severity** for the original legend, which is now collapsed until requested.

| Icon | Meaning |
|---|---|
| **Green flood icon** | Measured water level meets the BoM's station-specific **minor flood** threshold |
| **Yellow flood icon** | Measured water level meets the BoM's **moderate flood** threshold |
| **Red flood icon** | Measured water level meets the BoM's **major flood** threshold |
| **Amber bridge/water icon** | Latest **fresh** measured water level has reached an exactly matched published bridge/causeway/crossing/road approaches height **below the first official flood stage**; this is **not** confirmation that the road is closed |
| **Blue icon with upward arrow** | Water is **rapidly rising below minor** on a gauge without a higher-priority official flood-stage/crossing marker |
| **Blue icon without upward arrow** | An unclassified, non-tidal station remains above its verified measured pre-rise reference after the rapid rise has slowed (temporary post-rise monitoring, **not** an official flood level) |
| **Blue upward-arrow modifier on green/yellow/red or amber** | Verified measured rapid rise **in addition to** the existing severity or crossing status; original colour and same-size icon stay unchanged |

**Crossing coverage:** Q-SCOPE checks published crossing levels for all matching Queensland BoM river gauges, including data-only locations and stations whose bulletin tendency is steady or falling. These optional station-page checks run through the *paced, capped queue* above, not through immediate back-to-back 64-station bursts. Results are cached for up to 24 hours and station-specific retry cooldowns persist across page reloads; rate limits pause requests safely. Opening the flood report requests progress within this budget but **may show pending/partial verification** until the background queue finishes. Where BoM pages cannot be reached or no source link exists, the report identifies unresolved stations rather than treating them as below crossing. A gauge not yet checked for its station-page crossing is **not** evidence that the bridge is below water or safe; a confirmed crossing marker needs a fresh water-height reading and an exact-ID BoM crossing reference. Gauge levels continue refreshing every ten minutes independently of the optional history queue.

**Stage priority and crossing heights.** Published **minor, moderate and major flood stages always take precedence** over crossing-height icons. A crossing reference may produce an **amber** icon below minor **only when the crossing threshold is lower than the station's first published flood threshold**. For example, if a bridge is overtopped before minor flood, amber is shown in that interval; once minor is met, green takes priority, and the crossing measurement is still listed in the popup. A bridge above minor or moderate never hides the official severity marker. The marker itself cannot establish whether any road is closed; check the road authority.

**Measured rise and fall.** The information panel displays the measured **positive or negative** change in metres per hour and its **actual elapsed observation interval**, when genuine same-station readings exist. This is a separate measurement from BoM's published **Rising / Falling / Steady tendency**, which remains visible for reference and **does not control the blue-arrow decision**. Rapid-rise calculations use authentic pairs of observations separated by **30–120 minutes**; they divide the water-height difference by elapsed time. A current blue arrow also needs the newest eligible observation to be at most **90 minutes old**. A historical measured slope may still be displayed when the latest observation is too old to support a live arrow.

**Tidal screening, statewide.** All gauges within the conservative **125 km coastal screening buffer** are checked independently using their **exact BoM station ID**, available source tidal/non-tidal metadata, and genuine same-station tidal-pattern evidence. The coastal buffer is **not proof a gauge is tidal**. A verified **non-tidal** gauge uses the original **0.30 m/hour** rapid-rise screening threshold, including near the coast. A verified **tidal** gauge suppresses ordinary tidal rise-rate alerts. A coastal station whose tidal status has **not yet been verified** retains the cautious **1.40 m/hour** screening threshold; no tidal/non-tidal status is invented. The same station-specific screening applies to blue arrows on green, yellow and red flood icons, not merely below-minor gauges. The blue arrow is **Q-SCOPE screening, not an official BoM flash-flood warning**.

**Freshness, recovery and false readings.** Flood data is checked about every **10 minutes**, with a source-scheduled countdown. A recent observed flood stage may remain visible with an explicit **stale** indication while its last authenticated observation is within the normal **24-hour** maximum, or the narrowly limited **48-hour verified manual-flood** exception described above; an older unsupported marker is removed (this does **not** prove the water has receded). Conflicting station IDs, or cached heights disproved by current exact-station BoM information, must **not** keep displaying a false flood stage. No fresh rapid-rise arrow survives an expired observation or a measured slowing/fall. A station with designated flood stages normally clears its flood icon following a genuine fresh below-minor observation, **unless** it still qualifies for an amber crossing marker below minor. Where official flood stages are absent, any post-rise monitoring icon clears after a new authentic reading returns to that station's earlier observed normal/pre-rise range or below its published crossing; it must not remain on the map indefinitely. One qualifying fresh return reading is sufficient. Manual/event-only gauges can stop reporting, so stale data expires rather than being treated as proof of continued flooding or an all-clear.

**What the popup tells you.** Select any flood marker to see its BoM station number, last reported height and timestamp, signed measured rise/fall rate if available, actual comparison interval, published flood-stage heights with a verified datum where possible, BoM tendency, source links and bridge/crossing/approaches reference where available. A valid **stale** approaches/bridge/crossing reading still shows the measured difference at its **actual BoM observation time**, clearly marked stale—not a confirmed live road condition. For example, Condamine River at Centenary Bridge (041472) last measured **6.74 m at 14:43 on 27/10/2026 AEST**, which was **0.49 m above** the published 6.25 m approaches reference at that time. The map remains geographically faithful to the identified station, and icon sizes do **not** change with severity.

### New: flood gauge report

Select **Flood gauge report · Moderate+ / crossings** in the same row as **Flood signals** and the refresh countdown. It opens an on-screen, scrollable window that lists all **fresh** BoM gauges with current **moderate or major flooding**, even while their map layer is off, and stations with an exact-ID verified water level at or above a **published bridge, causeway, crossing or approaches reference** (whether below or above an official flood stage). Where an above-crossing reading is **older than the live freshness window**, the report may retain it only as an explicitly **last-confirmed, stale** reading — **never** as a current crossing exceedance.

The report groups fresh gauges into **Major**, **Moderate**, and **Crossing level reached (other flood categories)**, with separately flagged stale last-confirmed crossing cases where available; it shows the exact original station name and ID, water height, BoM tendency and observation time. Where a crossing is reached, it shows the crossing name, the published reference height and the difference in metres. Each station appears only once, even when it meets both criteria. The countdown shows the next source check. The window updates automatically after normal 10-minute river-gauge updates and works on mobile.

**Source and safety:** Crossing references are obtained by **exact BoM station number** from its own [BoM river-height station table](https://www.bom.gov.au/fwo/IDQ65392/IDQ65392.535162.tbl.shtml) where published (including newer stations such as Theresa Creek Dam 535162, bridge **1.71 m**), or from [BoM Queensland Section 5 — Details of Crossings](https://www.bom.gov.au/qld/flood/networks/section5.shtml), dated **5 January 2022**, where no verified station-page reference is available. These are published reference heights, **not** confirmed road closures or proof that a road is passable. Cross-check [QLDTraffic](https://qldtraffic.qld.gov.au/) and local road authorities. If crossing reference data cannot be validated, the report still lists verified moderate/major gauges but explicitly warns that crossing-only results are unavailable. Stale or missing gauges are not shown as current, and are never assumed safe.

### Road closures report — state-controlled versus local roads

1. Select **Road closures** in the incident shortcuts. The map layer does not need to be enabled.
2. Use the **Council report** or **Road types report** tabs. Council groups by locality or hazard; road types groups state-controlled roads/highways/motorways, local roads and unverified ownership, then by council or hazard.
3. Both reports have the same **Group by**, **Search closures**, and **Sort by** controls. Sort by closure count (high/low), distinct hazard types (most/fewest), alphabetical A–Z/Z–A or default order. The search and compatible grouping/sort selection carry between reports. Expand a group, select a road to focus its original map location or open Details.
4. Counts are distinct active unplanned closures **to all traffic**. Fire, smoke, flooding, high winds, fallen vegetation, debris, damage, spill and other source-classified unplanned hazards can qualify. Planned or scheduled events, routine works and partial restrictions are excluded. Do not infer hazard labels not supplied by QLDTraffic. Event and ownership updates use the existing source schedules.

**Classification source and limits.** Q-SCOPE joins the event's **exact QLDTraffic ID** to the official [Operational Status of Queensland Road Network report](https://data.qldtraffic.qld.gov.au/htmlreports/operationalstatus.html), specifically its **Affects state-controlled road** field, and to the [State Controlled Highways and Motorways report](https://data.qldtraffic.qld.gov.au/htmlreports/statehighways.html). A highway/motorway confirmed by the second report belongs to the state-controlled group. **Local government roads** have an explicit **No** to affecting a state-controlled road and are not independently confirmed by the highways report. A road's *name* or the *council* in which it lies never establishes which authority manages it. An unmatched event ID, conflicting official rows or unavailable source is placed in **Classification unverified**, not guessed as local. A single incident may affect several road segments; the categories describe the **reported incident**, not necessarily the legal ownership of each segment.

**Safety:** This is situational awareness, not a traffic-direction or road-safety clearance. An event classified as local/state-controlled can still be **closed to all traffic**. Verify the source incident and road conditions with QLDTraffic or the relevant authority. Failure to retrieve the supplemental road-classification reports does **not** remove otherwise valid closure markers.

> **Live warning feed correction — 28 October 2026 (V10.2.27):** The public WMO-delivered BoM severe thunderstorm warning `IDQ21033` genuinely uses the CAP event name `Thunderstorm` (with a verified severe-thunderstorm headline and BoM issuer), and the original CAP does **not** contain an area polygon. Q-SCOPE now recognises this real active warning and carries the original warning headline, issue/expiry, description, safety advice and authoritative product bulletin URL into the LDMG/DDMG report. When the warning is live but its genuine polygon is missing, the layer says **ACTIVE BoM warning — original polygon unavailable** and does *not* falsely display an empty/clear warning report or guess council/disaster districts. This limitation does **not** mean BoM has no active warning. **The authorised Queensland emergency-management BoM GIS2Web/WFS-derived layer is now connected.** For a source-matched current IDQ21033 warning, original `IDQ65654` polygon geometry is mapped beneath radar and used to calculate **all** LDMG/DDMG intersections without a minimum overlap. If that approved government geometry source fails, the warning remains listed with a clearly marked unavailable-geometry state, not an invented boundary. See [V10.2.27 source-fix notes](RELEASE_NOTES_V10.2.27.md).

## BoM severe thunderstorm and severe weather warning polygons

**Live warning polygon feature complete (V10.2.29).** This is an optional layer, **off by default**. Open **Severe Weather → BoM Severe Weather and Thunderstorm Warnings**. Q-SCOPE obtains the official source-issued area geometry, not an approximation of radar echoes or forecast-district names. Active verified warning polygons are drawn **above satellite/street basemaps and underneath the measured BoM radar**. The shaded polygon and outline refer to the official warning area, not actual precipitation coverage.

**Product filters (V10.2.32):** Select **All warnings**, or one of four separate official products: **21035 — Detailed SEQ storms** (`IDQ21035`), **21033 — Regional QLD storms** (`IDQ21033`), **21037 — Severe Weather 1** (`IDQ21037`), or **21038 — Severe Weather 2** (`IDQ21038`). The latter two are independent BoM severe-weather bulletins, **not** increasing severity categories. Each selection displays its own issued polygons and status. Detailed SEQ may additionally show verified overlapping regional context, separately attributed and counted as IDQ21033, never as a detailed polygon. When the current official Queensland warnings index verifies that the selected IDQ product is absent, the message is **No current warnings — [product]**, not an error. In the **All warnings** LDMG/DDMG report, each of the four products has its **own section even when no warning is current**, rather than hiding severe-weather clears in a generic Other category. Changing filters does not move the camera and does not cancel other products.

**Checking cadence:** While enabled, one shared source-edition check runs every 60 seconds. A changed edition triggers immediate full retrieval. The inactive full check is 15 minutes; active warnings use a five-minute backstop; missing or pending geometry gets up to nine two-minute recovery checks per issue before the active backstop. The ↻ button runs an immediate manual check. A verified empty product remains in the normal **No current warnings** state until BoM publishes a warning; it does not create repeated errors or empty map polygons. If the authority cannot be verified, the screen instead reports an unverified check, never an assumed all-clear. No extra or faster BoM polling is introduced by these menu options.

**Locate:** When a source-verified polygon exists for your chosen filter, tap **Locate** alongside the warning refresh button. This frames the **actual original geometry** on the map. The camera uses Q-SCOPE's stable navigation controller and remains at the selected warning area rather than snapping back. This action is **manual only**: refreshing the layer, changing filters, or a new source bulletin never moves the map. Use the usual map controls to navigate back.

**Open affected LDMG/DDMG report:** Tap/click **inside the coloured warning polygon** (a quick tap, not a pan/drag) to open the **same on-screen LDMG/DDMG report** you get from the **LDMG/DDMG report** button. Both routes respect the active warning-product filter, list every verified intersecting disaster district and local disaster-management group using the existing official LGA intersections and the verified LGA-to-LDMG identity register, and show the BoM warning bulletin, issue/expiry and safety information. All genuine intersection slivers count, even very small ones; there is **no minimum-overlap cutoff**. The joint-group name is a display result only: no warning polygon or administrative geometry is moved, enlarged, merged or simplified, and the separate affected Queensland LGA list remains unchanged. If source geometry or official administrative boundaries cannot be verified, the report states the limitation rather than inventing affected councils. When a separate road, outage, rainfall, flood or other operational marker overlaps, that marker retains tapping priority.

**High-end hazard escalation (BoM terminology):** Q-SCOPE distinguishes the normal severe-thunderstorm criteria (**damaging wind gusts ≥90 km/h**, **large hail ≥2 cm**, heavy rainfall that may cause flash flooding) from high-end criteria (**destructive wind gusts ≥125 km/h**, **giant hail ≥5 cm**, **intense rainfall** that may cause dangerous and life-threatening flash flooding, or tornadoes). These are BoM phenomena/hazard terms, NOT a Q-SCOPE-derived numeric severity rating. The original source codes are `W`/ `W+`, `LH`/`LH+`, `R`/`R+` and `TO`. If the authentic **IDQ21033** regional bulletin names a high-end hazard, the warning status and affected-group report identify the exact term as **HIGH-END**, and the regional boundary receives a subtle stronger outline. **No individual cells or storm tracks are created for IDQ21033.** A high-end regional warning is not a statement that every thunderstorm within its broad warning area is “very dangerous”.

**Detailed SEQ storm cells and VERY DANGEROUS callouts:** `IDQ21035` contains two **different** official spatial products: `IDQ65650` for the detailed **threat area**, and `IDQ65652` for the **location of individual storms**. Q-SCOPE now checks the latter independently when a detailed BoM warning is current. If **original, issue-matched IDQ65652 cell features** are available, each is retained as a separate, time-limited location geometry. When an individual feature's *own* official text explicitly says **“This thunderstorm is VERY DANGEROUS”**, its map footprint receives a **small red VD badge** at wider map scale, expanding to a compact **VERY DANGEROUS** pill when zoomed in. There are no bulky callout boxes, arrows, or new forecast tracks. Ordinary nearby cells are not labelled that way. If the *general bulletin* says “very dangerous” but no cell-specific source designation is available, the report notes the bulletin wording but does **not** guess which cell it refers to. This is not Q-SCOPE algorithmic tracking or a prediction of movement: source cell IDs, geometry and updates are only displayed as actually published. Individual source cell availability varies; do not infer cells from an active regional threat area. This does not mean no storms exist.

**Warning validity and refresh:** Original BoM FWO bulletin and GIS2Web geometry use separate edition times. A fresh current index and fresh exact-product GIS read can retain the last published still-valid outline during a bulletin update, explicitly marked update pending; report intersections refer only to that outline. A new verified GIS edition replaces it atomically and recalculates all intersections. The original geometry and bulletin expiry limits are preserved; cancellation/withdrawal removes it on verification. Manual ↻ Refresh remains available. Confirmed cancellations and expired spatial geometry remove the polygon, even if a broader warning bulletin remains current; the report can still describe an active warning whose coordinates are unavailable. The map respects the **earlier** of the bulletin and original geometry expiration times.

**Verified live/current reporting (V10.2.31):** Q-SCOPE independently cross-checks the BoM Queensland **Warnings Summary** alongside the historical WMO alert feed. A current, successfully checked and timestamped BoM Queensland listing can explicitly establish **No current warnings** for an individual IDQ product, even when the bounded WMO history sample contains no reference to it. A fresh official listing indicating a warning is current does **not** permit a negative report if its separate bulletin or coordinates have not yet been received; the status instead says **current, polygon awaiting verification**. An authenticated new active bulletin may temporarily precede its updated GIS polygon: this is **awaiting updated BoM polygon**, not an official cancellation. Incomplete, malformed, older than 20 minutes, or unreachable official listings cannot be used for a false all-clear. Manual ↻ refresh and the adaptive edition checks above remain available.

**BoM hazard terminology clarification:** A reported observation (for example “locally intense rainfall has been reported”) is not by itself a high-end **forecast warning**. Source-confirmed high-end warning terms and exact original spatial hazard codes are highlighted; observation-only sentences do not upgrade the warning area.

**Operational negative reporting:** A verified cancellation or completed empty source returns **No current warnings** (or a product-specific clear status). Incomplete feeds, mobile network errors, expired geometry with an active warning, or unverified warning types are **not** an official all-clear. The screen identifies which products are active, cancelled or unverified when supported by the source. Consult the [official BoM regional warning IDQ21033](https://www.bom.gov.au/warning/severe-thunderstorm-warning/IDQ21033) or [detailed IDQ21035](https://www.bom.gov.au/warning/severe-thunderstorm-warning/IDQ21035) for authoritative advice. Original polygons have been verified live for IDQ21033 on 30 October 2026, including correct on-map rendering and operator location.

**Coverage:** Queensland original severe-warning polygons only. NSW product integration and experimental storm science remain separate future work, not part of this delivered warning feature. The warning layer never alters radar frames, inferred 3-D, flood thresholds, rainfall AEP or other incident data.

## Power outages and observed winds

Open **Power outages** from the incident shortcuts. LGA customer totals in the map report are sorted highest to lowest. The dashboard top five uses provider-published LGA attribution only. Use **Report by provider** for statewide provider estimates or **Report by LGA** for council totals. Unique current unplanned provider incidents and affected customers are distinct measures. Official provider-published council attribution takes precedence; unallocated or unverified events are not guessed into councils. Unlocated incidents may count in statewide totals but cannot be plotted. Partial provider coverage is identified; compare the same source times and scopes when reconciling totals.

Under **Severe Weather**, enable **BoM observed wind gusts** or open **Wind gust observations report**. The report lists official station readings and highest gust today (since midnight AEST), not radar-inferred wind. The daily maximum is followed by the BoM-published time of that peak in AEST (for example, 96 km/hr · 26 Nov, 14:32 AEST; illustrative only). The separate latest observation timestamp remains in the station metadata and is not the peak time. On the dashboard, the highest gust is shown with the station and peak time in AEST. If BoM does not publish a usable peak time, the speed remains visible and the time is marked unavailable; never assume the latest observation time was the peak time. Damaging gusts are ≥90 km/h, destructive ≥125 km/h; published sustained wind thresholds are 63 km/h gale and 89 km/h destructive. Station age and averaging basis matter; the legend and details distinguish these. Select a station marker for source ID, observed gust, mean wind, daily maximum and original BoM link. Normal check is ten minutes while enabled or report open. No experimental pop-up wind or hook-echo alerts remain; Doppler is still available as radar data, not measured surface wind.

## Other information layers

| Layer/control | How to use it | Interpretation |
|---|---|---|
| **Unplanned road closures** | Enable the layer, tap a marker or highlighted road, or open **Road closures** by council; select **Road types report** for state/local/unverified sections | Official QLDTraffic unplanned all-traffic closures; category may be unverified and is independent of council area. A closure is not necessarily caused by flooding. |
| **Unplanned power outages** | Enable the layer, tap mapped outage areas/markers, or open **Power outages** by council | Provider-published **unplanned** incidents; mapped areas and affected-customer numbers may change. |
| **QFD rescue & assistance** | Toggle this layer and inspect a job marker | Selected published rescue/assist classifications, not every QFD response. Locations may be approximate and are not a substitute for dispatch information. |
| **Map style (Basemap)** | Open **Map style** in the map toolbar; choose **Street** or **Satellite** | Satellite imagery may be older than the current weather observation; it is a geographic background, not live cloud imagery. |
| **Measure** | Tap locations in sequence, then **Done** | Straight-line distance along Earth's surface, **not** road distance or terrain-adjusted travel distance. |
| **Cyclones** | Expand **Severe Weather → Cyclones** inline | Production displays source-backed **current** cyclone warning/forecast information when genuinely available. Historical cyclone tracks and test fixtures are **not loaded into the production map**. An unavailable or unverified feed must not be interpreted as 'no cyclone warning'. |

### Cyclones — current official advice and forecasts

1. Expand **Severe Weather → Cyclones**, enable **Show live cyclone forecasts** and allow the source check (5 minutes while enabled; manual source refresh under Details).
2. Each verified current system has its own current advice and track identity, source issue time and expiry. Use **Show issued track** / **Focus** for the relevant system.
3. Watch and warning polygons are original BoM advice areas, separate from the forecast track and source-backed likely-tracks extent. Select the warning polygon, forecast area or forecast fix to open the associated official advice summary and link. Separate DDMG/LDMG intersections refer to original issued watch or warning geometry only.
4. An amended source track can replace its previous edition even when the nominal issue time is unchanged. The watch can coexist with the warning during escalation. Missing/failed imagery or forecast transport does not cancel current verified advice. BoM-hosted graphic and source links remain the authority; a dashed connector is not the uncertainty boundary.
5. A verified final advice or verified clear removes the active product; expiry and source failures are distinguished. Consult [BoM warnings](https://www.bom.gov.au/) for decisions.

### Complementary AIMS marine and rainfall observations

Enable **AIMS marine observations** for 11 reviewed reef, island and Torres Strait/Queensland stations, off by default. Station cards identify AIMS, independent measurement time and QC: 10-minute mean wind, direction, station air pressure and air/water temperature where verified. Mean wind is not a BoM gust; pressure is not necessarily mean sea-level pressure. Pressure tendency is not implemented.

Enable **AIMS rainfall**, choose **Since 9 am** or **Last hour**, click source-labelled markers or open **AIMS rainfall observations report**. Both periods and station-table links are included. Hourly accumulation uses a complete QC'd rolling sequence, since-9-am follows the reviewed daily reset (Yongala has a different reset, so requires a verified 9 am baseline). Missing, stale, bad-QC or unsupported values are unavailable, never zero. AIMS updates every 10 minutes while active, stays separate from BoM station IDs, totals and AEP, and provides supplementary research observations only. [AIMS station portal](https://weather.aims.gov.au/#/overview).

## Understanding status and missing data

- **Times:** Radar, Doppler and other hazard feeds update independently. Information panels follow the **source agency's published time style**: BoM gauges use 24-hour AEST station-table times, Energex/Ergon follow their am/pm outage-finder times, and QLDTraffic uses its road-report convention. Stale readings show their **actual observation timestamp**; a successful page refresh does not imply the observations are current.
- **Stale / unavailable / Unrated:** These describe a **data-quality or reference-coverage limit**. They are not declarations that there is no weather or hazard.
- **Map markers:** Tap/click once to open information. On mobile, avoid dragging while trying to select a gauge. If multiple layers overlap, temporarily turn another layer off.
- **Browser history:** A fresh visit may not immediately have all seven genuine scans. The operational loop is 30 minutes, not an extended window.
- **Visual performance:** For sluggish mobile or older desktop devices, reduce simultaneous overlays or selected radar sites. Hiding controls only changes screen layout; it does not improve the underlying BoM data.

## Quick troubleshooting

| Symptom | What to check |
|---|---|
| Rain total differs from BoM | Same **station number**, same **9 am / one-hour / 24-hour-to-9-am** period, and same **source timestamp**. Use the panel's original BoM link. |
| Rain gauge has **Unrated** label | The verified local design-rainfall reference may not yet be in the saved catalogue. The **mm total can still be valid**. |
| No rainfall markers | Layer on? Filter selected? No stations currently ≥50 mm? BoM region unavailable or stale? |
| Radar loop has fewer than seven frames | Check source timestamps and allow genuine missing-frame recovery; extended windows are not offered. |
| Doppler missing at one site | Site may not publish Doppler, may have no time-matched genuine scan, or BoM source may be unavailable. |
| Flood gauge doesn't match another website | Check the exact BoM station ID, observation timestamp, verified stage datum, published crossing and whether the other source is showing an older cached reading. A signed historical rise may remain informational after the **live** rapid-rise arrow has correctly expired. |
| Closure/outage boundary looks wrong | Read the source panel and timestamp; the issuing agency's geometry takes precedence. |

## Official references and further help

- [Bureau of Meteorology — Queensland rainfall and river conditions](https://www.bom.gov.au/qld/flood/)
- [BoM 2016 Design Rainfall](https://www.bom.gov.au/water/designRainfalls/revised-ifd/?multipoint)
- [Queensland Traffic](https://qldtraffic.qld.gov.au/)
- [Australian Institute of Marine Science station observations](https://weather.aims.gov.au/#/overview)
- [BoM official warnings](https://www.bom.gov.au/)
- [Development and maintenance handover](DEVELOPMENT_HANDOVER_CURRENT.md)

## Which overlapping marker is displayed on top?

Higher severity markers are deliberately drawn in front of lower severity markers, including when flood and rainfall layers are both on. Flood icons progress **major, moderate, minor, rapid rise**; rainfall rarity icons progress **Exceptional, Very rare, Rare, Unusual, Notable**, then Less rare/Unrated. This is only a visual order; actual BoM measurements and flood stages are unchanged.


## Historical record
The superseded edition is preserved at the accepted source commit: [archived OPERATOR_GUIDE_CURRENT.md](https://github.com/Blakesmith-Intel/Q-Scope/blob/c68e7f016993ee7bb47cfd7148d16ce2b7e00665/docs/OPERATOR_GUIDE_CURRENT.md). Earlier release-specific records and existing refs remain unchanged; their instructions do not supersede this edition.
