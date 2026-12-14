import { createRoot } from 'react-dom/client';
import { initializeSiteMotion } from './utils/siteMotion';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './context/AuthContext';
import AppErrorBoundary from './components/AppErrorBoundary';
import PortalToasts from './components/PortalToasts';
import AppInteractionShell from './components/AppInteractionShell';

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <AppInteractionShell>
      <AuthProvider>
        <App />
        <PortalToasts />
      </AuthProvider>
    </AppInteractionShell>
  </AppErrorBoundary>
);

// Observe newly mounted public, student, staff and admin sections.
initializeSiteMotion();
