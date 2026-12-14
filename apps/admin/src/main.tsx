import React from 'react';
import { createRoot } from 'react-dom/client';
import AdminApp from './AdminApp';
import AppInteractionShell from './components/AppInteractionShell';
import PortalToasts from './components/PortalToasts';
import './style.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><AppInteractionShell><AdminApp /></AppInteractionShell><PortalToasts/></React.StrictMode>);
