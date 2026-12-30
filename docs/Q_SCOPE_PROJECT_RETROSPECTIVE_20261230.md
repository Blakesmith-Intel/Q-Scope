# Q-SCOPE — from 3-D radar viewer to statewide situational awareness

**30 December 2026 AEST | Completion retrospective**

A single idea became an independently built, browser-only Queensland weather, hazards and community situational-awareness platform. The user/operator reported positive QPS Command feedback on 28 December and approved operational sustainment on 30 December. Q-SCOPE remains an independent information viewer and does not issue warnings.

## Evidence-based development footprint
The earliest recoverable repository commit was **3 October 2026, 08:46:55 AEST** (initial commit 5de9f605bcd1e47ed04e6f67093f5196bacaaec3); the next commit recovered an existing browser-native StormTracker baseline. Therefore the first concept discussion may predate the repository. No original discussion timestamp or actual effort timesheet was recoverable. The last pre-closure operational/audit commit was 30 December 2026, 01:30:41 AEST (49394cee6236c2b97229b45d7bf2913a2ccd8d0e).

- **88 calendar days** from first recorded development date to release date (89 dates inclusive, approximately 12.6 weeks).
- **1,931 commits** reachable from the exact pre-closure production commit, including 3 source-audit bot commits; **680 first-parent commits**.
- **47 separate AEST dates** with repository author-timestamp activity.
- **184 commit-activity clusters** when a gap exceeding 30 minutes starts a new cluster.
- **113.9 hours of commit-window span** on the 30-minute grouping method, equivalent in duration to 14.2 eight-hour days. This is an activity proxy, not person-hours, elapsed computer runtime or a timesheet.
- **248 frontend regression suites** passed for the final Rare integration; packaged Chromium tested layouts, markers, reports, exports and source fallback safeguards.
- **Ten dashboard panels**, five Rare AEP categories, **2,037** verified previous reference grid cells, 11 AIMS marine observation stations, and genuine 30-minute radar playback with up to seven observations.

| Month | Commits | Dates with activity | 30-minute cluster-window hours |
|---|---:|---:|---:|
| October (from 3rd) | 1,248 | 24 | 76.0 |
| November | 497 | 12 | 23.8 |
| December (to release) | 186 | 11 | 14.1 |
| Total | 1,931 | 47 | 113.9 |

The timestamps record commits, not attention. Sort authors' timestamps in AEST, calculate gaps between consecutive commits, sum only gaps of at most 30 minutes, and split the resulting durations into month boundaries. Isolated commits have zero span. Under a 15-minute rule the observable span is 52.8 hours; at 60 minutes, 165.4 hours. The differing windows demonstrate why it would be misleading to claim any of these values as the actual hours invested. Uncommitted research, planning, discussions, live validation, operator feedback and off-repository work are not captured; autonomous activity and idle time can occur inside clusters. No estimate is presented as a billable labour total.

## From initial concept to final release

| Period | Development milestone |
|---|---|
| 3 October | Browser-native Cesium viewer; live BoM reflectivity, georeferenced radar, 3-D research, persistent storm tracks and confidence-aware inferred volumes. |
| 7–17 October | Native radar/Doppler, site selection, NSW border coverage, map controls, sealed rollback points; V10 simplified UI and official cyclone forecast UI. |
| 18–31 October | Flood gauges, official rainfall thresholds and local IFD, power and roads, warning polygons; public source correctness and desktop/mobile reliability. |
| 10 November | StormTracker renamed Q-SCOPE (8853da24); research wind/hook previews kept separate from operational measured observations. |
| 12–26 November | Genuine seven-frame radar loop, official warning and observed-wind pathways, SES/forecast district reports, 20 November eight-panel wallboard, rain reporting-day protection. |
| 3–13 December | Separate hourly/since-9-am AEP, consolidated council impacts and persistent official flood warning lifecycle; observed lightning with temporal age and genuine radar frame alignment. |
| 14–28 December | Provider-based top five impacted LGAs, lightning performance fixes, cyclone watch/warning track restoration; verified SDCC activation postures, AIMS marine wind/rain, shared 15-second static-display rotation and QPS Command positive feedback. |
| 29–30 December | Alternating official cyclone/flood warnings, independent live flood status and final-warning handling, crossfade, independent SES audit, full Rare-table coverage parity and completed operational acceptance. |

## Verification and reproducibility
- [First repository commit](https://github.com/Blakesmith-Intel/Q-Scope/commit/5de9f605bcd1e47ed04e6f67093f5196bacaaec3) and [recovered StormTracker baseline](https://github.com/Blakesmith-Intel/Q-Scope/commit/34129bb7252cecbe7cc083b09ed855dbdd1ce720).
- [Pre-closure production history](https://github.com/Blakesmith-Intel/Q-Scope/commits/49394cee6236c2b97229b45d7bf2913a2ccd8d0e/), [final review](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52551703578) and [production audit](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52553028661).
- Reproduce counts from a non-shallow clone with `git rev-list --count 49394cee6236c2b97229b45d7bf2913a2ccd8d0e`, `git rev-list --count --first-parent <sha>`, and `git log --format=%aI <sha>`. The closure documentation itself is excluded from the metrics.

**Bottom line:** an approximately three-month recorded development journey from experimental radar visualisation to a validated, feature-complete operations display bringing together public weather, warning and impacts data. This is operational sustainment, not abandonment; the live agency feeds continue to refresh.
