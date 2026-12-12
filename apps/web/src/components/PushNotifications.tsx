import { useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import {
  isBrowserPushConfigured,
  linkBrowserPushIdentity,
  enableBrowserPush,
} from '../lib/onesignal';

export default function PushNotifications() {
  const { currentUser } = useAuth();

  useEffect(() => {
    const accountId = currentUser?.id;

    if (!accountId || !isBrowserPushConfigured()) return;

    let active = true;

    const initialize = async () => {
      try {
        await linkBrowserPushIdentity(accountId);

        if (!active) return;

        window.dispatchEvent(
          new CustomEvent('upec-onesignal-ready', {
            detail: { configured: true },
          }),
        );
      } catch (error) {
        if (!active) return;

        console.error('OneSignal browser notification setup failed:', error);

        window.dispatchEvent(
          new CustomEvent('upec-onesignal-ready', {
            detail: { configured: false },
          }),
        );
      }
    };

    const enable = async () => {
      try {
        const result = await enableBrowserPush(accountId);

        window.dispatchEvent(
          new CustomEvent('upec-push-permission', {
            detail: { enabled: result.enabled },
          }),
        );
      } catch (error) {
        console.error('Unable to enable browser notifications:', error);

        window.dispatchEvent(
          new CustomEvent('upec-push-permission', {
            detail: { enabled: false },
          }),
        );
      }
    };

    void initialize();

    window.addEventListener('upec-request-push-permission', enable);

    return () => {
      active = false;
      window.removeEventListener('upec-request-push-permission', enable);
    };
  }, [currentUser?.id]);

  return null;
}
