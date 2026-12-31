import {mappedLdmgNames} from "./context-layers/qscope-ldmg-identity-v1.js?v=20261228-verified-identity-v1";
// Wallboard text is drawn exclusively from current official product wording
// and independently verified source-matched polygons; no inferred warnings.
const clean=v=>String(v??"").replace(/\s+/g," ").trim();
const unique=xs=>[...new Map(xs.map(clean).filter(Boolean).reverse().map(v=>[v.toLowerCase(),v])).values()].reverse();
const date=v=>Number.isFinite(Date.parse(v))?v:null;
const sourceUrl=code=>"https://www.bom.gov.au/warning/"+(/IDQ2103[35]/.test(code)?"severe-thunderstorm-warning":"severe-weather-warning")+"/"+code;
// Dashboard-only approved hazard vocabulary. Match the official title and
// phenomena summary, never the narrative, impacts, polygon phenomena or cells.
const weatherTitleHazards=[
 [/\bheavy(?:\s*,\s*(?:locally\s+)?intense|\s+(?:to|and)\s+(?:locally\s+)?intense)?\s+rainfall\b/i,"Heavy rainfall"],
 [/\bintense rainfall\b/i,"Intense rainfall"],
 [/\bdamaging(?:\s*(?:,|\band\b|\bto\b)\s*(?:locally\s+)?(?:very\s+)?destructive)?\s+winds?\b/i,"Damaging winds"],
 [/\bvery\s+destructive\s+winds?\b/i,"Very destructive winds"],
 [/\bdestructive\s+winds?\b/i,"Destructive winds"],
 [/\blarge(?:\s+(?:and|to)\s+giant)?\s+hail(?:stones?)?\b/i,"Large hailstones"],
 [/\bgiant\s+hail(?:stones?)?\b/i,"Giant hail"],
 [/\bflash flooding\b/i,"Flash flooding"],
 [/\btornado(?:es)?\b/i,"Tornadoes"]
];
export function weatherHazardsFromHeader(header){
 const title=clean(header);
 // "Very destructive" is a distinct explicit level; do not duplicate it
 // with a weaker label unless the heading independently names that level.
 return weatherTitleHazards.filter(([term,label])=>term.test(label==="Destructive winds"?title.replace(/\bvery\s+destructive\b/gi,""):title)).map(([,label])=>label);
}
const liveWeatherProduct=(p,now)=>["active","geometry-unavailable"].includes(p?.status)&&(!p.expiresUtc||Date.parse(p.expiresUtc)>now);
function matchedWeatherHeader(code,p){
 const h=p?.warningHeader;
 const edition=Date.parse(p?.bulletinIssuedUtc??p?.issuedUtc);
 return h&&typeof h.title==="string"&&h.title.trim()&&typeof h.phenomenaSummary==="string"&&
  p.warningHeaderSource==="https://www.bom.gov.au/fwo/"+code+".xml"&&Number.isFinite(edition)&&Date.parse(p.warningHeaderIssuedUtc)===edition?h:null;
}
function headerHazards(code,p,now){
 if(!liveWeatherProduct(p,now))return [];
 const h=matchedWeatherHeader(code,p);
 // The CAP headline normally names geographic areas, not the public
 // phenomena header. Missing same-edition XML means hazards unverified.
 return h?weatherHazardsFromHeader(h.title+" "+h.phenomenaSummary):[];
}
export function verifiedSoftWeatherWarning(code,p,{now=Date.now()}={}){
 if(!["IDQ21033","IDQ21035"].includes(code)||!liveWeatherProduct(p,now)||
    !Number.isFinite(Date.parse(p.bulletinIssuedUtc??p.issuedUtc))||
    !Number.isFinite(Date.parse(p.expiresUtc))||headerHazards(code,p,now).length)return false;
 const h=matchedWeatherHeader(code,p);
 // Any explicit phenomena summary means this is not a soft cancellation,
 // including hazards not approved for the Q-SCOPE display.
 if(h?clean(h.phenomenaSummary):weatherHazardsFromHeader(p.headline).length)return false;
 const first=clean(h?.firstForecast||p.description);
 return /^severe thunderstorms in the warning area have temporarily eased\b/i.test(first);
}
export function wallboardWeatherProduct(code,p,{now=Date.now()}={}){
 if(verifiedFinalWeatherWarning(code,p))return {status:"cancelled"};
 if(["active","geometry-unavailable","listed-active"].includes(p?.status)&&p.expiresUtc&&Date.parse(p.expiresUtc)<=now)return {status:"unavailable"};
 if(verifiedSoftWeatherWarning(code,p,{now}))return {status:"suspended"};
 return p;
}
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
 const hazards=headerHazards(code,p,now);
 const lg=unique(mappedLdmgNames(w.filter(x=>x.ldmgStatus==="verified").flatMap(x=>x.ldmgs??[]))).sort();
 const dd=unique(w.filter(x=>x.ddmgStatus==="verified").flatMap(x=>x.ddmgs??[])).sort();
 const areaPartial=w.some(x=>x.ldmgStatus!=="verified"||x.ddmgStatus!=="verified");
 const sentences=bulletin?.description.split(/(?<=[.!?])\s+/).map(clean).filter(Boolean)??[];
 const hazardSentences=sentences.filter(x=>/\b(?:rainfall|rain|wind|gusts?|hail|flash flooding|thunderstorms?|tornado|eas(?:e|ing)|locations? which may be affected)\b/i.test(x));
 const candidates=hazardSentences.length?hazardSentences:sentences;
 const quantified=candidates.filter(x=>/\d+\s*(?:mm|km\/h|kilometres per hour|centimetres|cm)\b/i.test(x));
 const locations=candidates.filter(x=>/\blocations? (?:which |that )?may be affected\b/i.test(x));
 const keyLines=unique([...quantified,...locations,...candidates]).slice(0,7);
 return {headline:bulletin?.headline||"",hazards,bulletin,keyLines,lg,dd,areaPartial,
  polygonCount:w.length,geometryUpdatePending:!!p.geometryUpdatePending,
  issued:bulletin?.issued??(live?date(p.issuedUtc):null),expires:bulletin?.expires??(live?date(p.expiresUtc):null),
  url:sourceUrl(code)};
}

