# Q-SCOPE — final restore protocol | 30 December 2026 AEST

Accepted operational source: [49394cee](https://github.com/Blakesmith-Intel/Q-Scope/commit/49394cee6236c2b97229b45d7bf2913a2ccd8d0e) (Rare runtime [6e9a642a](https://github.com/Blakesmith-Intel/Q-Scope/pull/417); live flood index relay [f477a193](https://github.com/Blakesmith-Intel/Q-Scope/commit/f477a1932287fd1c4aa38f89f53aced9b6b2246e)). [Pages production and public audit](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52553028661), [248 regression suites and packaged Chromium](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52551703578), and [relay deployment](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/52526910691) succeeded. The operator confirmed the live product was performing well and authorised formal closure on 30 December 2026 AEST. The immutable annotated tag `qscope-2026-12-30` and branch `restore/qscope-2026-12-30` identify the exact final documentation-only closure after its guarded successful deployment; verify both references before using the restore point.

**Operational sustainment / feature complete.** The accepted product is frozen against discretionary development. Further changes require demonstrated operational necessity or explicit direction from Command/operator; use reviewed, narrowly scoped changes, regressions and a new restore point. Continue normal source polling, scheduled data publication, hourly Rare retries, and the independent weekly/manual/mapping-change SES audit. A freeze does not freeze incoming data or expiry. No paid or credentialed sources are required. Q-SCOPE is an independent browser situational-awareness viewer, not an official warning, dispatch or decision-making authority.

## Verify without modifying production
```sh
git fetch origin --tags
git cat-file -t refs/tags/qscope-2026-12-30
git rev-parse 'qscope-2026-12-30^{}'
git rev-parse origin/restore/qscope-2026-12-30
git diff --name-only 49394cee6236c2b97229b45d7bf2913a2ccd8d0e 'qscope-2026-12-30^{}'
```
The annotated tag and restore branch must identify the same successful closure commit. Only README.md, docs/* and the 30 December seal workflow may differ from the accepted operational source. If either reference is missing or differs, stop; never force or repoint it. Earlier refs remain intact.

## Restore only with operator authorisation
1. Branch from the sealed tag, inspect main versus restore state and confirm exact release provenance. Preserve current documentation separately if only runtime is restored.
2. Rebuild pinned Pages production. Run full source/frontend/package/browser checks and verify live map, gauge, radar, flood, warnings, SDCC, AIMS, Rare reference coverage and wallboard contracts, including independent source refresh and shared rotation.
3. Verify independently deployed relay and live data branches separately. Do not roll back current agency observations as if part of the code snapshot. For a verified rollback follow original source policies; no interpolated thresholds or cadence changes.
4. Restore through a reviewed new PR, never reset main or force a tag. Deploy, verify live bytes, obtain operator acceptance and record exact run IDs and source differences. Ref verification is not a physical disaster recovery drill.

[Operator guide](OPERATOR_GUIDE_CURRENT.md) · [Operator guide PDF](QScope_Operator_Guide.pdf) · [Quick reference](OPERATOR_QUICK_REFERENCE_CURRENT.md) · [Printable quick reference](Q_SCOPE_OPERATOR_QUICK_REFERENCE.pdf) · [FAQ](Q_SCOPE_FAQ_TROUBLESHOOTING.md) · [FAQ PDF](QScope_FAQ_Troubleshooting.pdf) · [Developer handover](DEVELOPMENT_HANDOVER_CURRENT.md) · [Developer PDF](QScope_Developer_Handover.pdf) · [Restore](BASELINE_RESTORE.md) · [Release record](RELEASE_NOTES_QSCOPE_20261230.md).

[Archived 28 December accepted baseline](RELEASE_NOTES_QSCOPE_20261228.md) and [29 December wallboard release record](RELEASE_NOTES_QSCOPE_20261229_WALLBOARD.md) remain historical. Never move previous restore refs.
