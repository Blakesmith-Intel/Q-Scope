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
    def test_tablelands_council_mixed_notice_fixture(self):
        html = (
            "<h1>Boil Water Notices</h1>"
            "<p>The recent Boil Water Notice (BWN) has been lifted for all properties connected to the Carrington Road and Herberton Road section of Atherton.</p>"
            "<p>Residents at these properties are no longer required to boil water for consumption.</p>"
            "<p>A boil water notice (BWN) remains in place for two properties connected to the Ravenshoe water supply scheme that have received a letter from us regarding ongoing BWNs. Residents at these properties must boil water for consumption until further notice.</p>"
            "<p>Boiled water notices also remain in place for two properties connected to the Ravenshoe water supply scheme that have received a letter from us regarding ongoing BWNs. Residents at these properties must boil water for consumption until further notice.</p>"
        )
        result = tablelands(html)
        self.assertEqual([event["id"] for event in result["events"]], ["tablelands-ravenshoe-bwn"])
        self.assertNotIn("explicitlyLifted", result)

    def test_tablelands_cancellation_variants(self):
        location = "the two properties connected to the Ravenshoe water supply scheme"
        for word in ("lifted", "cancelled", "canceled", "rescinded", "withdrawn", "revoked"):
            for statement in (
                f"The boil water notice for {location} has been {word}.",
                f"The recent boil water notice (BWN) has been {word} for {location}.",
                f"Council has {word} the boil water notice for {location}.",
            ):
                with self.subTest(statement=statement):
                    result = tablelands("<h1>Boil Water Notices</h1><p>"+statement+"</p>")
                    self.assertTrue(result["explicitlyLifted"])
                    self.assertEqual(result["events"], [])
        for statement in (
            f"The boil water notice for {location} no longer applies.",
            f"Residents at {location} are no longer required to boil water for consumption.",
            f"Water supplied to {location} is now safe to drink without boiling.",
            f"The boil water notice for {location} was lifted with immediate effect.",
        ):
            with self.subTest(statement=statement):
                self.assertTrue(tablelands("Boil Water Notices. "+statement)["explicitlyLifted"])

    def test_tablelands_active_variants_and_reissue(self):
        location = "the two properties connected to the Ravenshoe water supply scheme"
        for statement in (
            f"The boil water notice for {location} remains in effect.",
            f"The boil water notice for {location} is currently active.",
            f"The boil water notice for {location} still applies.",
            f"A boil water notice has been reissued for {location}.",
            f"Residents at {location} must continue to boil water.",
        ):
            with self.subTest(statement=statement):
                self.assertEqual(len(tablelands("Boil Water Notices. "+statement)["events"]), 1)

    def test_tablelands_no_false_clearance(self):
        location = "the two properties connected to the Ravenshoe water supply scheme"
        for statement in (
            f"The boil water notice for {location} has not been lifted.",
            f"It is not true that the boil water notice for {location} has been lifted.",
            f"The boil water notice for {location} will be lifted tomorrow.",
            f"The boil water notice for {location} has been lifted effective tomorrow.",
            f"The boil water notice for {location} has been lifted for one property only.",
            f"If the boil water notice for {location} has been lifted.",
            f"The previous boil water notice for {location} was lifted.",
            f"The boil water notice for {location} was previously lifted.",
            "The boil water notice for Atherton has been lifted. Ravenshoe water supply scheme.",
            "The boil water notice for one property connected to the Ravenshoe water supply scheme has been lifted.",
            "Generic instructions: water is safe to drink without boiling.",
            "The boil water notice for the whole Ravenshoe township has been lifted.",
            f"The boil water notice for {location} has been lifted. A boil water notice for {location} remains in effect.",
        ):
            with self.subTest(statement=statement):
                with self.assertRaises(ValueError):
                    tablelands("Boil Water Notices. "+statement)

    def test_tablelands_historical_or_future_cancellation_not_current(self):
        location = "the two properties connected to the Ravenshoe water supply scheme"
        active = f"A boil water notice has been reissued for {location}."
        historical = f"The previous boil water notice for {location} was lifted."
        future = f"The boil water notice for {location} will be lifted tomorrow."
        for other in (historical, future):
            self.assertEqual(len(tablelands("Boil Water Notices. "+other+" "+active)["events"]), 1)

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
