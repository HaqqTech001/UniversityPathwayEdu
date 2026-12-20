type OneSignalPush = {
  init(options: { appId: string; allowLocalhostAsSecureOrigin?: boolean }): Promise<void>;
  login(externalId: string): Promise<void>;
  logout(): Promise<void>;
  Notifications: {
    permission: boolean;
    requestPermission(): Promise<void>;
  };
  User: {
    PushSubscription: {
      optedIn: boolean;
      optIn(): Promise<void>;
      optOut(): Promise<void>;
    };
  };
};

declare global {
  interface Window {
    OneSignal?: OneSignalPush;
    OneSignalDeferred?: Array<(sdk: OneSignalPush) => void | Promise<void>>;
  }
}

type BrowserPermission = 'granted' | 'default' | 'denied' | 'unsupported';
let initialization: Promise<OneSignalPush> | null = null;
let initializedAppId = '';

function configuredAppId() {
  return String(import.meta.env.VITE_ONESIGNAL_APP_ID || '').trim();
}

export function isBrowserPushConfigured() {
  return Boolean(configuredAppId());
}

function browserPermission(): BrowserPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

async function loadOneSignal(): Promise<OneSignalPush> {
  const appId = configuredAppId();
  if (!appId) throw new Error('Browser notifications are not configured by the institution yet.');
  if (initializedAppId === appId && window.OneSignal) return window.OneSignal;
  if (initialization) return initialization;

  initialization = new Promise<OneSignalPush>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error, sdk?: OneSignalPush) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeout);
      if (error || !sdk) {
        initialization = null;
        initializedAppId = '';
        reject(error || new Error('OneSignal SDK did not initialize.'));
        return;
      }
      initializedAppId = appId;
      resolve(sdk);
    };

    const timeout = window.setTimeout(
      () => finish(new Error('OneSignal SDK could not be loaded. Check the site URL, content blockers and network connection.')),
      20000,
    );

    // OneSignal v16 processes initialization through this queue. Do not call
    // init() separately after loading the SDK or it can race the SDK bootstrap.
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (sdk) => {
      try {
        const isLocalhost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
        await sdk.init({
          appId,
          ...(isLocalhost ? { allowLocalhostAsSecureOrigin: true } : {}),
        });
        finish(undefined, sdk);
      } catch (error) {
        finish(error instanceof Error ? error : new Error('OneSignal initialization failed.'));
      }
    });

    let script = document.querySelector<HTMLScriptElement>('script[data-onesignal-sdk]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
      script.async = true;
      script.defer = true;
      script.dataset.onesignalSdk = 'true';
      script.onerror = () => finish(new Error('Unable to download the OneSignal SDK from its CDN.'));
      document.head.appendChild(script);
    } else {
      script.addEventListener('error', () => finish(new Error('Unable to download the OneSignal SDK from its CDN.')), { once: true });
    }
  });

  return initialization;
}

export async function linkBrowserPushIdentity(accountId: string) {
  if (!accountId || !isBrowserPushConfigured()) return;
  const sdk = await loadOneSignal();
  await sdk.login(accountId);
}

export async function unlinkBrowserPushIdentity() {
  if (!isBrowserPushConfigured()) return;
  const sdk = await loadOneSignal();
  await sdk.logout();
}

export async function enableBrowserPush(accountId: string) {
  if (!accountId) throw new Error('Sign in before enabling browser notifications.');
  if (browserPermission() === 'denied') {
    throw new Error('Notifications are blocked in this browser. Open the site settings in your browser and change Notifications to Allow.');
  }
  const sdk = await loadOneSignal();
  await sdk.login(accountId);
  if (browserPermission() === 'default') await sdk.Notifications.requestPermission();
  if (browserPermission() !== 'granted' || !sdk.Notifications.permission) {
    throw new Error('Browser notification permission was not granted.');
  }
  await sdk.User.PushSubscription.optIn();
  if (!sdk.User.PushSubscription.optedIn) {
    throw new Error('Permission was granted, but this device has not subscribed yet. Please try again.');
  }
  return { enabled: true };
}

export async function syncBrowserPushSubscription(accountId: string) {
  if (!accountId) throw new Error('Sign in before syncing browser notifications.');
  const sdk = await loadOneSignal();
  await sdk.login(accountId);
  if (browserPermission() === 'granted' && !sdk.User.PushSubscription.optedIn) {
    await sdk.User.PushSubscription.optIn();
  }
  return {
    enabled: Boolean(sdk.User.PushSubscription.optedIn),
    permission: browserPermission(),
  };
}

export async function disableBrowserPush() {
  const sdk = await loadOneSignal();
  await sdk.User.PushSubscription.optOut();
}

export async function browserPushStatus() {
  const permission = browserPermission();
  if (!isBrowserPushConfigured()) {
    return { configured: false, enabled: false, permission };
  }
  if (permission === 'unsupported') {
    return { configured: true, enabled: false, permission };
  }
  const sdk = await loadOneSignal();
  return {
    configured: true,
    enabled: Boolean(sdk.User.PushSubscription.optedIn),
    permission: browserPermission(),
  };
}
