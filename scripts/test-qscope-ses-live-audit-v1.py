#!/usr/bin/env python3
"""Prove service unavailability cannot be confused with successful validation."""
import importlib.util
from pathlib import Path
from urllib.error import HTTPError,URLError
import socket
import unittest

spec=importlib.util.spec_from_file_location("live_audit",Path(__file__).with_name("run-qscope-ses-live-audit-v1.py"))
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class Tests(unittest.TestCase):
    def test_temporary_http_and_network(self):
        for code in (429,500,502,503,504):
            self.assertTrue(module.temporary_transport_failure(HTTPError("https://example.invalid",code,"source unavailable",None,None)))
        self.assertTrue(module.temporary_transport_failure(URLError(TimeoutError())))
        self.assertTrue(module.temporary_transport_failure(URLError(socket.gaierror(socket.EAI_AGAIN,"temporary DNS"))))
        for code in (400,401,403,404):
            self.assertFalse(module.temporary_transport_failure(HTTPError("https://example.invalid",code,"invalid",None,None)))
        self.assertFalse(module.temporary_transport_failure(URLError("certificate verify failed")))
    def test_outage_stops_audit_before_any_success(self):
        calls=[];messages=[]
        def runner(script,*args):
            calls.append(script)
            raise HTTPError("https://example.invalid",503,"Service Temporarily Unavailable",None,None)
        self.assertFalse(module.audit(runner,lambda msg,warning=False:messages.append((msg,warning))))
        self.assertEqual(len(calls),1)
        self.assertEqual(len(messages),1)
        self.assertTrue(messages[0][1])
        self.assertIn("NOT verified",messages[0][0])
        self.assertIn("no changes published",messages[0][0])
    def test_mapping_and_non_transient_http_still_fail(self):
        for err in (ValueError("invalid SES data"),AssertionError("incomplete coverage"),HTTPError("https://example.invalid",404,"invalid",None,None)):
            def runner(*args):raise err
            with self.assertRaises(type(err)):
                module.audit(runner,lambda *args,**kwargs:self.fail("Failure reported as advisory or success"))
    def test_exact_station_integrity(self):
        regions=[f"Region {x}" for x in range(7)]
        stations={"042123":{"latitude":-25.7448,"longitude":150.589}}
        stations.update({str(x):{"latitude":-25.0,"longitude":150.0} for x in range(1,7)})
        base={"stations":{k:v for k,v in stations.items() if k!="042123"}}
        inventory={"stations":stations,"liveStationCount":1500,"additionalLiveStations":1,"additionalLiveStationIds":["042123"]}
        rows={k:{**v,"region":regions[i]} for i,(k,v) in enumerate(stations.items())}
        rows["1"].update(assignment="nearest",state="NSW",crossBorder=True)
        ses={"regions":regions,"stations":rows,"matchedStationCount":7,"unmatchedStationCount":0,"nearestAssignedCount":1,"crossBorderCount":1}
        self.assertIn("PASS: 7 gauges",module.validate(base,inventory,ses))
        rows["1"]["crossBorder"]=False
        with self.assertRaises(AssertionError):module.validate(base,inventory,ses)
        rows["1"]["crossBorder"]=True
        rows["1"]["latitude"]=-25.1
        with self.assertRaises(AssertionError):module.validate(base,inventory,ses)
        rows["1"]["latitude"]=-25.0
        del rows["1"]
        with self.assertRaises(AssertionError):module.validate(base,inventory,ses)

if __name__=="__main__":unittest.main()
