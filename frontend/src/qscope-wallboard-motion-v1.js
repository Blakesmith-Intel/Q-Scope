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
 if(!canAnimate(panel)){swap();return;}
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

// Real value changes only, no simulated intermediate numbers. Old digit
// exists only in a CSS pseudo-element, so textContent and accessible labels
// immediately report the actual new total. Commas never animate.
export function updatePowerCounter(node,value,{animate=true,documentRef=document}={}){
 const previous=node.dataset.value??node.textContent;
 value=String(value);
 if(previous===value){node.dataset.value=value;return false;}
 node.dataset.value=value;
 node.setAttribute("aria-label",value);
 const numeric=/^\d{1,3}(?:,\d{3})*$|^\d+$/.test(value);
 const wasNumeric=/^\d{1,3}(?:,\d{3})*$|^\d+$/.test(previous);
 if(!numeric||!wasNumeric||!animate||!canAnimate(node)||node.closest("[hidden]")){node.textContent=value;return false;}
 const oldDigits=previous.replace(/,/g,""),nextDigits=value.replace(/,/g,"");let index=0,changed=false;
 const nodes=[...value].map(char=>{
  if(char===",")return documentRef.createTextNode(char);
  const old=oldDigits[oldDigits.length-nextDigits.length+index++];
  const digit=documentRef.createElement("span");digit.className="power-digit";const valueNode=documentRef.createElement("span");valueNode.className="power-digit-value";valueNode.textContent=char;digit.append(valueNode);
  if(old!==undefined&&old!==char){digit.dataset.previous=old;digit.classList.add("power-digit-changed");changed=true;
   const finish=()=>{digit.classList.remove("power-digit-changed");delete digit.dataset.previous;};
   valueNode.addEventListener("animationend",finish,{once:true});valueNode.addEventListener("animationcancel",finish,{once:true});}
  return digit;
 });
 node.replaceChildren(...nodes);
 return changed;
}
