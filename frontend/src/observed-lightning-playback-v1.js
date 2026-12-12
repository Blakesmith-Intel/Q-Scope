// Q-Scope lightning source/time adapter. The layer is off by default.
// The source publishes named snapshots, not individual event timestamps.
export const LIGHTNING_MAX_LAG_MS=10*60*1000;
export const LIGHTNING_STYLE=Object.freeze({fill:"#ff42ed",outline:"#ffffff",shadow:"#21152b"});
const pattern=/^wztsli:lightning_en_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/;
export function parseLightningEdition(name) {
  const m=pattern.exec(String(name));
  if(!m)return null;
  const [y,mo,d,h,min]=m.slice(1).map(Number);
  const ms=Date.UTC(y,mo-1,d,h,min);
  const stamp=new Date(ms);
  if(stamp.getUTCFullYear()!==y||stamp.getUTCMonth()+1!==mo||
     stamp.getUTCDate()!==d||stamp.getUTCHours()!==h||
     stamp.getUTCMinutes()!==min||min%10!==0)return null;
  return {name,editionMs:ms,editionUtc:stamp.toISOString()};
}
export function lightningEditions(names) {
  const map=new Map();
  for(const name of names||[]){
    const edition=parseLightningEdition(name);
    if(edition)map.set(edition.editionMs,edition);
  }
  return [...map.values()].sort((a,b)=>a.editionMs-b.editionMs);
}
export function matchLightningEdition(editions,radarUtc,{maxLagMs=LIGHTNING_MAX_LAG_MS}={}) {
  const radarMs=typeof radarUtc==="number"?radarUtc:Date.parse(radarUtc);
  if(!Number.isFinite(radarMs))return null;
  let best=null;
  for(const e of editions||[]){
    if(!Number.isFinite(e.editionMs)||e.editionMs>radarMs)continue;
    if(!best||e.editionMs>best.editionMs)best=e;
  }
  if(!best||radarMs-best.editionMs>maxLagMs)return null;
  return {...best,lagMinutes:(radarMs-best.editionMs)/60000};
}
// Independent overlay controller. Presentation never blocks the radar clock.
// A late response may be cached, but must never reveal on another radar frame.
// Blank successful imagery is not a claim that no lightning has occurred.
export function createLightningPlayback({load,show,hide,onStatus=()=>{},maxCached=8}={}) {
  if(typeof load!=="function"||typeof show!=="function"||typeof hide!=="function")
    throw new TypeError("Lightning requires a loader and independent presenter");
  let enabled=false, generation=0, catalogue=[], current=null, radarUtc=null;
  const cache=new Map(), pending=new Map(), failed=new Map();
  const limit=Math.max(1,Math.min(12,Math.trunc(maxCached)||8));
  function status(state,match=null){
    onStatus({state,radarUtc,editionUtc:match?.editionUtc??null,
      lagMinutes:match?.lagMinutes??null});
  }
  function conceal(){
    current=null;hide();
  }
  function request(edition){
    if(cache.has(edition.name))return Promise.resolve(cache.get(edition.name));
    if(pending.has(edition.name))return pending.get(edition.name);
    if((failed.get(edition.name)||0)>Date.now())return Promise.reject(Error('Lightning retry cooldown'));
    const job=Promise.resolve().then(()=>load(edition)).then(image=>{
      if(!image)throw Error("Lightning image unavailable");
      failed.delete(edition.name);
      cache.set(edition.name,image);
      while(cache.size>limit)cache.delete(cache.keys().next().value);
      return image;
    }).catch(error=>{failed.set(edition.name,Date.now()+60000);while(failed.size>24)failed.delete(failed.keys().next().value);throw error;}).finally(()=>pending.delete(edition.name));
    pending.set(edition.name,job);
    return job;
  }
  async function select(utc,{genuine=true}={}){
    const token=++generation;radarUtc=utc;
    if(!enabled){conceal();status("off");return false;}
    const match=genuine?matchLightningEdition(catalogue,utc):null;
    if(!match){conceal();status("unavailable");return false;}
    if(current?.name===match.name){status("shown",match);return true;}
    conceal();
    status("loading",match);
    try{
      const image=await request(match);
      if(token!==generation||!enabled)return false;
      // show() is deliberately synchronous: adapters prepare imagery before
      // returning from load(). No stale asynchronous commit is permitted.
      show(image,match);current=match;status("shown",match);return true;
    }catch{
      if(token===generation&&enabled){conceal();status("unavailable",match);}
      return false;
    }
  }
  return {
    setCatalogue(names){catalogue=lightningEditions(names);++generation;conceal();},
    match(utc,{genuine=true}={}){return enabled&&genuine?matchLightningEdition(catalogue,utc):null;},
    // Preload a bounded set of source editions without altering presentation.
    async preload(utcValues){
      if(!enabled)return;
      const unique=new Map();
      for(const utc of utcValues||[]){const e=matchLightningEdition(catalogue,utc);if(e)unique.set(e.name,e);}
      for(const e of [...unique.values()].slice(0,4)){if(!enabled)break;try{await request(e);}catch{/* no false observation */}}
    },
    setEnabled(value){enabled=Boolean(value);++generation;conceal();status(enabled?"waiting":"off");},
    select,
    clear(){++generation;conceal();status(enabled?"waiting":"off");},
    get current(){return current;},
    get cacheSize(){return cache.size;}
  };
}
