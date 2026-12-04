#!/usr/bin/env python3
import unittest
from qscope_water_source_probe_v1 import redland, tablelands, unity_probe

def notice(id,typ,location="Test Street"):
    return f'<a href="/Water-supply-and-sewerage/Water-outages/water-and-sewerage-{id}">Event type <span>{typ}</span> Service impact Outage Location {location} Reason Burst main Reference WO{id}</a>'

class SourceTests(unittest.TestCase):
    def test_redland_filters_planned_and_sewer(self):
        html="<h1>Water Service Interruptions</h1>3 Current Notices"+notice(1,"Water - Unplanned Interruption")+notice(2,"Water - Planned Interruption")+notice(3,"Sewerage - Unplanned Interruption")+"Page 1 of 1"
        result=redland(html)
        self.assertEqual([v["id"] for v in result["events"]],["WO1"])
    def test_partial_not_zero(self):
        with self.assertRaises(ValueError):
            redland("Water Service Interruptions 2 Current Notices"+notice(1,"Water - Unplanned Interruption"))
    def test_explicit_empty(self):
        self.assertEqual(redland("Water Service Interruptions 0 Current Notices")["events"],[])
    def test_paginated_rejected(self):
        with self.assertRaises(ValueError):
            redland("Water Service Interruptions 1 Current Notices"+notice(1,"Water - Planned Interruption")+"Page 1 of 2")
    def test_quality_independent_scope(self):
        text="Boil Water Notices. A boil water notice (BWN) remains in place for two properties connected to the Ravenshoe water supply scheme. Until further notice."
        # Match actual page case and ensure no duplicated notice.
        result=tablelands(text.replace("Until","until"))
        self.assertEqual(result["scope"],"quality")
        self.assertEqual(len(result["events"]),1)
        with self.assertRaises(ValueError):
            tablelands("Boil Water Notices: generic advice only")
    def test_unity_review_only(self):
        result=unity_probe("Current outages Example Unplanned outage Recently completed Other Unplanned outage")
        self.assertEqual(result["unplanned_labels"],1)
        self.assertEqual(result["status"],"review_required")
if __name__=="__main__":
    unittest.main()
