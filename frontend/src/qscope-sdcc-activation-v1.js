// SDCC SAP read-only operational activation layers, maintained by SDCC Watch Desk.
const ROOT="https://services-ap1.arcgis.com/4z1c8UDtmlbV0cw9/arcgis/rest/services/";
export const ACTIVATION_REFRESH_MS=5*60000;
export const ACTIVATION_SOURCES=Object.freeze({
 ddmg:{service:"District_Disaster_Management_Groups_DDMG_Boundary_Status_Url",name:"PROP_DD",key:"PROP_DD",minimum:23},
 ldmg:{service:"Local_Disaster_Management_Groups_LDMG_Boundary_Status_Url",name:"LGA_NAME",key:"LGA_CODE",minimum:78}
});
export const ACTIVATION_ORDER=Object.freeze(["Stand Up","Lean Forward","Alert","Stand Down"]);
const rank=new Map(ACTIVATION_ORDER.map((status,i)=>[status,i]));
export function activationRequest(kind){
 const source=ACTIVATION_SOURCES[kind];
 if(!source)throw Error("Unknown activation group");
 return ROOT+source.service+"/FeatureServer/0/query?"+new URLSearchParams({
  where:"1=1",outFields:[...new Set([source.key,source.name,"Status"])].join(","),
  returnGeometry:"false",f:"json"
 });
}
export function parseActivationResponse(kind,payload){
 const source=ACTIVATION_SOURCES[kind];
 if(!source||payload?.error||payload?.exceededTransferLimit||!Array.isArray(payload?.features)||!payload.features.length)
  throw Error("SDCC SAP unavailable or incomplete response");
 const groups=new Map();
 for(const feature of payload.features){
  const a=feature?.attributes??{},name=String(a[source.name]??"").trim(),key=String(a[source.key]??"").trim();
  if(!key||!name)throw Error("Unidentified activation group");
  const status=String(a.Status??"").trim();
  if(groups.has(key)&&groups.get(key).status!==status)throw Error("Conflicting activation records");
  groups.set(key,{name,status});
 }
 const all=[...groups.values()];
 const unknown=all.filter(g=>!rank.has(g.status)&&g.status!=="Not Activated").length;
 const rows=all.filter(g=>rank.has(g.status)).sort((a,b)=>rank.get(a.status)-rank.get(b.status)||a.name.localeCompare(b.name,"en-AU"));
 return {rows,total:all.length,unknown,partial:unknown>0||all.length<source.minimum};
}
export async function fetchActivations(kind,fetcher=fetch){
 const res=await fetcher(activationRequest(kind),{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error("SDCC SAP HTTP "+res.status);
 return parseActivationResponse(kind,await res.json());
}
export function activationPanelMessage(snapshot,failed=false){
 if(failed)return snapshot?"Latest check failed · retained statuses":"Activation status unavailable";
 if(!snapshot)return "Awaiting SDCC SAP";
 if(snapshot.partial)return "Partial SDCC SAP coverage"+(snapshot.unknown?" · "+snapshot.unknown+" unverified":"");
 return snapshot.rows.length?"SDCC Watch Desk · "+snapshot.total+" groups checked":"SDCC SAP confirmed no current activations";
}