// Static display summaries retain official wording and provenance. Never use
// a validity/expiry clock as the published next issue.
export function compactNextIssue(text){
 const value=clean(text);
 if(!value)return "Not published / verified";
 return value.replace(/^the next (?:tropical cyclone )?(?:severe (?:weather|thunderstorm) )?(?:warning|advice|advisory) will be issued\s+/i,"").replace(/^[a-z]/,c=>c.toUpperCase());
}
export function compactHazards(values){
 const canonical=raw=>{const x=clean(raw);return x.replace(/^heavy rain$/i,"Heavy rainfall").replace(/^intense rain$/i,"Intense rainfall")
  .replace(/^damaging wind(?: gusts?)?$/i,"Damaging winds").replace(/^destructive wind(?: gusts?)?$/i,"Destructive winds")
  .replace(/^very destructive wind(?: gusts?)?$/i,"Very destructive winds");};
 return unique(values.map(canonical));
}
const hazardPatterns=[[/\bvery destructive\s+(?:wind(?:s| gusts?)?|gusts?)\b/i,"Very destructive winds"],[/\bdestructive\s+(?:wind(?:s| gusts?)?|gusts?)\b/i,"Destructive winds"],[/\bdamaging\s+(?:wind(?:s| gusts?)?|gusts?)\b/i,"Damaging winds"],[/\b(?:locally )?intense rainfall\b/i,"Intense rainfall"],[/\bheavy rainfall\b/i,"Heavy rainfall"],[/\b(?:dangerous and life-threatening |dangerous |life-threatening )?flash flooding\b/i,"Flash flooding"],[/\bstorm tide\b/i,"Storm tide"],[/\bstorm surge\b/i,"Storm surge"],[/\bcoastal inundation\b/i,"Coastal inundation"],[/\babnormally high tides?\b/i,"Abnormally high tides"],[/\b(?:dangerous|damaging|very large|large|hazardous) (?:surf|waves|swells?)\b/i,"Dangerous surf / seas"],[/\bgale(?: force)? winds?\b/i,"Gales"],[/\bgiant hail\b/i,"Giant hail"],[/\blarge hail\b/i,"Large hail"],[/\btornado(?:es)?\b/i,"Tornadoes"]];
function hazardsFromWording(text){
 // Ignore explicitly negative statements and unrelated warning referrals.
 const sentences=clean(text).split(/(?<=[.!?])\s+|\n+/).filter(s=>!/^\s*(?:no |not |there (?:is|are) no )/i.test(s)&&!/\b(?:not expected|no longer expected|not forecast|no threat of)\b/i.test(s));
 const hazards=[];
 for(const sentence of sentences)for(const [pattern,label] of hazardPatterns)if(pattern.test(sentence)&&!(label==="Destructive winds"&&/very destructive\s+wind/i.test(sentence)))hazards.push(label);
 return compactHazards(hazards);
}
const group=(label,names,status)=>({label,names:unique(names??[]),status});
export function verifiedFinalWeatherWarning(code,p){
 return !!p&&p.nextIssueFinal===true&&p.nextIssueSource==="https://www.bom.gov.au/fwo/"+code+".xml"&&Number.isFinite(Date.parse(p.bulletinIssuedUtc))&&Date.parse(p.nextIssueIssuedUtc)===Date.parse(p.bulletinIssuedUtc)&&/^no further (?:severe (?:weather|thunderstorm) )?warnings? will be issued\b/i.test(clean(p.nextIssue));
}
export function staticWeatherWarning(code,name,p,polygons,{now=Date.now()}={}){
 const d=wallboardWarningDetails(code,p,polygons,{now});
 const verifiedField=key=>{const valid=polygons.filter(x=>x[key]==="verified").length;return valid&&valid===polygons.length&&!d.geometryUpdatePending?"verified":valid?"partial":"unavailable";};
 const matchedSchedule=p.nextIssueSource==="https://www.bom.gov.au/fwo/"+code+".xml"&&d.issued&&Date.parse(p.nextIssueIssuedUtc)===Date.parse(d.issued);
 return {id:code,header:d.headline||name+(p.status==="listed-active"?" · bulletin unverified":""),url:d.url,issued:d.issued,next:compactNextIssue(matchedSchedule?p.nextIssue:null),hazards:d.hazards,
  groups:[group("DDMG",d.dd,verifiedField("ddmgStatus")),group("LDMG",d.lg,verifiedField("ldmgStatus"))]};
}
const isNilZone=value=>/^(?:none|nil|no (?:current )?(?:warning|watch)(?: areas?| zones?)?)\.?$/i.test(clean(value));
// Called ONLY on the validated, authenticated original advice feed, never on
// index titles or an arbitrary third-party text. A cancelled sub-area is not
// a cancelled system. Both issued zones must explicitly be nil.
export function isFinalCycloneAdvice(a){
 return !!a&&/^no further (?:tropical cyclone )?(?:advices?|advisories|warnings?)(?: (?:or|and) (?:advices?|warnings?))? will be issued\b/i.test(clean(a.nextAdvice))&&isNilZone(a.watchZone)&&isNilZone(a.warningZone);
}
export function reconcileWallboardCyclones(previous,incoming,{now=Date.now()}={}){
 const before=previous?.advices??[],fresh=incoming?.advices??[],cancelled={...previous?.cancelled};
 // Preserve independently verified final notices for the life of the
 // bulletin/incident. A newer authenticated advice can reopen the same slot.
 for(const [code,item] of Object.entries(cancelled))if(now-Date.parse(item.issueUtc)>48*3600000)delete cancelled[code];
 for(const a of fresh){
  const old=cancelled[a.productId];
  if(isFinalCycloneAdvice(a)&&(!old||Date.parse(a.issueUtc)>=Date.parse(old.issueUtc)))cancelled[a.productId]={systemId:a.systemId,issueUtc:a.issueUtc};
  else if(old&&Date.parse(a.issueUtc)>Date.parse(old.issueUtc))delete cancelled[a.productId];
 }
 const partial=["unavailable","partial"].includes(incoming?.adviceStatus),entries=new Map();
 for(const a of [...(partial?before:[]),...fresh]){
  if(Date.parse(a.expiresUtc)<=now||isFinalCycloneAdvice(a)||cancelled[a.productId]&&Date.parse(a.issueUtc)<=Date.parse(cancelled[a.productId].issueUtc))continue;
  const old=entries.get(a.productId);if(!old||Date.parse(a.issueUtc)>=Date.parse(old.issueUtc))entries.set(a.productId,a);
 }
 const advices=[...entries.values()];
 const confirmedClear=incoming?.adviceStatus==="no-active-products"||incoming?.adviceStatus==="active"&&fresh.length>0&&fresh.every(isFinalCycloneAdvice);
 return {...incoming,advices,cancelled,confirmedClear};
}
export function staticCycloneWarning(row){
 const a=row.advice,groups=[];
 if(!a)return null; // Track maps alone do not constitute warnings/advice.
 for(const [role,zone,label] of [["warning_area",a.warningZone,"Warning"],["watch_area",a.watchZone,"Watch"]]){
  if(isNilZone(zone))continue;
  const area=row.areaGroups?.[role];
  for(const [key,status,name] of [["ddmgs","ddmgStatus","DDMG"],["ldmgs","ldmgStatus","LDMG"]])groups.push(group(label+" "+name,key==="ldmgs"?mappedLdmgNames(area?.[key]):area?.[key],area?.[status]??"unavailable"));
 }
 return {id:a.productId+(a.adviceNumber?.match(/\d+/)?.[0]?" · Advice "+a.adviceNumber.match(/\d+/)[0]:""),
  header:a.headline||a.title||a.name,url:a.adviceUrl,issued:a.issueUtc,next:compactNextIssue(a.nextAdvice),
  hazards:hazardsFromWording((a.impacts??[]).join(" ")),groups};
}

