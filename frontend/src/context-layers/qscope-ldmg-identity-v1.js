// Identity register ONLY: exact code join of the two official public datasets,
// independently checked 2026-12-28. No coordinates, geometry or status inference.
export const LDMG_REGISTER_SOURCES=Object.freeze({
 checkedDate:"2026-12-28",
 activation:"https://services-ap1.arcgis.com/4z1c8UDtmlbV0cw9/arcgis/rest/services/Local_Disaster_Management_Groups_LDMG_Boundary_Status_Url/FeatureServer/0",
 boundary:"https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Boundaries/AdministrativeBoundaries/MapServer/1",
 jointPlan:"https://tsirc.qld.gov.au/documents/torres-strait-local-disaster-management-plan/",
 jointConfirmation:"https://tsirc.qld.gov.au/news-events/news/torres-strait-local-disaster-management-group-ts-ldmg-escalates-response-to-regional-water-security-concerns/",
 weipa:"https://www.qld.gov.au/__data/assets/pdf_file/0028/505369/addendum-to-the-queensland-state-disaster-management-plan-may-2024.pdf"
});
// Code | SDCC published name | official administrative boundary name.
const sourceRows=[
 ["250","AURUKUN","Aurukun Shire"],
 ["300","BALONNE","Balonne Shire"],
 ["370","BANANA","Banana Shire"],
 ["410","BARCALDINE","Barcaldine Regional"],
 ["450","BARCOO","Barcoo Shire"],
 ["760","BLACKALL TAMBO","Blackall Tambo Regional"],
 ["900","BOULIA","Boulia Shire"],
 ["1000","BRISBANE","Brisbane City"],
 ["1750","BULLOO","Bulloo Shire"],
 ["1820","BUNDABERG","Bundaberg Regional"],
 ["1900","BURDEKIN","Burdekin Shire"],
 ["1950","BURKE","Burke Shire"],
 ["2080","CAIRNS","Cairns Regional"],
 ["2250","CARPENTARIA","Carpentaria Shire"],
 ["2260","CASSOWARY COAST","Cassowary Coast Regional"],
 ["2270","CENTRAL HIGHLANDS","Central Highlands Regional"],
 ["2310","CHARTERS TOWERS","Charters Towers Regional"],
 ["2330","CHERBOURG","Cherbourg Aboriginal Shire"],
 ["2450","CLONCURRY","Cloncurry Shire"],
 ["2500","COOK","Cook Shire"],
 ["2600","CROYDON","Croydon Shire"],
 ["2750","DIAMANTINA","Diamantina Shire"],
 ["2770","DOOMADGEE","Doomadgee Aboriginal Shire"],
 ["2810","DOUGLAS","Douglas Shire"],
 ["3100","ETHERIDGE","Etheridge Shire"],
 ["3200","FLINDERS","Flinders Shire"],
 ["3220","FRASER COAST","Fraser Coast Regional"],
 ["3360","GLADSTONE","Gladstone Regional"],
 ["3430","CITY OF GOLD COAST","Gold Coast City"],
 ["3610","GOONDIWINDI","Goondiwindi Regional"],
 ["3620","GYMPIE","Gympie Regional"],
 ["3800","HINCHINBROOK","Hinchinbrook Shire"],
 ["3830","HOPE VALE","Hope Vale Aboriginal Shire"],
 ["3960","IPSWICH","Ipswich City"],
 ["3980","ISAAC","Isaac Regional"],
 ["4420","KOWANYAMA","Kowanyama Aboriginal Shire"],
 ["4530","LIVINGSTONE","Livingstone Shire"],
 ["4570","LOCKHART RIVER","Lockhart River Aboriginal Shire"],
 ["4580","LOCKYER VALLEY","Lockyer Valley Regional"],
 ["4590","LOGAN","Logan City"],
 ["4710","LONGREACH","Longreach Regional"],
 ["4770","MACKAY","Mackay Regional"],
 ["4800","MCKINLAY","McKinlay Shire"],
 ["4830","MAPOON","Mapoon Aboriginal Shire"],
 ["4860","MARANOA","Maranoa Regional"],
 ["4880","MAREEBA","Mareeba Shire"],
 ["5010","MORETON BAY","Moreton Bay City"],
 ["5250","MORNINGTON","Mornington Shire"],
 ["5300","MOUNT ISA","Mount Isa City"],
 ["5600","MURWEH","Murweh Shire"],
 ["5670","NAPRANUM","Napranum Aboriginal Shire"],
 ["5740","NOOSA","Noosa Shire"],
 ["5760","NORTH BURNETT","North Burnett Regional"],
 ["5780","NORTHERN PENINSULA","Northern Peninsula Area Regional"],
 ["5790","PALM ISLAND","Palm Island Aboriginal Shire"],
 ["5800","PAROO","Paroo Shire"],
 ["6070","PORMPURAAW","Pormpuraaw Aboriginal Shire"],
 ["6150","QUILPIE","Quilpie Shire"],
 ["6250","REDLAND","Redland City"],
 ["6300","RICHMOND","Richmond Shire"],
 ["6370","ROCKHAMPTON","Rockhampton Regional"],
 ["6510","SCENIC RIM","Scenic Rim Regional"],
 ["6580","SOMERSET","Somerset Regional"],
 ["6630","SOUTH BURNETT","South Burnett Regional"],
 ["6660","SOUTHERN DOWNS","Southern Downs Regional"],
 ["6720","SUNSHINE COAST","Sunshine Coast Regional"],
 ["6820","TABLELANDS","Tablelands Regional"],
 ["6910","TOOWOOMBA","Toowoomba Regional"],
 ["6950","TORRES","Torres Shire"],
 ["6960","TORRES STRAIT ISLAND","Torres Strait Island Regional"],
 ["7010","TOWNSVILLE","Townsville City"],
 ["7300","WEIPA TOWN","Weipa Town"],
 ["7310","WESTERN DOWNS","Western Downs Regional"],
 ["7340","WHITSUNDAY","Whitsunday Regional"],
 ["7400","WINTON","Winton Shire"],
 ["7550","WOORABINDA","Woorabinda Aboriginal Shire"],
 ["7570","WUJAL WUJAL","Wujal Wujal Aboriginal Shire"],
 ["7600","YARRABAH","Yarrabah Aboriginal Shire"],
];
const jointCodes=Object.freeze(["6950","6960"]);
export const LDMG_IDENTITY_REGISTER=Object.freeze(sourceRows.map(([code,activationName,boundaryName])=>Object.freeze({
 code,activationName,boundaryName,identity:jointCodes.includes(code)?"joint:torres-strait":"lga:"+code,
 jointName:jointCodes.includes(code)?"Torres Strait":null
})));
const norm=name=>String(name??"").trim().replace(/\s+/g," ").toUpperCase();
const byCode=new Map(LDMG_IDENTITY_REGISTER.map(r=>[r.code,r]));
const byName=new Map(LDMG_IDENTITY_REGISTER.flatMap(r=>[[norm(r.activationName),r],[norm(r.boundaryName),r]]));
// Explicit official council aliases, not substring or proximity matches.
byName.set("TORRES SHIRE COUNCIL",byCode.get("6950"));
byName.set("TORRES STRAIT ISLAND REGIONAL COUNCIL",byCode.get("6960"));

