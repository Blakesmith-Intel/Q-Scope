// Presentation-only water pilot. No fetch, DOM, timers or publication.
// Accept only already validated evidence, and keep quality/supply independent.
const categories={supply:"unplanned supply disruption",quality:"drinking-water advisory"};
const sources={redland:{lga:"Redland",scope:"supply",host:"www.redland.qld.gov.au"},tablelands:{lga:"Tablelands",scope:"quality",host:"www.trc.qld.gov.au"}};
const labels={unplanned_supply:"Water supply disruption",boil_water:"Boil water notice",do_not_consume:"Do not consume",do_not_use:"Do not use water"};
const sameLga=(a,b)=>String(a??"").trim().toLowerCase()===String(b??"").trim().toLowerCase();
const safeUrl=(s,host)=>{try{const u=new URL(s);return u.protocol==="https:"&&u.hostname===host?u.href:null;}catch{return null;}};
const maxAge=30*60000; // pilot display threshold; not a notice expiry or all-clear
export function waterImpactPresentation(evidence,lga,now=Date.now()){
 const scopes={};
 for(const scope of ["supply","quality"]){
   const expected=Object.entries(sources).filter(([,m])=>sameLga(m.lga,lga)&&m.scope===scope);
   if(!expected.length){scopes[scope]={label:"Not monitored",events:[],checkedAt:null};continue;}
   const [key,meta]=expected[0],s=evidence?.sources?.[key];
   const checked=Date.parse(s?.checkedUtc);
   const fresh=Number.isFinite(checked)&&checked<=now+120000&&now-checked<=maxAge;
   if(s?.status!=="ok"||!sameLga(s.lga,lga)||s.scope!==scope||!fresh||!Array.isArray(s.events)){
     scopes[scope]={label:"Unavailable",events:[],checkedAt:null};continue;
   }
   const allowed=scope==="supply"?["unplanned_supply"]:["boil_water","do_not_consume","do_not_use"];
   const events=new Map();let invalid=false;
   for(const event of s.events){
     const link=safeUrl(event?.url,meta.host);
     if(!event?.id||!allowed.includes(event.kind)||!link||!String(event.location??"").trim()||events.has(event.id)){invalid=true;break;}
     events.set(event.id,{title:labels[event.kind],location:String(event.location),url:link});
   }
   if(invalid){scopes[scope]={label:"Unavailable",events:[],checkedAt:null};continue;}
   const n=events.size;
   scopes[scope]={label:n?String(n)+" "+categories[scope]+(n===1?"":scope==="quality"?"ies":"s").replace("advisoryies","advisories"):"None reported",events:[...events.values()],checkedAt:checked};
   if(n>1&&scope==="quality")scopes[scope].label=n+" drinking-water advisories";
 }
 const messages=Object.values(scopes).filter(s=>s.events.length).map(s=>s.label);
 return {summary:messages.length?messages.join(" · "):Object.values(scopes).every(s=>s.label==="Not monitored")?"Not monitored":Object.values(scopes).some(s=>s.label==="Unavailable")?"Unavailable":"None reported in monitored sources",...scopes};
}
