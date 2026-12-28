# Q-SCOPE — restore protocol | 28 December 2026 AEST

Accepted runtime source: `20649f548b14edc1f18e6d8ce3244bce5fab7497` ([PR #407](https://github.com/Blakesmith-Intel/Q-Scope/pull/407)). On 28 December 2026 AEST the operator confirmed the synchronised dashboard looked excellent and reported QPS command's positive acceptance. The 242 frontend regression suites and [reviewed packaged Chromium synchronisation](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52246399471) passed. [Original Pages run](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52246654020) successfully published the site; its post-publication audit failed because it still required the retired independent Power timer. The public dashboard HTML and both rotation modules were independently byte-matched to the accepted release. The closure workflow corrects only the obsolete audit, then verifies the complete Pages run and seals the exact accepted runtime plus documentation/audit-only changes. The new tag and restore branch are `qscope-2026-12-28` and `restore/qscope-2026-12-28`; verify both before treating the closure as sealed. Historical refs are never moved.

**Controlled freeze:** Leave the accepted runtime idle for stability observation. The operator subsequently requested evaluation of a Rare-only rainfall design-table replacement; that is the sole separately scoped pending enhancement, not part of this running baseline. Do not change production rainfall classifications until source, duration and coverage acceptance pass. No unrelated feature, UI, relay, scheduled-source or monitoring changes are authorised. Normal scheduled data retrieval and publication continue.

## Verify without modifying production
```sh
git fetch origin --tags
git cat-file -t refs/tags/qscope-2026-12-28
git rev-parse 'qscope-2026-12-28^{}'
git rev-parse origin/restore/qscope-2026-12-28
git diff --name-only 20649f548b14edc1f18e6d8ce3244bce5fab7497 'qscope-2026-12-28^{}'
```
Confirm the annotated tag and restore branch resolve to the same successful closure commit; its only differences from the accepted runtime SHA above may be README, docs and the Pages verification / 28 December seal workflows. If missing or mismatched, stop; never force or repoint refs.

## Restore only with operator authorisation
1. Branch from the sealed tag, inspect main versus restore state. Preserve approved docs and runtime separately if only runtime is restored.
2. Rebuild pinned Pages production, run all source/frontend/package/browser checks and validate live source/clock, warning lifecycle, cyclone track amendments, SDCC, AIMS QC, BoM AEP and existing community impact contracts.
3. Verify independently deployed relay and live data publications separately; never roll back current source observations as if part of a code snapshot.
4. Restore by reviewed new PR, not reset or forced tag. Deploy and obtain operator visual acceptance. Record exact run IDs and source differences. Ref verification does not constitute a live rollback drill.

[Operator guide](OPERATOR_GUIDE_CURRENT.md) · [Quick reference](OPERATOR_QUICK_REFERENCE_CURRENT.md) · [Printable quick reference](Q_SCOPE_OPERATOR_QUICK_REFERENCE.pdf) · [Developer handover](DEVELOPMENT_HANDOVER_CURRENT.md) · [Restore instructions](BASELINE_RESTORE.md) · [Release record](RELEASE_NOTES_QSCOPE_20261228.md).

## Historical record
The superseded edition is preserved at the accepted source commit: [archived BASELINE_RESTORE.md](https://github.com/Blakesmith-Intel/Q-Scope/blob/c68e7f016993ee7bb47cfd7148d16ce2b7e00665/docs/BASELINE_RESTORE.md). Earlier release-specific records and existing refs remain unchanged; their instructions do not supersede this edition.
