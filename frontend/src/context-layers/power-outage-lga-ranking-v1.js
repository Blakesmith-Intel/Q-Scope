// Presentation only: consume existing verified, reconciled publisher snapshots.
import {publishedLgaKey} from "./power-outage-published-lga-v1.js?v=20261205-shared-power-v3";

export function completePowerLgaCoverage(snapshot){
 return !!snapshot && ["Energex","Ergon"].every(name=>{
  const provider=snapshot.verifiedProviders.get(name);
  return provider && !provider.partial;
 });
}
export function officialLgaCustomers(snapshot,name){
 const row=snapshot?.byLga.get(publishedLgaKey(name));
 return row ? row.customers : completePowerLgaCoverage(snapshot) ? 0 : null;
}
export function rankPowerLgaGroups(groups,snapshot){
 return groups.map(group=>({group,count:officialLgaCustomers(snapshot,group.name)}))
  .sort((a,b)=>(b.count??-1)-(a.count??-1)||a.group.name.localeCompare(b.group.name,"en-AU"))
  .map(x=>x.group);
}
export function summariseTopPowerLgas(state){
 const snapshot=state?.snapshot;
 if(!snapshot)return {rows:[],status:"unavailable",at:null};
 const rows=rankPowerLgaGroups([...snapshot.byLga.values()],snapshot)
  .filter(row=>Number.isSafeInteger(row.customers)&&row.customers>0)
  .slice(0,5).map(row=>({name:row.name,count:row.customers}));
 const retained=[...snapshot.verifiedProviders.values()].some(p=>p.retained)||
  /unavailable|checking|expired/i.test(state.message??"");
 return {rows,status:!completePowerLgaCoverage(snapshot)?"partial":retained?"retained":"current",at:snapshot.snapshotUtc};
}
