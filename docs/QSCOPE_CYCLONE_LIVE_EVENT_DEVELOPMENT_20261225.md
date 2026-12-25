# Q-Scope | live cyclone development 25 December 2026

Scope: isolated cyclone ingestion, product correlation, wallboard and existing cyclone layer. No deployment from this branch.

- Live probe verified original BoM anonymous FTP IDQ20023.xml / .txt, IDQ24500.cap.xml and IDQ65248.gml. GML decoded 16 source features. CI runner HTTPS responses were 403; the official Queensland index lists IDQ20023 and IDQ65002 separately.
- Private ingestion reads allowlisted advice and GML slots. Independent status, actual source issue/expiry, hashes and exact disturbance-ID association. No raw data in Git, Pages or CI artifacts.
- Wallboard reuses the existing warning index heartbeat. Verified all-clear remains normal. Open original advice and map; show verified details or explicitly incomplete source status.
- Existing map layer shares the contract and renders original watch and warning polygons separately from likely-tracks areas. Other layers and camera controller are untouched.
- Browser fetch uses relative same-origin `./internal/cyclones.json`. The public GitHub Pages shell cannot itself provide the prior access-controlled manifest. Continuous private source delivery remains a production gate. Do not publish raw or decoded BoM cyclone files to the repository or public Pages. Validate full pinned production packaging and browser visual acceptance before deployment.
