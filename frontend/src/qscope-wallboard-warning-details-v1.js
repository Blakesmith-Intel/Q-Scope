// Wallboard text is drawn exclusively from current official product wording
// and independently verified source-matched polygons; no inferred warnings.
const clean=v=>String(v??"").replace(/\s+/g," ").trim();
const unique=xs=>[...new Map(xs.map(clean).filter(Boolean).reverse().map(v=>[v.toLowerCase(),v])).values()].reverse();
const date=v=>Number.isFinite(Date.parse(v))?v:null;
const sourceUrl=code=>"https://www.bom.gov.au/warning/"+(/IDQ2103[35]/.test(code)?"severe-thunderstorm-warning":"severe-weather-warning")+"/"+code;
export function wallboardWarningDetails(code,p,verifiedPolygons,{now=Date.now()}={}){
 const available=p?.status==="active"||p?.status==="geometry-unavailable";
 const live=available&&(!p.expiresUtc||Date.parse(p.expiresUtc)>now);
 const w=(verifiedPolygons??[]).filter(x=>x.productCode===code&&x.official===true&&Date.parse(x.expiresUtc)>now);
 // Never display a previous cancellation or expired bulletin on a listed-active
 // product. Numeric estimates must be quoted from the active bulletin itself.
 const bulletin=live&&p.description&&p.headline?{
  headline:clean(p.headline),description:clean(p.description),instruction:clean(p.instruction),
  area:clean(p.areaDescription),issued:date(p.bulletinIssuedUtc??p.issuedUtc),expires:date(p.expiresUtc)
 }:null;
 const hazards=unique([...(live?p.hazardAssessment?.hazards??[]:[]),...(live?p.hazardAssessment?.highEnd??[]:[]),
  ...w.flatMap(x=>[...(x.hazardAssessment?.hazards??[]),...(x.hazardAssessment?.highEnd??[]),...(x.hazardAssessment?.hazards?.length?[]:String(x.phenomena??"").split(","))])]);
 const highEnd=unique([...(live?p.hazardAssessment?.highEnd??[]:[]),...w.flatMap(x=>x.hazardAssessment?.highEnd??[])]);
 const lg=unique(w.filter(x=>x.ldmgStatus==="verified").flatMap(x=>x.ldmgs??[])).sort();
 const dd=unique(w.filter(x=>x.ddmgStatus==="verified").flatMap(x=>x.ddmgs??[])).sort();
 const areaPartial=w.some(x=>x.ldmgStatus!=="verified"||x.ddmgStatus!=="verified");
 const sentences=bulletin?.description.split(/(?<=[.!?])\s+/).map(clean).filter(Boolean)??[];
 const hazardSentences=sentences.filter(x=>/\b(?:rainfall|rain|wind|gusts?|hail|flash flooding|thunderstorms?|tornado|eas(?:e|ing)|locations? which may be affected)\b/i.test(x));
 const candidates=hazardSentences.length?hazardSentences:sentences;
 const quantified=candidates.filter(x=>/\d+\s*(?:mm|km\/h|kilometres per hour|centimetres|cm)\b/i.test(x));
 const locations=candidates.filter(x=>/\blocations? (?:which |that )?may be affected\b/i.test(x));
 const keyLines=unique([...quantified,...locations,...candidates]).slice(0,7);
 return {headline:bulletin?.headline||"",hazards,highEnd,bulletin,keyLines,lg,dd,areaPartial,
  polygonCount:w.length,geometryUpdatePending:!!p.geometryUpdatePending,
  issued:bulletin?.issued??(live?date(p.issuedUtc):null),expires:bulletin?.expires??(live?date(p.expiresUtc):null),
  url:sourceUrl(code)};
}
