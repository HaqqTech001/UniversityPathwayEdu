import {useEffect,useState} from 'react';
import {notifyPortal} from './PortalToasts';

type Sdk={
 init(o:{appId:string;allowLocalhostAsSecureOrigin?:boolean}):Promise<void>;
 login(id:string):Promise<void>;
 logout():Promise<void>;
 Notifications:{permission:boolean;requestPermission():Promise<void>};
 User:{PushSubscription:{optedIn:boolean;optIn():Promise<void>}};
};
declare global{interface Window{OneSignal?:Sdk;OneSignalDeferred?:Array<(sdk:Sdk)=>void|Promise<void>>}}
let loading:Promise<Sdk>|null=null;
let initializedAppId='';
const enabledKey=(accountId:string)=>'upec_admin_push_enabled:'+accountId;

export async function unlinkAdminBrowserPushIdentity(){
 if(!import.meta.env.VITE_ONESIGNAL_APP_ID)return;
 const sdk=await getSdk();
 await sdk.logout();
}
function getSdk():Promise<Sdk>{
 const appId=String(import.meta.env.VITE_ONESIGNAL_APP_ID||'').trim();
 if(!appId)return Promise.reject(new Error('Browser notifications are not configured.'));
 if(initializedAppId===appId&&window.OneSignal)return Promise.resolve(window.OneSignal);
 if(loading)return loading;
 loading=new Promise((resolve,reject)=>{
  const timer=window.setTimeout(()=>{loading=null;reject(new Error('Notification service took too long to load.'));},20000);
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  window.OneSignalDeferred.push(async sdk=>{
   try{await sdk.init({appId,...(['localhost','127.0.0.1'].includes(window.location.hostname)?{allowLocalhostAsSecureOrigin:true}:{})});initializedAppId=appId;window.clearTimeout(timer);resolve(sdk);}
   catch(error){window.clearTimeout(timer);loading=null;initializedAppId='';reject(error);}
  });
  let script=document.querySelector<HTMLScriptElement>('script[data-onesignal-sdk]');
  if(!script){
   script=document.createElement('script');script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';script.async=true;script.defer=true;script.dataset.onesignalSdk='true';
   script.onerror=()=>{window.clearTimeout(timer);loading=null;initializedAppId='';reject(new Error('Unable to load notification service.'));};
   document.head.appendChild(script);
  }
 });
 return loading;
}

export default function AdminPushNotifications({accountId}:{accountId:string}){
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);

 useEffect(()=>{
  if(!accountId||!import.meta.env.VITE_ONESIGNAL_APP_ID||!('Notification'in window))return;
  let active=true;
  void getSdk().then(async sdk=>{
   await sdk.login(accountId);
   if(!active)return;
   if(Notification.permission==='denied'){
    setOpen(false);
    notifyPortal('warning','Browser notifications are blocked for this site. Allow them in your browser settings.',7000);
    return;
   }
   if(Notification.permission==='granted'){
    if(!sdk.User.PushSubscription.optedIn)await sdk.User.PushSubscription.optIn();
    if(!active)return;
    if(sdk.User.PushSubscription.optedIn)localStorage.setItem(enabledKey(accountId),'1');
    setOpen(false);
    return;
   }
   const alreadyEnabled=localStorage.getItem(enabledKey(accountId))==='1';
   if(!alreadyEnabled)setOpen(true);
  }).catch(error=>{
   if(active){
    setOpen(false);
    notifyPortal('error',error instanceof Error?error.message:'Notification service unavailable.',7000);
   }
  });
  return()=>{active=false;};
 },[accountId]);

 const enable=async()=>{
  if(busy)return;
  setBusy(true);
  try{
   const sdk=await getSdk();
   await sdk.login(accountId);
   if(Notification.permission==='default')await sdk.Notifications.requestPermission();
   if(Notification.permission!=='granted'||!sdk.Notifications.permission)throw new Error('Please allow notifications in your browser permission prompt.');
   await sdk.User.PushSubscription.optIn();
   if(!sdk.User.PushSubscription.optedIn)throw new Error('Your browser subscription could not be completed. Please try again.');
   localStorage.setItem(enabledKey(accountId),'1');
   setOpen(false);
   notifyPortal('success','Admin browser notifications are enabled on this device.');
  }catch(error){
   notifyPortal('error',error instanceof Error?error.message:'Could not enable admin notifications.',7000);
  }finally{setBusy(false);}
 };

 if(!open)return null;
 return <div role="dialog" aria-modal="true" aria-labelledby="admin-push-title" className="fixed inset-0 z-[130] flex items-end justify-center bg-[#08132f]/60 p-3 backdrop-blur-sm sm:items-center">
  <section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
   <p className="text-xs font-bold uppercase tracking-widest text-[#c62839]">Admin Desk alerts</p>
   <h2 id="admin-push-title" className="mt-2 text-2xl font-extrabold text-[#111a43]">Stay on top of important activity</h2>
   <p className="mt-3 text-sm leading-6 text-slate-600">Receive browser alerts for new applications, payment reviews, student enquiries and important administrative updates.</p>
   <button type="button" onClick={()=>void enable()} disabled={busy} className="mt-5 w-full rounded-xl bg-[#111a43] px-5 py-3.5 text-sm font-bold text-white disabled:opacity-60">{busy?'Enabling notifications…':'Enable admin notifications'}</button>
  </section>
 </div>;
}
