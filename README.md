# Q-SCOPE — Queensland Situational Awareness

Browser-based Queensland weather, hazards and community situational awareness. Independent viewer, not an official warning or dispatch authority.

**Current accepted production: 28 December 2026 AEST.** [Map](https://blakesmith-intel.github.io/Q-Scope/) · [Dashboard](https://blakesmith-intel.github.io/Q-Scope/dashboard.html).

Accepted runtime source: `20649f548b14edc1f18e6d8ce3244bce5fab7497` ([PR #407](https://github.com/Blakesmith-Intel/Q-Scope/pull/407)). On 28 December 2026 AEST the operator confirmed the synchronised dashboard looked excellent and reported QPS command's positive acceptance. The 242 frontend regression suites and [reviewed packaged Chromium synchronisation](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52246399471) passed. [Original Pages run](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52246654020) successfully published the site; its post-publication audit failed because it still required the retired independent Power timer. The public dashboard HTML and both rotation modules were independently byte-matched to the accepted release. The closure workflow corrects only the obsolete audit, then verifies the complete Pages run and seals the exact accepted runtime plus documentation/audit-only changes. The new tag and restore branch are `qscope-2026-12-28` and `restore/qscope-2026-12-28`; verify both before treating the closure as sealed. Historical refs are never moved.

**Controlled freeze:** Leave the accepted runtime idle for stability observation. The operator subsequently requested evaluation of a Rare-only rainfall design-table replacement; that is the sole separately scoped pending enhancement, not part of this running baseline. Do not change production rainfall classifications until source, duration and coverage acceptance pass. No unrelated feature, UI, relay, scheduled-source or monitoring changes are authorised. Normal scheduled data retrieval and publication continue.

## Current documentation
[Operator guide](docs/OPERATOR_GUIDE_CURRENT.md) · [Quick reference](docs/OPERATOR_QUICK_REFERENCE_CURRENT.md) · [Printable information sheet](docs/Q_SCOPE_OPERATOR_QUICK_REFERENCE.pdf) · [Developer handover](docs/DEVELOPMENT_HANDOVER_CURRENT.md) · [Restore instructions](docs/BASELINE_RESTORE.md) · [Release record](docs/RELEASE_NOTES_QSCOPE_20261228.md). [Development freeze](docs/ACTIVE_WISHLIST.md).

## Operational scope
Native BoM radar and independent Doppler, Weatherzone observed lightning, official severe-weather/thunderstorm and flood warnings, cyclone forecasts, river gauges, observed BoM/AIMS wind, source-specific rainfall/AEP, road closures, Energex/Ergon outages, water notices and QFD incident context. Consolidated LGA report and ten-panel synchronised operations wallboard with disaster-management activation postures. See the current guide for source limitations and operation.

## Historical record
The superseded edition is preserved at the accepted source commit: [archived README.md](https://github.com/Blakesmith-Intel/Q-Scope/blob/c68e7f016993ee7bb47cfd7148d16ce2b7e00665/README.md). Earlier release-specific records and existing refs remain unchanged; their instructions do not supersede this edition.
