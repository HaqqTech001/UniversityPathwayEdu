import React, { useEffect, useRef, useState } from 'react';

interface GoogleAuthButtonProps {
  onCredential: (credential: string) => void;
  disabled?: boolean;
  text?: 'signin_with' | 'signup_with' | 'continue_with';
}

type GoogleCredentialResponse = { credential?: string };
type GoogleIdentityApi = {
  initialize: (options: { client_id: string; callback: (response: GoogleCredentialResponse) => void }) => void;
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
};
type GoogleWindow = Window & { google?: { accounts?: { id?: GoogleIdentityApi } } };

const SCRIPT_ID = 'upec-google-identity-services';

export default function GoogleAuthButton({ onCredential, disabled = false, text = 'continue_with' }: GoogleAuthButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCredentialRef = useRef(onCredential);
  const [error, setError] = useState('');

  useEffect(() => { onCredentialRef.current = onCredential; }, [onCredential]);
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  useEffect(() => {
    if (!clientId) {
      setError('Google sign-in is not configured yet.');
      return;
    }
    let active = true;
    const render = () => {
      const google = (window as GoogleWindow).google?.accounts?.id;
      const container = containerRef.current;
      if (!google || !container || !active) return;
      container.innerHTML = '';
      google.initialize({
        client_id: clientId,
        callback: response => {
          if (active && response.credential) onCredentialRef.current(response.credential);
          else if (active) setError('Google did not return a sign-in credential. Please try again.');
        }
      });
      google.renderButton(container, {
        type: 'standard', theme: 'outline', size: 'large', text,
        shape: 'rect', logo_alignment: 'left',
        width: Math.min(container.clientWidth || 360, 400)
      });
      setError('');
    };

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if ((window as GoogleWindow).google?.accounts?.id) render();
    else if (existing) {
      existing.addEventListener('load', render, { once: true });
      if (existing.dataset.loaded === 'true') render();
    } else {
      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => { script.dataset.loaded = 'true'; render(); };
      script.onerror = () => { if (active) setError('Google sign-in could not load. Check your connection and try again.'); };
      document.head.appendChild(script);
    }
    return () => { active = false; };
  }, [clientId, text]);

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : ''} aria-busy={disabled}>
      <div ref={containerRef} className="flex min-h-[42px] w-full justify-center" />
      {error && <p className="mt-2 text-center text-[11px] text-slate-500">{error}</p>}
    </div>
  );
}
