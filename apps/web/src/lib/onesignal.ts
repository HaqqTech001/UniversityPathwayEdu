type OneSignalPush = {
 init(options:{appId:string;serviceWorkerPath:string;serviceWorkerParam?:{scope:string}}):Promise<void>;
 login(externalId:string):Promise<void>;
 logout():Promise<void>;
 Notifications:{permission:boolean;requestPermission():Promise<void>};
 User:{PushSubscription:{optedIn:boolean;optIn():Promise<void>;optOut():Promise<void>}};
};
declare global { interface Window { OneSignal?:OneSignalPush; OneSignalDeferred?:Array<(sdk:OneSignalPush)=>void>; } }
let initialization:Promise<OneSignalPush>|null=null;
let initializedAppId='';
let initializingAppId='';

function configuredAppId(){return String(import.meta.env.VITE_ONESIGNAL_APP_ID||'').trim();}
export function isBrowserPushConfigured(){return Boolean(configuredAppId());}

async function loadOneSignal():Promise<OneSignalPush>{
 const appId=configuredAppId();
 if(!appId)throw new Error('Browser notifications are not configured yet.');
 if(initialization&&initializingAppId===appId)return initialization;
 initializingAppId=appId;
 initialization=(async()=>{
  let sdk=window.OneSignal;
  if(!sdk){
   sdk=await new Promise<OneSignalPush>((resolve,reject)=>{
    window.OneSignalDeferred=window.OneSignalDeferred||[];
    const timeout=window.setTimeout(()=>reject(new Error('OneSignal SDK could not be loaded.')),15000);
    window.OneSignalDeferred.push((loadedSdk)=>{window.clearTimeout(timeout);resolve(loadedSdk);});
    if(!document.querySelector('script[data-onesignal-sdk]')){
     const script=document.createElement('script');
     script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
     script.async=true;script.dataset.onesignalSdk='true';
     script.onerror=()=>{window.clearTimeout(timeout);reject(new Error('Unable to download OneSignal SDK.'));};
     document.head.appendChild(script);
    }
   });
  }
  if(!sdk)throw new Error('OneSignal SDK did not initialize.');
  await sdk.init({appId,serviceWorkerPath:'/OneSignalSDKWorker.js',serviceWorkerParam:{scope:'/'}});
  initializedAppId=appId;
  return sdk;
 })().catch(error=>{initialization=null;initializedAppId='';initializingAppId='';throw error;});
 return initialization;
}

export async function linkBrowserPushIdentity(accountId:string){
 if(!accountId||!isBrowserPushConfigured())return;
 const sdk=await loadOneSignal();
 await sdk.login(accountId);
}
export async function unlinkBrowserPushIdentity(){
 if(!isBrowserPushConfigured())return;
 const sdk=await loadOneSignal();
 await sdk.logout();
}
export async function enableBrowserPush(accountId:string){
 if(!accountId)throw new Error('Sign in before enabling browser notifications.');
 const sdk=await loadOneSignal();
 await sdk.login(accountId);
 await sdk.Notifications.requestPermission();
 if(!sdk.Notifications.permission)throw new Error('Browser notification permission was not granted.');
 await sdk.User.PushSubscription.optIn();
 return {enabled:sdk.User.PushSubscription.optedIn};
}
export async function disableBrowserPush(){
 const sdk=await loadOneSignal();
 await sdk.User.PushSubscription.optOut();
}
export async function browserPushStatus(){
 if(!isBrowserPushConfigured())return {configured:false,enabled:false,permission:'unsupported' as const};
 const sdk=await loadOneSignal();
 return {configured:true,enabled:Boolean(sdk.User.PushSubscription.optedIn),permission:sdk.Notifications.permission?'granted' as const:'default' as const};
}
