#!/usr/bin/env python3
import unittest
from qscope_water_source_probe_v1 import redland, tablelands, unity_probe, sunwater_candidates, sunwater_clare_notice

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
    def test_tablelands_explicit_withdrawal_only(self):
        lifted="Boil Water Notices. The boil water notices for the two properties connected to the Ravenshoe water supply scheme have been lifted."
        self.assertTrue(tablelands(lifted)["explicitlyLifted"])
        for text in [lifted.replace("have been","have not been"),"Boil Water Notices. General advice.",lifted+" A boil water notice remains in place for two properties connected to the Ravenshoe water supply scheme. until further notice."]:
            with self.assertRaises(ValueError):tablelands(text)
    def test_unity_review_only(self):
        result=unity_probe("Current outages Example Unplanned outage Recently completed Other Unplanned outage")
        self.assertEqual(result["unplanned_labels"],1)
        self.assertEqual(result["status"],"review_required")
    def test_sunwater_clare(self):
        active="BOIL WATER ALERT – Clare Township. Sunwater advises all residents and visitors to the Clare Township to boil tap water used for drinking following an issue with the reticulation system."
        self.assertEqual(sunwater_clare_notice(active)["state"],"active_candidate")
        self.assertEqual(sunwater_clare_notice("Drinking water alert lifted in Clare township. "+active)["state"],"lifted")
        self.assertEqual(sunwater_clare_notice("Clare township: tap water used for drinking is now safe to consume.")["state"],"lifted")
        page='<h1>Recreation &amp; Safety Alerts</h1><a href="/2026/12/03/boil-water-alert-clare-township-6/">BOIL WATER ALERT – Clare Township</a><a href="/2026/11/20/boat-ramp/">Boat ramp closed</a>'
        self.assertEqual(len(sunwater_candidates(page)),1)
        with self.assertRaises(ValueError):
            sunwater_clare_notice("Clare Township: general water advice")
if __name__=="__main__":
    unittest.main()
