import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import AppInteractionShell from './components/AppInteractionShell';
import PortalToasts from './components/PortalToasts';
import CookieConsent from './components/CookieConsent';
import PwaInstallPrompt from './components/PwaInstallPrompt';
import AppErrorBoundary from './components/AppErrorBoundary';
import './index.css';
import { AuthProvider } from './context/AuthContext';

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <AppErrorBoundary><AppInteractionShell><App /><PwaInstallPrompt /></AppInteractionShell></AppErrorBoundary><PortalToasts/><CookieConsent/>
  </AuthProvider>
);