// One presentation phase for the entire dashboard, advanced only by its
// clock tick. Data refreshes and layout changes cannot reset this clock.
export const WALLBOARD_ROTATION_MS=15000;
export function createWallboardRotationClock(now=()=>performance.now()){
 const start=now();let phase=0;
 return {tick(){phase=Math.max(phase,Math.floor((now()-start)/WALLBOARD_ROTATION_MS));return phase;},phase:()=>phase};
}

// Each panel shows all cards that fit. If several products or unusually long
// boundary lists exceed the physical panel, automatically page them rather
// than clip, scroll, shrink to illegible text or silently omit names.
export function createStaticWarningDeck(root,pager,{documentRef=document,now=()=>Date.now(),interval=WALLBOARD_ROTATION_MS,singleProduct=false,onPage=()=>{},rotationPhase=null,onTransition=fn=>fn()}={}){
 let records=[],message="Awaiting official BoM verification",pages=[],page=0,due=0,lastHeight=0,lastWidth=0;
 const el=(tag,value,cls)=>{const n=documentRef.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n;};
 const stamp=ms=>new Date(ms).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
 const groupText=g=>g.names.length?g.names.join(", ")+(g.status==="partial"?" · more unverified":""):g.status==="verified"?"Nil intersecting Qld groups":"Mapping not verified";
 const card=(r,groups,continuation=false)=>{
  const n=el("article",null,"static-warning-card");
  const id=el("a",r.id+(continuation?" · areas cont.":""),"static-warning-id");id.href=r.url;id.target="_blank";id.rel="noopener noreferrer";
  n.append(id,el("strong",r.header,"static-warning-headline"),el("div",r.hazards.length?r.hazards.join(" · "):"Hazards not verified in bulletin","static-warning-hazards"));
  for(const [label,value] of [["Issued",r.issued?stamp(r.issued):"Not verified"],["Next issue",r.next]]){
   const line=el("div",null,"static-warning-meta");line.append(el("b",label+" "),el("span",value));n.append(line);
  }
  for(const g of groups){const line=el("div",null,"static-warning-group");line.append(el("b",g.label+": "),el("span",groupText(g)));n.append(line);}
  return n;
 };
 const sharedPage=()=>rotationPhase()%Math.max(1,pages.length);
 function show(){
  if(rotationPhase)page=sharedPage();
  root.replaceChildren(...(pages[page]??[]));
  if(singleProduct){const current=records[page];pager.textContent=current?(page+1)+" / "+pages.length+" active"+(pages.length>1?" · auto rotates every 15 sec":""):"";pager.dataset.visible=String(!!current);onPage(current?.id??null);}
  else{pager.textContent=pages.length>1?"Page "+(page+1)+" / "+pages.length+" · rotates automatically":"";pager.dataset.visible=String(pages.length>1);}
  if(!rotationPhase)due=now()+interval;
 }
 function layout(){
  lastHeight=root.clientHeight;lastWidth=root.clientWidth;
  if(!records.length){pages=[[el("div",message,"static-warning-empty")]];page=0;show();return;}
  const constrained=typeof window!=="undefined"&&window.matchMedia?.("(min-width:1280px) and (min-height:620px)").matches&&lastHeight>0;
  const capacity=lastHeight-2,gap=5;
  const measured=n=>{root.replaceChildren(n);return n.getBoundingClientRect().height;};
  // A severe weather/thunderstorm warning is exactly one page per product.
  // Its optional group lists are all-or-nothing; no continuation pages,
  // no scrolling, and no splitting warning text to accommodate names.
  if(singleProduct){
   pages=records.map(r=>{
    let n=card(r,r.groups);
    if(constrained&&measured(n)>capacity){
     n=card(r,[]);n.dataset.areasOmitted=String(!!r.groups.length);
     if(measured(n)>capacity){n.className+=" static-warning-tight";measured(n);}
     // The core fields take precedence. Only use a short explanatory marker
     // when there is spare space after keeping them all in view.
     if(r.groups.length){const note=el("small","Areas omitted to fit","static-warning-area-omitted");n.append(note);if(measured(n)>capacity)note.remove();}
    }
    return [n];
   });
   page=Math.min(page,pages.length-1);show();return;
  }
  // The cyclone deck retains its accepted independent page layout.
  if(!constrained){pages=[records.map(r=>card(r,r.groups))];page=0;show();return;}
  root.replaceChildren();
  const pieces=[];
  // On especially short displays even the core fields may not fit. Preserve
  // every field by splitting the card itself, repeating its warning ID.
  // This is an overflow-only fallback, never a fixed-time slide show for
  // normal one-card summaries.
  const addPiece=n=>{
   let h=measured(n);if(h<=capacity){pieces.push({n,h});return;}
   const original=[...n.children],id=original.shift();
   const make=(cont)=>{const x=el("article",null,"static-warning-card");const link=id.cloneNode(true);if(cont&&!link.textContent.includes("cont."))link.textContent+=" · cont.";x.append(link);return x;};
   let part=make(false),count=0,cont=false;
   const flush=()=>{if(count){pieces.push({n:part,h:measured(part)});part=make(true);count=0;cont=true;}};
   for(const line of original){
    part.append(line);h=measured(part);
    if(h<=capacity){count++;continue;}
    line.remove();if(count)flush();
    part.append(line);
    if(measured(part)<=capacity){count++;continue;}
    // Exceptionally long single headlines or names may themselves wrap
    // beyond one page. Split at the original word boundaries, not a clamp.
    line.remove();const words=line.textContent.split(/\s+/).filter(Boolean);let fragment="";
    for(const word of words){
     const candidate=fragment?fragment+" "+word:word;const block=el(line.tagName.toLowerCase(),candidate,line.className);part.append(block);
     if(fragment&&measured(part)>capacity){block.remove();part.append(el(line.tagName.toLowerCase(),fragment,line.className));count++;flush();fragment=word;}
     else{block.remove();fragment=candidate;}
    }
    if(fragment){part.append(el(line.tagName.toLowerCase(),fragment,line.className));count++;}
   }
   flush();
  };
  for(const r of records){
   let n=card(r,r.groups);let h=measured(n);
   if(h<=capacity){pieces.push({n,h});continue;}
   // Greedily fit individually named groups; repeated core fields identify
   // every continuation page unambiguously, even with multiple warnings.
   let groups=[],continuation=false;
   const push=()=>{const item=card(r,groups,continuation);addPiece(item);groups=[];continuation=true;};
   for(const g of r.groups){
    const atoms=g.names.length?g.names:[null];
    for(const name of atoms){
     const prev=groups.at(-1),same=prev?.label===g.label;
     const candidate=same?[...groups.slice(0,-1),{...prev,names:[...prev.names,...(name?[name]:[])]}]:[...groups,{...g,names:name?[name]:[]}];
     if(groups.length&&measured(card(r,candidate,continuation))>capacity){push();groups=[{...g,names:name?[name]:[]}];}
     else groups=candidate;
    }
   }
   if(groups.length||!r.groups.length)push();
  }
  pages=[];let current=[],height=0;
  for(const piece of pieces){if(current.length&&height+gap+piece.h>capacity){pages.push(current);current=[];height=0;}height+=(current.length?gap:0)+piece.h;current.push(piece.n);}
  if(current.length)pages.push(current);page=Math.min(page,Math.max(0,pages.length-1));show();
 }
 // The viewport, not the amount of data, determines the display capacity.
 if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>{if(root.clientWidth!==lastWidth||root.clientHeight!==lastHeight||!pages.length)layout();}).observe(root);
 return {set(next,empty){const current=singleProduct?records[page]?.id:null;records=singleProduct?[...new Map(next.map(r=>[r.id,r])).values()]:next;message=empty;page=singleProduct?Math.max(0,records.findIndex(r=>r.id===current)):0;layout();},reflow:layout,tick({animate=true}={}){if(pages.length<=1)return;const rotate=()=>animate?onTransition(show):show();if(rotationPhase){if(page!==sharedPage())rotate();}else if(now()>=due){page=(page+1)%pages.length;rotate();}}};
}
