// Presentation only. No fetches, timers or changes to the shared rotation clock.
export const WALLBOARD_CROSSFADE_MS=300;
const active=new WeakMap();
const canAnimate=node=>typeof node?.animate==="function"&&typeof document!=="undefined"&&!document.hidden&&
 !globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
function copyStyles(source,target){
 const style=getComputedStyle(source);
 // Preserve root sizing and rules originally selected by IDs on the snapshot.
 let css="";for(let i=0;i<style.length;i++){const key=style.item(i);css+=key+":"+style.getPropertyValue(key)+";";}target.style.cssText=css;
}
function snapshot(node,panel){
 const r=node.getBoundingClientRect(),p=panel.getBoundingClientRect();
 if(!r.width||!r.height)return null;
 const clone=node.cloneNode(true);
 copyStyles(node,clone);
 const originals=node.querySelectorAll("[id]"),copies=clone.querySelectorAll("[id]");
 originals.forEach((n,i)=>{copyStyles(n,copies[i]);copies[i].removeAttribute("id");});
 clone.removeAttribute("id");clone.removeAttribute("hidden");clone.setAttribute("aria-hidden","true");clone.inert=true;
 clone.classList.add("wallboard-fade-snapshot");
 Object.assign(clone.style,{position:"absolute",left:r.left-p.left-panel.clientLeft+"px",top:r.top-p.top-panel.clientTop+"px",
  width:r.width+"px",height:r.height+"px",margin:"0",boxSizing:"border-box",pointerEvents:"none",zIndex:"2",
  overflow:"hidden",animation:"none",transition:"none"});
 return {clone,opacity:Number(getComputedStyle(node).opacity)||1};
}
// Capture only the outgoing content, not the panel, heading background, or
// countdown. Remove clone IDs and accessibility exposure; swap real DOM
// synchronously, then fade the two layers concurrently. No layout delay.
export function crossfadeWallboard(panel,targets,swap){
 active.get(panel)?.();
 // Refuse an unanchored absolute snapshot: it could paint over another tile.
 if(!canAnimate(panel)||getComputedStyle(panel).position==="static"){swap();return;}
 let before;try{before=targets().filter(Boolean).map(n=>snapshot(n,panel)).filter(Boolean);}catch{swap();return;}
 swap();
 if(!before.length)return;
 const live=targets().filter(n=>n&&n.getBoundingClientRect().height>0);
 const animations=[],clones=[];let cleaned=false;
 const finish=()=>{if(cleaned)return;cleaned=true;for(const a of animations)a.cancel();for(const c of clones)c.remove();if(active.get(panel)===finish)active.delete(panel);};
 active.set(panel,finish);
 try{
  for(const {clone,opacity} of before){panel.append(clone);clones.push(clone);animations.push(clone.animate([{opacity},{opacity:0}],{duration:WALLBOARD_CROSSFADE_MS,easing:"ease-in-out",fill:"forwards"}));}
  for(const node of live){const opacity=Number(getComputedStyle(node).opacity)||1;animations.push(node.animate([{opacity:0},{opacity}],{duration:WALLBOARD_CROSSFADE_MS,easing:"ease-in-out"}));}
  Promise.allSettled(animations.map(a=>a.finished)).then(finish);
 }catch{finish();} // unsupported motion must never interrupt presentation
}
export function cancelWallboardFade(panel){active.get(panel)?.();}
