"""Audit the frozen source-evidence candidate; never publish warning status."""
import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data/flood-catchment-lga-candidate-v1.json").read_text())
REPORT = (ROOT / "frontend/src/context-layers/qscope-community-impact-v1.js").read_text()

class CachedJoin(unittest.TestCase):
    def test_exact_roster(self):
        roster = json.loads("[" + re.search(r"COUNCILS=Object\.freeze\(\[([\s\S]*?)\]\.sort", REPORT)[1] + "]")
        mapping = DATA["councilMapping"]
        self.assertEqual(len(roster), 78)
        self.assertEqual(len(mapping), 78)
        self.assertEqual(set(mapping.values()), set(roster))
        self.assertEqual(mapping["Weipa Town"], "Weipa")

    def test_unique_aac_and_boundary_quarantine(self):
        self.assertFalse(DATA["operational"])
        rows = DATA["catchments"]
        self.assertEqual(len(rows), 250)
        self.assertEqual(len({(r["product"], r["attributes"]["AAC"]) for r in rows}), 250)
        review = []
        for r in rows:
            for hit in r["lgas"]:
                self.assertEqual(hit["council"], DATA["councilMapping"][hit["lga"]])
                self.assertGreater(hit["overlapKm2"], 0)
                self.assertEqual(hit["boundaryReview"], hit["overlapKm2"] < 0.01)
                if hit["boundaryReview"]:
                    review.append(hit)
        self.assertEqual(len(review), 7)
        watch = {h["council"] for r in rows if r["product"] == "IDM00020" for h in r["lgas"] if not h["boundaryReview"]}
        self.assertEqual(watch, set(DATA["councilMapping"].values()))

    def test_original_bulletin_aac_correspondence(self):
        index = {(r["attributes"]["PRODUCT_ID"], r["attributes"]["AAC"]) for r in DATA["catchments"] if r["product"] == "IDM00017"}
        editions = DATA["bulletinVerification"]
        self.assertEqual(len(editions), 8)
        self.assertEqual(sum(e["phase"] == "FIN" for e in editions), 3)
        for e in editions:
            self.assertTrue(e["areas"])
            self.assertEqual(len(e["files"]), 2)
            self.assertTrue(all(f["titleFound"] for f in e["files"]))
            if e["phase"] == "FIN":
                self.assertTrue(all(f["finalPhrase"] for f in e["files"]))
            for a in e["areas"]:
                self.assertIn((e["product"], a["aac"]), index)
                self.assertTrue(a["matched"])
                self.assertEqual(a["phase"], e["phase"])

if __name__ == "__main__":
    unittest.main()
