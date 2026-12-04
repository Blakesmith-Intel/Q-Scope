#!/usr/bin/env python3
import json
import unittest
from qscope_water_hybrid_v1 import guardian_evidence,GUARDIAN

class HybridTests(unittest.TestCase):
    def test_empty_never_all_clear(self):
        r=guardian_evidence({"type":"FeatureCollection","features":[]})
        self.assertEqual(r["status"],"supplementary_checked")
        self.assertFalse(r["completeWaterCoverage"])
        self.assertEqual(r["events"],[])
    def test_new_format_requires_review(self):
        r=guardian_evidence({"features":[{"id":1,"properties":{"title":"Boil water notice","location":"Example"},"temporal":{"start":"2026-12-04"}}]})
        self.assertEqual(r["status"],"review_required")
        self.assertEqual(r["candidateCount"],1)
        self.assertEqual(r["events"],[])
        self.assertEqual(r["candidateSchemas"][0]["propertyKeys"],["location","title"])
    def test_double_encoded(self):
        self.assertEqual(guardian_evidence(json.dumps([]))["recordCount"],0)
    def test_invalid(self):
        for value in ["", "Access denied", {}, {"features":[1]}, None]:
            with self.assertRaises(ValueError):
                guardian_evidence(value)
    def test_inventory(self):
        self.assertEqual(len(GUARDIAN),5)
        self.assertEqual(GUARDIAN["Barcaldine"][1],("bulletin","outages"))

if __name__=="__main__":
    unittest.main()
