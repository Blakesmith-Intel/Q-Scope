# Q-SCOPE — Queensland Situational Awareness

Browser-based Queensland weather, hazards and community situational awareness. Formerly StormTracker. Independent viewer, not an official warning or dispatch authority.

**Current accepted production: 13 December 2026 AEST.** [Map](https://blakesmith-intel.github.io/Q-Scope/) · [Dashboard](https://blakesmith-intel.github.io/Q-Scope/dashboard.html).

Accepted source: `c68e7f016993ee7bb47cfd7148d16ce2b7e00665`. [Production deployment](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/49011345703) succeeded; [review and actual Cesium browser validation](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/49011127456) succeeded; [PR #379](https://github.com/Blakesmith-Intel/Q-Scope/pull/379) merged. Operator confirmed that lightning automatically refreshes in line with radar frames on 13 December 2026 AEST and approved the consolidated freeze and documentation closure. The restore branch `restore/qscope-2026-12-13` points at this exact deployed commit. The annotated tag `qscope-2026-12-13` is created by the guarded seal workflow and must be verified before claiming the seal is complete. Documentation-only changes are recorded separately from the accepted executable source.

**Change freeze:** No further feature development or operational changes are authorised. Resume only on explicit operator instruction; the operator described a Category 5 cyclone off Townsville as the threshold for reconsidering development, not an automatic trigger or permission to modify production. Preserve every earlier tag and restore branch. Normal scheduled source refresh and published data updates continue.

## Current documentation
[Operator guide](docs/OPERATOR_GUIDE_CURRENT.md) · [Quick reference](docs/OPERATOR_QUICK_REFERENCE_CURRENT.md) · [Printable information sheet](docs/STORMTRACKER_LAYERS_INFORMATION.pdf) · [Developer handover](docs/DEVELOPMENT_HANDOVER_CURRENT.md) · [Restore instructions](docs/BASELINE_RESTORE.md) · [Release record](docs/RELEASE_NOTES_QSCOPE_20261213.md). [Development freeze](docs/ACTIVE_WISHLIST.md).

## Operational scope
Native BoM radar and independent Doppler, Weatherzone observed lightning, official severe-weather/thunderstorm and flood warnings, cyclone forecasts, river gauges, observed wind, rainfall/AEP, road closures, Energex/Ergon outages, water notices and QFD incident context. Consolidated LGA report and wallboard. See the current guide for source limitations and operation.

## Historical record
The superseded edition is preserved at the accepted source commit: [archived README.md](https://github.com/Blakesmith-Intel/Q-Scope/blob/c68e7f016993ee7bb47cfd7148d16ce2b7e00665/README.md). Earlier release-specific records and existing refs remain unchanged; their instructions do not supersede this edition.
