# Q-SCOPE — operator quick reference | 1 January 2027 AEST

[Map](https://blakesmith-intel.github.io/Q-Scope/) · [Dashboard](https://blakesmith-intel.github.io/Q-Scope/dashboard.html) · [Full guide](OPERATOR_GUIDE_CURRENT.md) · [Printable PDF](Q_SCOPE_OPERATOR_QUICK_REFERENCE.pdf) · [FAQ](QScope_FAQ_Troubleshooting.pdf)

| Menu | Use |
|---|---|
| Radar & Storm Analysis | Seven genuine five-minute rain scans across 30 minutes when complete, independent Doppler, timeline, playback speed, observed lightning, 3-D and storm tracking. |
| Severe Weather | Official BoM severe weather/thunderstorm and flood warning/watch polygons, flood gauges, Land & coastal wind (BoM), Marine observations (AIMS) and clickable official cyclone advice/track areas. |
| Rainfall Observations | Since 9 am AEST, last hour, completed 24 h to 9 am; totals and Rare AEP benchmark reports by SES region or BoM forecast district; independent Marine rainfall/report (AIMS) (since 9 am and last hour). |
| Community Impacts | Road closures, Energex/Ergon power, QFD incidents, consolidated LGA roads/power/water/flood warning report and CSV. |

## Observed lightning
In **Radar & Storm Analysis**, enable **Observed lightning** (off by default). Use its opacity slider and the map legend. Plus (+) means negative cloud-to-ground; cross (×) means positive cloud-to-ground; square (□) means cloud-to-cloud. The newest 0–10-minute observations are white on Satellite or charcoal on Street; 10–20 minutes are purple and 20–30 minutes darker purple. Age is relative to the displayed genuine radar frame, not the wall clock. Observations persist across frames until 30 minutes old, and future observations are excluded. New data is automatically retrieved every minute while enabled and visible, including catch-up after returning to the tab. The live source may publish late; no manual reload is normally required. A paused browser or unavailable source can delay updates. A blank or unavailable layer does not establish no lightning. Weatherzone observations are not a BoM warning or a complete lightning detection service.


**Dashboard:** select Dashboard, then Map view to return; ten panels; full-height left DDMG/LDMG posture lists, source-specific countdowns, since-9-am and last-hour BoM-only AEP. Power provider/top-five LGA, Land & coastal/Marine Wind and Rain pages, active severe-weather IDs and cyclone/flood faces rotate together every 15 seconds, with a 300 ms crossfade. Cyclone/flood faces always alternate, including verified nil. Source refreshes remain independent. Marine (AIMS) mean wind is not a Land & coastal (BoM) gust; Marine rainfall is excluded from BoM AEP. The network labels are not geographic exclusions.

**Rare AEP:** 1 in 100, 200, 500, 1,000 and 2,000; next-longer published duration since 9 am, exact hour and 24 h rows. Unrated is unknown; retain measured totals. All 2,037 former IFD cells covered; Lady Elliot Island and Lucinda Point remain Unrated pending exact-table retrieval. AEP is not flood severity.

**Flood warnings:** retained until official resolution; watches retain official expiry. Water notices retained until verified lift. Stale, partial or unavailable is not a verified zero. Consult issuing authorities. Inferred storm products and lightning overlay are situational awareness, not official warnings.

## Read the rotating wallboard

| Tile | Operational interpretation |
|---|---|
| Flood gauges | Summary ↔ Top 10 every 15 s. Current verified Major → Moderate → Minor → Crossing → Rapid rise/elevated. Within stage/crossing, highest metres above the local verified threshold first; rapid/elevated highest verified positive rise rate first; unknown last, then name/ID. Not raw height. ↑ rising, ↓ falling, — steady/unavailable; height and catchment shown. Ordinary below-minor, stale and unverified excluded. |
| Rain gauges | Land & coastal ↔ Marine ↔ combined Top 10 since 9 am AEST. Highest positive eligible totals first, never summed; Queensland-verified BoM and reviewed Marine stations only. Both rainfall HTML exports exclude interstate and location-unverified stations. AEP peaks show each gauge's verified catchment. |
| Wind | Yellow sustained mean gale 63–88 km/h; orange damaging gust 90–124; red destructive gust ≥125 or destructive mean ≥89. Neutral below threshold and zero. Displayed-value basis; BoM gust ≠ AIMS mean. |
| Official warnings | Initial Major/Moderate/Minor use stated severity; ungraded General; Watch separate. Count distinct Queensland bulletins once, no plus signs; interstate-only/final warnings excluded. All approved same-edition header hazards shown. |
| Cyclone | Active/retained advice has priority. When independently clear, attempt official outlook, seven pairwise maximum probabilities with BoM colours. Outlook unavailable → qualified advice status. Not Queensland impact likelihood. |
| Critical transport and power | Road closures ↔ verified rail cancellations ↔ MSQ formal warnings/port closures; pages rotate. Fresh verified empty differs from unverified. Power Top 5 independently calculated from provider incidents and government LGA boundaries, each event assigned once; unresolved counts remain separate. |

**Command briefing:** Q-SCOPE provides observed and issued statewide situational awareness; consult official warnings/forecasters and the relevant operations or lead-agency reporting for forecasts, decisions and impacts. Missing data is not an all-clear.
