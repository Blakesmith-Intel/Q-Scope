"""Release guard for a presentation-only navigation change.
Compare the actual packaged HTML immediately before/after the overlay.
No source/feed or module changes are authorised by this check.
"""
import argparse
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path

class Inventory(HTMLParser):
    def __init__(self,html):
        super().__init__(convert_charrefs=True)
        self.ids=Counter();self.controls={};self.options=Counter();self.resources=Counter();self.select=None
        self.feed(html)
    def handle_starttag(self,tag,attrs):
        a=dict(attrs);key=a.get("id")
        if key:
            self.ids[key]+=1
            # Preserve functional attributes; visual classes, descriptive names
            # and native disclosure open state may change during reorganisation.
            self.controls[key]=(tag,tuple(sorted((k,v) for k,v in attrs if k in {"type","href","target","value","name","for","checked","disabled","multiple","min","max","step","role","aria-controls","aria-haspopup","data-product","src"})))
        if tag=="select":self.select=key
        if tag=="option" and self.select:self.options[(self.select,a.get("value"),"selected" in a,"disabled" in a)]+=1
        if tag=="script" and a.get("src"):self.resources[a["src"].split("?")[0]]+=1
        if tag=="link" and a.get("rel")=="stylesheet" and a.get("href"):self.resources[a["href"].split("?")[0]]+=1
    def handle_endtag(self,tag):
        if tag=="select":self.select=None

def verify(before,after):
    a,b=Inventory(before),Inventory(after)
    failures=[]
    for k,count in a.ids.items():
        if b.ids[k]!=count:failures.append("missing/duplicated ID: "+k)
        elif a.controls[k]!=b.controls[k]:failures.append("changed functional attributes: "+k)
    for k,count in a.options.items():
        if b.options[k]!=count:failures.append("removed/changed select option: "+repr(k))
    for k,count in a.resources.items():
        if b.resources[k]<count:failures.append("removed resource: "+k)
    if failures:raise ValueError("\n".join(failures))
    return {"retainedIds":len(a.ids),"retainedOptions":sum(a.options.values()),"retainedResources":sum(a.resources.values())}

def main():
    p=argparse.ArgumentParser();p.add_argument("before",type=Path);p.add_argument("after",type=Path);a=p.parse_args()
    print("NAVIGATION_PRESERVATION",verify(a.before.read_text(),a.after.read_text()))
if __name__=="__main__":main()
