import {useEffect,useState} from 'react';
type Sdk={init(o:{appId:string;allowLocalhostAsSecureOrigin?:boolean}):Promise<void>;login(id:string):Promise<void>;logout():Promise<void>;Notifications:{permission:boolean;requestPermission():Promise<void>};User:{PushSubscription:{optedIn:boolean;optIn():Promise<void>}}};
declare global{interface Window{OneSignal?:Sdk;OneSignalDeferred?:Array<(sdk:Sdk)=>void|Promise<void>>}}
let loading:Promise<Sdk>|null=null;
let initializedAppId='';
export async function unlinkAdminBrowserPushIdentity(){if(!import.meta.env.VITE_ONESIGNAL_APP_ID)return;const sdk=await getSdk();await sdk.logout();}
function getSdk():Promise<Sdk>{
 const appId=String(import.meta.env.VITE_ONESIGNAL_APP_ID||'').trim();
 if(!appId)return Promise.reject(new Error('Browser notifications are not configured.'));
 if(initializedAppId===appId&&window.OneSignal)return Promise.resolve(window.OneSignal);
 if(loading)return loading;
 loading=new Promise((resolve,reject)=>{
  const timer=window.setTimeout(()=>{loading=null;reject(new Error('Notification service took too long to load.'));},20000);
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  window.OneSignalDeferred.push(async sdk=>{try{await sdk.init({appId,...(['localhost','127.0.0.1'].includes(window.location.hostname)?{allowLocalhostAsSecureOrigin:true}:{})});initializedAppId=appId;window.clearTimeout(timer);resolve(sdk);}catch(e){window.clearTimeout(timer);loading=null;initializedAppId='';reject(e);}});
  let script=document.querySelector<HTMLScriptElement>('script[data-onesignal-sdk]');
  if(!script){script=document.createElement('script');script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';script.async=true;script.defer=true;script.dataset.onesignalSdk='true';script.onerror=()=>{window.clearTimeout(timer);loading=null;initializedAppId='';reject(new Error('Unable to load notification service.'));};document.head.appendChild(script);}
 });
 return loading;
}
export default function AdminPushNotifications({accountId}:{accountId:string}){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{if(!accountId||!import.meta.env.VITE_ONESIGNAL_APP_ID||!('Notification'in window))return;let active=true;
  void getSdk().then(async sdk=>{await sdk.login(accountId);if(!active)return;if(Notification.permission==='granted'){if(!sdk.User.PushSubscription.optedIn)await sdk.User.PushSubscription.optIn();}else{if(Notification.permission==='denied')setMessage('Notifications are blocked. Allow them in this site’s browser settings.');setOpen(sessionStorage.getItem('upec_admin_push_dismissed')!=='1');}}).catch(e=>{if(active){setMessage(e instanceof Error?e.message:'Notification service unavailable.');setOpen(true);}});
  return()=>{active=false;};
 },[accountId]);
 const enable=async()=>{if(busy)return;setBusy(true);setMessage('');try{const sdk=await getSdk();await sdk.login(accountId);if(Notification.permission==='default')await sdk.Notifications.requestPermission();if(Notification.permission!=='granted'||!sdk.Notifications.permission)throw new Error('Please allow notifications in your browser.');await sdk.User.PushSubscription.optIn();if(!sdk.User.PushSubscription.optedIn)throw new Error('Subscription did not complete. Please try again.');setOpen(false);sessionStorage.removeItem('upec_admin_push_dismissed');}catch(e){setMessage(e instanceof Error?e.message:'Could not enable notifications.');}finally{setBusy(false);}};
 if(!open)return null;
 return <div role="dialog" aria-modal="true" aria-labelledby="admin-push-title" className="fixed inset-0 z-[130] flex items-end justify-center bg-[#08132f]/60 p-3 backdrop-blur-sm sm:items-center"><section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl"><p className="text-xs font-bold uppercase tracking-widest text-[#c62839]">Admin Desk alerts</p><h2 id="admin-push-title" className="mt-2 text-2xl font-extrabold text-[#111a43]">Stay on top of important activity</h2><p className="mt-3 text-sm leading-6 text-slate-600">Receive browser alerts for new applications, payment reviews, student enquiries and important administrative updates.</p>{message&&<p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{message}</p>}{Notification.permission==='denied'?<p className="mt-4 text-sm text-slate-600">Change Notifications to Allow in your browser’s site settings, then refresh Admin Desk.</p>:<button type="button" onClick={()=>void enable()} disabled={busy} className="mt-5 w-full rounded-xl bg-[#111a43] px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60">{busy?'Connecting this device…':'Enable admin notifications'}</button>}<button type="button" onClick={()=>{sessionStorage.setItem('upec_admin_push_dismissed','1');setOpen(false);}} className="mt-2 w-full rounded-xl px-4 py-3 text-sm font-semibold text-slate-500 hover:bg-slate-50">Maybe later</button></section></div>;
}