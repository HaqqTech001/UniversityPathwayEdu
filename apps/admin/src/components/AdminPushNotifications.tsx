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
let loadingAppId='';
let initializedAppId='';
let loggedInAccountId='';
let identityQueue:Promise<void>=Promise.resolve();
const enabledKey=(accountId:string)=>'upec_admin_push_enabled:'+accountId;

async function loginAdminAccount(sdk:Sdk,accountId:string){
 identityQueue=identityQueue.catch(()=>{}).then(async()=>{
  if(loggedInAccountId===accountId)return;
  await sdk.login(accountId);
  loggedInAccountId=accountId;
 });
 return identityQueue;
}

export async function unlinkAdminBrowserPushIdentity(){
 if(!String(import.meta.env.VITE_ONESIGNAL_APP_ID||'').trim())return;
 const sdk=await getSdk();
 identityQueue=identityQueue.catch(()=>{}).then(async()=>{await sdk.logout();loggedInAccountId='';});
 await identityQueue;
}
function getSdk():Promise<Sdk>{
 const appId=String(import.meta.env.VITE_ONESIGNAL_APP_ID||'').trim();
 if(!appId)return Promise.reject(new Error('Browser notifications are not configured.'));
 if(initializedAppId===appId&&window.OneSignal)return Promise.resolve(window.OneSignal);
 if(loading&&loadingAppId===appId)return loading;
 if(loading)return loading.catch(()=>{}).then(()=>getSdk());
 loadingAppId=appId;
 const pending=new Promise<Sdk>((resolve,reject)=>{
  let settled=false;
  const finish=(error?:unknown,sdk?:Sdk)=>{
   if(settled)return;
   settled=true;
   window.clearTimeout(timer);
   if(error){document.querySelector<HTMLScriptElement>('script[data-onesignal-sdk="loading"]')?.remove();loading=null;loadingAppId='';initializedAppId='';reject(error);return;}
   initializedAppId=appId;
   loading=null;loadingAppId='';
   resolve(sdk!);
  };
  const timer=window.setTimeout(()=>{
   const stale=document.querySelector<HTMLScriptElement>('script[data-onesignal-sdk="loading"]');
   stale?.remove();
   finish(new Error('Notification service took too long to load. Please retry.'));
  },20000);
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  window.OneSignalDeferred.push(async sdk=>{
   try{
    await sdk.init({appId,...(['localhost','127.0.0.1'].includes(window.location.hostname)?{allowLocalhostAsSecureOrigin:true}:{})});
    finish(undefined,sdk);
   }catch(error){finish(error);}
  });
  let script=document.querySelector<HTMLScriptElement>('script[data-onesignal-sdk]');
  if(!script){
   script=document.createElement('script');
   script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
   script.async=true;script.defer=true;script.dataset.onesignalSdk='loading';
   script.onerror=()=>{script?.remove();finish(new Error('Unable to load notification service. Please check the connection and retry.'));};
   document.head.appendChild(script);
  }
 });
 loading=pending;
 return pending;
}

export default function AdminPushNotifications({accountId}:{accountId:string}){
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);

 useEffect(()=>{
  if(!accountId||!import.meta.env.VITE_ONESIGNAL_APP_ID||!('Notification'in window))return;
  let active=true;
  void getSdk().then(async sdk=>{
   await loginAdminAccount(sdk,accountId);
   if(!active)return;
   if(Notification.permission==='denied'){
    setOpen(false);
    return;
   }
   const subscribed=sdk.User.PushSubscription.optedIn;
   if(subscribed)localStorage.setItem(enabledKey(accountId),'1');
   const alreadyEnabled=localStorage.getItem(enabledKey(accountId))==='1';
   if(!subscribed||!alreadyEnabled)setOpen(true);
   else setOpen(false);
  }).catch(()=>{
   // Startup SDK/network failures are transient and must not be presented as
   // configuration failures. The explicit enable action reports actionable errors.
   if(active)setOpen(false);
  });
  return()=>{active=false;};
 },[accountId]);

 const enable=async()=>{
  if(busy)return;
  setBusy(true);
  try{
   const sdk=await getSdk();
   await loginAdminAccount(sdk,accountId);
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
