# Q-SCOPE — restore protocol | 13 December 2026 AEST

Accepted source: `c68e7f016993ee7bb47cfd7148d16ce2b7e00665`. [Production deployment](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/49011345703) succeeded; [review and actual Cesium browser validation](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/49011127456) succeeded; [PR #379](https://github.com/Blakesmith-Intel/Q-Scope/pull/379) merged. Operator confirmed that lightning automatically refreshes in line with radar frames on 13 December 2026 AEST and approved the consolidated freeze and documentation closure. The restore branch `restore/qscope-2026-12-13` points at this exact deployed commit. The annotated tag `qscope-2026-12-13` is created by the guarded seal workflow and must be verified before claiming the seal is complete. Documentation-only changes are recorded separately from the accepted executable source.

**Change freeze:** No further feature development or operational changes are authorised. Resume only on explicit operator instruction; the operator described a Category 5 cyclone off Townsville as the threshold for reconsidering development, not an automatic trigger or permission to modify production. Preserve every earlier tag and restore branch. Normal scheduled source refresh and published data updates continue.

## Verify without modifying production
```sh
git fetch origin --tags
git rev-parse 'qscope-2026-12-13^{}'
git rev-parse origin/restore/qscope-2026-12-13
# Both must be c68e7f016993ee7bb47cfd7148d16ce2b7e00665
git diff --stat 'qscope-2026-12-13^{}' origin/restore/qscope-2026-12-13
# Expected: no differences.
```
The new tag must be annotated, not a lightweight pointer. If either reference is missing or mismatched, stop and investigate; never force or repoint a historical ref.

## Restore only with operator authorisation
1. Branch from the exact sealed SHA; review current main versus the restore point. Preserve current documentation separately if restoring runtime only.
2. Rebuild the same pinned production Pages pipeline and run all applicable source, frontend, package and browser checks. Verify seven-frame radar, independent Doppler, source time, camera, lightning refresh/age/contrast, warnings, water, flood gauge and report contracts.
3. Check independently deployed relay and current data branches against their own recorded source and health; do not roll back external or published data as if part of the code seal.
4. Use a reviewed new rollback commit; never reset main or move historical refs. Deploy and obtain live operator acceptance. Record exact source, run IDs and any failures. A restore-ref check is not an executed disaster-recovery drill.

[Operator guide](OPERATOR_GUIDE_CURRENT.md) · [Quick reference](OPERATOR_QUICK_REFERENCE_CURRENT.md) · [Printable information sheet](STORMTRACKER_LAYERS_INFORMATION.pdf) · [Developer handover](DEVELOPMENT_HANDOVER_CURRENT.md) · [Restore instructions](BASELINE_RESTORE.md) · [Release record](RELEASE_NOTES_QSCOPE_20261213.md).

## Historical record
The superseded edition is preserved at the accepted source commit: [archived BASELINE_RESTORE.md](https://github.com/Blakesmith-Intel/Q-Scope/blob/c68e7f016993ee7bb47cfd7148d16ce2b7e00665/docs/BASELINE_RESTORE.md). Earlier release-specific records and existing refs remain unchanged; their instructions do not supersede this edition.