// Presentation projection only. An intersection with either constituent
// names the existing joint LDMG, not an intersection with the other LGA.
export function mappedLdmgNames(names){
 return [...new Set((Array.isArray(names)?names:[]).filter(n=>typeof n==="string"&&n.trim()).map(n=>{
  const clean=n.trim();return byName.get(norm(clean))?.jointName??clean;
 }))];
}
function memberFor(record){
 const byLabel=byName.get(norm(record?.name));
 if(record?.key!=null&&String(record.key).trim()!==""){
  const coded=byCode.get(String(record.key));
  return coded&&byLabel===coded?coded:null;
 }
 // Existing dated official fallback notices contain names but no LGA code.
 return byLabel??null;
}
const comparable=r=>JSON.stringify([r.source,r.sourceUrl,r.sourceType??null,r.transport??null,r.verifiedAt]);
const known=new Set(["Stand Up","Lean Forward","Alert","Stand Down","Not Activated"]);
// Never modify raw snapshots, retained caches, statuses or source records.
// Collapse only complete, mutually agreeing members with the same provenance.
// Conflicting, missing or independently timestamped members are visible as
// unresolved rather than incorrectly assigned to any posture.
export function projectLdmgActivation(snapshot){
 if(!snapshot)return {snapshot:null,issues:[]};
 const original=Array.isArray(snapshot.records)?snapshot.records:snapshot.rows??[];
 const joint=new Map(),other=[],issues=[],mismatches=[];
 for(const r of original){
  const member=memberFor(r);
  if(member?.jointName){
   if(!joint.has(member.code))joint.set(member.code,[]);
   joint.get(member.code).push(r);
  }else if(byName.get(norm(r?.name))?.jointName||byCode.get(String(r?.key))?.jointName)mismatches.push(r);
  else other.push(r);
 }
 const observed=jointCodes.flatMap(code=>joint.get(code)??[]);
 if(observed.length||mismatches.length){
  const complete=!mismatches.length&&jointCodes.every(code=>joint.get(code)?.length===1);
  const sameStatus=complete&&known.has(observed[0].status)&&observed.every(r=>r.status===observed[0].status);
  const sameSource=complete&&observed.every(r=>comparable(r)===comparable(observed[0]));
  if(sameStatus&&sameSource){
   other.push({...observed[0],key:"joint:torres-strait",name:"Torres Strait",members:[...observed]});
  }else{
   const reason=mismatches.length?"Constituent identity mismatch":!complete?"Constituent status missing or duplicated":!sameStatus?"Conflicting or unverified constituent postures":"Separate source checks; joint posture unverified";
   issues.push({name:"Torres Strait",reason,members:[...observed,...mismatches]});
  }
 }
 const rows=other.filter(r=>known.has(r.status)&&r.status!=="Not Activated").sort((a,b)=>a.name.localeCompare(b.name,"en-AU"));
 return {snapshot:{...snapshot,rows,total:other.length+issues.length},issues};
}
