import {useEffect} from 'react';
import {useAuth} from '../context/AuthContext';

type OneSignalClient={
 init:(options:Record<string,unknown>)=>Promise<void>;
 login:(externalId:string)=>Promise<void>;
 logout:()=>Promise<void>;
 Notifications:{requestPermission:()=>Promise<void>};
 User:{PushSubscription:{optIn:()=>Promise<void>;optOut:()=>Promise<void>; optedIn?:boolean}};
};
declare global{
 interface Window{
  OneSignal?:OneSignalClient;
  OneSignalDeferred?:Array<(sdk:OneSignalClient)=>void|Promise<void>>;
 }
}

const APP_ID=import.meta.env.VITE_ONESIGNAL_APP_ID as string|undefined;
const SDK_URL='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';

export default function PushNotifications(){
 const {currentUser}=useAuth();
 useEffect(()=>{
  if(!APP_ID||!currentUser?.id)return;
  let active=true;
  const initialize=async(sdk:OneSignalClient)=>{
   if(!active)return;
   try{
    await sdk.init({
     appId:APP_ID,
     serviceWorkerPath:'/OneSignalSDKWorker.js',
     serviceWorkerParam:{scope:'/'},
     allowLocalhostAsSecureOrigin:window.location.hostname==='localhost'||window.location.hostname==='127.0.0.1'
    });
    if(!active)return;
    await sdk.login(currentUser.id);
    window.dispatchEvent(new CustomEvent('upec-onesignal-ready',{detail:{configured:true}}));
   }catch(error){
    console.error('OneSignal browser notification setup failed:',error);
    window.dispatchEvent(new CustomEvent('upec-onesignal-ready',{detail:{configured:false}}));
   }
  };
  window.OneSignalDeferred=window.OneSignalDeferred||[];
  window.OneSignalDeferred.push(initialize);
  let script=document.querySelector<HTMLScriptElement>('script[data-onesignal-sdk]');
  if(!script){
   script=document.createElement('script');
   script.src=SDK_URL;script.async=true;script.dataset.onesignalSdk='true';
   document.head.appendChild(script);
  }
  const enable=async()=>{
   const sdk=window.OneSignal;
   if(!sdk)return;
   try{
    await sdk.Notifications.requestPermission();
    await sdk.User.PushSubscription.optIn();
    window.dispatchEvent(new CustomEvent('upec-push-permission',{detail:{enabled:true}}));
   }catch(error){
    console.error('Unable to enable browser notifications:',error);
    window.dispatchEvent(new CustomEvent('upec-push-permission',{detail:{enabled:false}}));
   }
  };
  window.addEventListener('upec-request-push-permission',enable);
  return()=>{
   active=false;
   window.removeEventListener('upec-request-push-permission',enable);
  };
 },[currentUser?.id]);
 return null;
}
