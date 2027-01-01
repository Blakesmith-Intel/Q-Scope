# Q-SCOPE — final restore protocol | 1 January 2027 AEST

Accepted operational source: [809aa6ca](https://github.com/Blakesmith-Intel/Q-Scope/commit/809aa6caedd9ec66124e278252cab7b61666ae98) (final observation labels, flood Top 10, and all preceding approved refinements). The [runtime Pages deployment](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/53098889243), [documentation Pages deployment](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/53100625368), [full regression](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/53100544113), [SES reporting checks](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/53100544159), and [latest relay deployment](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/53095804575) succeeded. Documentation source [3749c4b2](https://github.com/Blakesmith-Intel/Q-Scope/commit/3749c4b267b44bfc0d66adf3b770c8f2cecd49b7); relay source [29bd6218](https://github.com/Blakesmith-Intel/Q-Scope/commit/29bd62188a8f6c9d4bda0288ef2cb6a073f37202). The operator authorised formal resealing on 1 January 2027 AEST. The guarded seal creates annotated tag `qscope-2027-01-01` and branch `restore/qscope-2027-01-01` at the successful documentation-only closure. Verify both refs before using them. The 30 December 2026 tag and restore branch remain immutable at [718e4c9f](https://github.com/Blakesmith-Intel/Q-Scope/commit/718e4c9f67a9ed5d33438c6440f9e22bd2ba615f).

**Operational sustainment / feature complete.** Freeze discretionary development; make further changes only for demonstrated operational necessity or explicit operator direction, through reviewed, narrowly scoped changes with regression and a new recovery point. Normal source polling, scheduled publishing, independent mapping audits, Rare reference retries, data expiry and verification continue. The optional BoM cyclone outlook is source-dependent and must fall back to independently verified advice/status if unavailable; do not resume speculative development unless specifically authorised. Q-SCOPE remains an independent browser-based situational-awareness viewer, not an official warning, forecasting, dispatch or decision-making authority.

## Verify without modifying production

```sh
git fetch origin --tags
git cat-file -t refs/tags/qscope-2027-01-01
git rev-parse 'qscope-2027-01-01^{}'
git rev-parse origin/restore/qscope-2027-01-01
git diff --name-only 809aa6caedd9ec66124e278252cab7b61666ae98 'qscope-2027-01-01^{}'
git diff --name-only 29bd62188a8f6c9d4bda0288ef2cb6a073f37202 'qscope-2027-01-01^{}' -- relay .github/workflows/deploy-relay.yml frontend/src/context-layers/qscope-bom-wind-observation-model-v1.js frontend/src/qscope-cyclone-outlook-v1.js
```

The tag type must be `tag` and its peeled commit and restore branch must be identical. The runtime-to-closure diff must be limited to README, documentation and the 1 January seal workflow. The relay diff must be empty for the independently deployed relay and shared input contracts. If any check fails, stop; never force/repoint refs. The December tag and branch must still identify `718e4c9f67a9ed5d33438c6440f9e22bd2ba615f`.

## Restore only with operator authorisation
1. Branch from the sealed tag; compare against main, review release provenance and preserve any later documentation and data-source decisions.
2. Rebuild the pinned Pages package; run the full source/frontend/browser checks. Verify live radar, map, warning and SDCC products, gauge thresholds and Top 10, Queensland-only exports, AEP and catchment, network labels, wind colours, power allocation, rail and maritime coverage, and synchronized rotation.
3. Verify the independent relay and all independently published live data branches separately. Do not roll back current agency observations, current warning issues, operational postures or live snapshots as though they were frozen in the software release. Continue source freshness, retry and expiry safeguards.
4. Restore via reviewed new PR; never reset main or overwrite a sealed tag. Deploy; verify live bytes and source health, obtain operator acceptance and record exact run IDs. Ref verification is not a physical disaster recovery drill.

[Operator guide](OPERATOR_GUIDE_CURRENT.md) · [Operator guide PDF](QScope_Operator_Guide.pdf) · [Quick reference](OPERATOR_QUICK_REFERENCE_CURRENT.md) · [Printable quick reference](Q_SCOPE_OPERATOR_QUICK_REFERENCE.pdf) · [FAQ](Q_SCOPE_FAQ_TROUBLESHOOTING.md) · [FAQ PDF](QScope_FAQ_Troubleshooting.pdf) · [Developer handover](DEVELOPMENT_HANDOVER_CURRENT.md) · [Developer PDF](QScope_Developer_Handover.pdf) · [Restore](BASELINE_RESTORE.md) · [Release record](RELEASE_NOTES_QSCOPE_20270101.md).

Historical recovery: [30 December seal](https://github.com/Blakesmith-Intel/Q-Scope/tree/qscope-2026-12-30) · [30 December release record](RELEASE_NOTES_QSCOPE_20261230.md).
