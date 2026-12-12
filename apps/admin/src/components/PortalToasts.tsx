import React,{useEffect,useState} from 'react';
export type ToastKind='success'|'error'|'warning'|'info';
type ToastItem={id:number;type:'success'|'error'|'warning'|'info';message:string;duration:number};
let activeToastHost=false;
export function notifyPortal(type:'success'|'error'|'warning'|'info',message:string,duration=5000){
 window.dispatchEvent(new CustomEvent('pathway:toast',{detail:{type,message,duration}}));
}
export default function PortalToasts(){
 const [item,setItem]=useState<ToastItem|null>(null);
 useEffect(()=>{
  if(activeToastHost)return;
  activeToastHost=true;
  let sequence=0,lastKey='',lastTime=0,timer:ReturnType<typeof setTimeout>|undefined;
  const push=(kind:string,message:string,duration?:number)=>{
   const text=message.trim();if(!text)return;
   const key=kind+'|'+text,now=Date.now();
   if(key===lastKey&&now-lastTime<1400)return;
   lastKey=key;lastTime=now;
   if(timer)clearTimeout(timer);
   const ms=Math.max(1800,Math.min(12000,Number(duration)||5000));
   const next={id:++sequence,type:(['success','error','warning','info'].includes(kind)?kind:'info') as ToastItem['type'],message:text,duration:ms};
   setItem(next);
   timer=setTimeout(()=>{setItem(current=>current?.id===next.id?null:current);timer=undefined;},ms);
  };
  const onCanonical=(event:Event)=>{const d=(event as CustomEvent).detail||{};push(d.type||d.kind||'info',String(d.message||''),d.duration);};
  const onLegacy=(event:Event)=>{const d=(event as CustomEvent).detail||{};push(d.type||d.kind||'info',String(d.message||''),d.duration);};
  const onLegacy=(event:Event)=>{const d=(event as CustomEvent).detail||{};push(d.kind||'info',String(d.message||''),d.duration);};window.addEventListener('upec-admin-toast',onLegacy);
  window.addEventListener('pathway:toast',onCanonical);
  window.addEventListener('upec-admin-toast',onLegacy);
  window.addEventListener('upec-toast',onLegacy);
  window.addEventListener('upec-portal-toast',onLegacy);
  return()=>{window.removeEventListener('pathway:toast',onCanonical);
  window.removeEventListener('upec-admin-toast',onLegacy);
  window.removeEventListener('upec-toast',onLegacy);
  window.removeEventListener('upec-portal-toast',onLegacy);window.removeEventListener('upec-admin-toast',onLegacy);if(timer)clearTimeout(timer);activeToastHost=false;};
 },[]);
 const colors={success:{fg:'#0e9f62',bg:'#ecfff5'},error:{fg:'#d12f45',bg:'#fff0f1'},warning:{fg:'#d49322',bg:'#fff7df'},info:{fg:'#245fca',bg:'#edf4ff'}};
 const c=item?colors[item.type]:colors.info;
 return <div aria-live="polite" className="pointer-events-none fixed right-3 top-3 z-[9999] w-[calc(100vw-1.5rem)] max-w-sm sm:right-6 sm:top-5">
  {item&&<div key={item.id} role={item.type==='error'?'alert':'status'} className="pointer-events-auto relative overflow-hidden rounded-2xl border px-4 py-4 shadow-[0_16px_45px_rgba(6,15,38,.20)]" style={{backgroundColor:c.bg,borderColor:c.fg,animation:'upec-toast-in 260ms cubic-bezier(.2,.8,.2,1) both'}}>
   <div className="flex items-start gap-3"><span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-black" style={{backgroundColor:c.fg+'18',color:c.fg}}>{item.type==='success'?'✓':item.type==='error'?'!':item.type==='warning'?'⚠':'i'}</span><div className="min-w-0 flex-1"><strong className="block text-sm capitalize text-[#111A43]">{item.type}</strong><p className="mt-0.5 break-words text-sm leading-5 text-slate-600">{item.message}</p></div><button type="button" aria-label="Dismiss notification" className="rounded-lg p-1 text-slate-500 transition hover:bg-black/5" onClick={()=>setItem(null)}>×</button></div>
   <div className="absolute bottom-0 left-0 h-[3px] w-full" style={{backgroundColor:c.fg,transformOrigin:'left',animation:'upec-toast-drain '+item.duration+'ms linear forwards'}}/>
  </div>}
  <style>{`@keyframes upec-toast-in{from{opacity:0;transform:translate3d(22px,-8px,0)}to{opacity:1;transform:translate3d(0,0,0)}}@keyframes upec-toast-drain{from{transform:scaleX(1)}to{transform:scaleX(0)}}@media(prefers-reduced-motion:reduce){.pointer-events-auto[role="status"],.pointer-events-auto[role="alert"]{animation:none!important}}`}</style>
 </div>;
}
