# Q-Scope | live cyclone development 25 December 2026

Scope: isolated cyclone ingestion, product correlation, wallboard and existing cyclone layer. No deployment from this branch.

- Live probe verified original BoM anonymous FTP IDQ20023.xml / .txt, IDQ24500.cap.xml and IDQ65248.gml. GML decoded 16 source features. CI runner HTTPS responses were 403; the official Queensland index lists IDQ20023 and IDQ65002 separately.
- Private ingestion reads allowlisted advice and GML slots. Independent status, actual source issue/expiry, hashes and exact disturbance-ID association. No raw data in Git, Pages or CI artifacts.
- Wallboard reuses the existing warning index heartbeat. Verified all-clear remains normal. Open original advice and map; show verified details or explicitly incomplete source status.
- Existing map layer shares the contract and renders original watch and warning polygons separately from likely-tracks areas. Other layers and camera controller are untouched.
- Browser fetch uses relative same-origin `./internal/cyclones.json`. The public GitHub Pages shell cannot itself provide the prior access-controlled manifest. Continuous private source delivery remains a production gate. Do not publish raw or decoded BoM cyclone files to the repository or public Pages. Validate full pinned production packaging and browser visual acceptance before deployment.

## QDMA / existing relay production-path audit (25 December 2026)

Read-only live checks on the active 04U event, draft PR #387:
- [QDMA source inventory and CAP](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/51764483896): existing BOM_Land_Warnings_RO public ArcGIS service is healthy but lists only the existing five land warning layers. Queensland production and UAT CycloneActive MapServer return ArcGIS error 404; do not interpret those as an all-clear. Public QDMA service catalogue and ArcGIS organisation search found no applicable current cyclone forecast feature layer.
- [Public QDMA web map / original BoM CAP](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/51764614434): the public "1. Tropical cyclone" web map contains AEP climatological risk and administrative boundaries, not the active track. Queensland CAP-AU endpoint returned EDXLDistribution with no alert records; not evidence of no active cyclone. WMO relays current BoM IDQ24500 CAP with area description but no polygon, no forecast geometry, no intensity/location/movement fields. It cannot replace advice XML or forecast GML.
- [Isolated metadata-only Worker preview](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/51764815515) and [same server-side headers as accepted relay](https://github.com/Blakesmith-Intel/Q-Scope/actions/runs/51764973607): BoM FWO direct HTTPS IDQ20023.xml, IDQ65248.gml and IDQ24500.cap.xml returned 403; alternate HTTPS host timed out. The preview version is not bound to production routing and returns only transport metadata/hashes, not source products. Production warning heartbeat was verified unchanged both times.
- BoM FTP from isolated CI still supplies the genuine current source pair and map entities. Do not use advisory-only CAP as if it were full original advice, or draw any polygon from an area name. Existing public GIS2Web documented access is registered-user service; no credentials or paid sources introduced.
- No merge or deployment. Production gate remains a continuously refreshed, access-controlled handoff from the proven FTP source. A private ingestion schedule + authenticated cache on existing infrastructure is an architecture decision that requires operator approval; no public Pages snapshots or unverified geometry.

## Architecture correction

The experimental KV/login/scheduled handoff has been withdrawn: no new permissions, account features, credentials, operator unlock, paid service or production changes. Reuse the existing warning index and relay patterns; explicitly validate the actual published advice and forecast track-map pages (the river bulletin relay already uses the same wrap_fwo.pl HTML pattern). Missing source coverage is not an all-clear or permission to invent geometry. No new public redistribution or persistent data storage introduced.
