import React, { useState, useEffect } from 'react';
import AdminLayout from './AdminLayout';
import { AdminTabId, ADMIN_NAV_ITEMS } from './types';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AdminStudentsPage from './pages/AdminStudentsPage';
import AdminAcademicPage from './pages/AdminAcademicPage';
import AdminCbtPage from './pages/AdminCbtPage';
import AdminResourcesPage from './pages/AdminResourcesPage';
import AdminFinancePage from './pages/AdminFinancePage';
import AdminNoticeBoardPage from './pages/AdminNoticeBoardPage';
import AdminMessagesPage from './pages/AdminMessagesPage';
import AdminNotificationsPage from './pages/AdminNotificationsPage';
import AdminStaffPage from './pages/AdminStaffPage';
import AdminWebsiteContentPage from './pages/AdminWebsiteContentPage';

interface AdminPortalAppProps {
  onNavigate?: (path: string) => void;
  initialTab?: AdminTabId;
  onLogout?: () => void;
  permissions?: string[];
  role?: string;
}

export default function AdminPortalApp({ onNavigate = () => {}, initialTab = 'dashboard', onLogout, permissions = [], role = '' }: AdminPortalAppProps) {
  const canManageFinance = permissions.includes('finance.manage');
  const canManageContent = permissions.includes('content.manage');
  const [activeTab, setActiveTab] = useState<AdminTabId>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash.replace('#', '').split('?')[0].toLowerCase();
      const validTabs: AdminTabId[] = [
        'dashboard',
        'students',
        'academic',
        'cbt',
        'resources',
        'finance',
        'notices',
        'messages',
        'notifications',
        'staff',
        'website-content',
      ];
      if (validTabs.includes(hash as AdminTabId) && (hash !== 'finance' || canManageFinance) && (hash !== 'website-content' || canManageContent)) {
        return hash as AdminTabId;
      }
    }
    return initialTab;
  });

  const [searchQuery, setSearchQuery] = useState('');


  useEffect(() => {
    const refreshActiveModule = () => {
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
      window.dispatchEvent(new CustomEvent('upec-admin-refresh-active-module'));
    };
    window.addEventListener('upec-app-pull-refresh', refreshActiveModule);
    return () => window.removeEventListener('upec-app-pull-refresh', refreshActiveModule);
  }, []);

  useEffect(() => {
    const openNotificationTarget = (event: Event) => {
      const detail=(event as CustomEvent<{actionUrl?:string;category?:string;title?:string;body?:string}>).detail;
      if(!detail)return;
      try{sessionStorage.setItem('upec_admin_pending_notification_target',JSON.stringify(detail));}catch{}
      const url=String(detail.actionUrl||'');
      const tab=url.match(/#([^?&/]+)/)?.[1]?.toLowerCase();
      const target:AdminTabId=tab==='applications'?'students':(['students','finance','cbt','academic','messages','notifications','resources','notices'].includes(tab||'')?tab as AdminTabId:'students');
      handleTabChange(target);
    };
    window.addEventListener('upec-admin-open-notification',openNotificationTarget);
    return()=>window.removeEventListener('upec-admin-open-notification',openNotificationTarget);
  }, [canManageFinance,canManageContent]);

  // Handle hash changes
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '').split('?')[0].toLowerCase();
      const validTabs: AdminTabId[] = [
        'dashboard',
        'students',
        'academic',
        'cbt',
        'resources',
        'finance',
        'notices',
        'messages',
        'notifications',
        'staff',
        'website-content',
      ];
      if (validTabs.includes(hash as AdminTabId) && (hash !== 'finance' || canManageFinance) && (hash !== 'website-content' || canManageContent)) {
        setActiveTab(hash as AdminTabId);
      } else if (hash === 'finance' && !canManageFinance) {
        setActiveTab('dashboard');
        window.location.hash = 'dashboard';
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const handleTabChange = (tab: AdminTabId) => {
    if (tab === 'website-content' && !canManageContent) {
      window.dispatchEvent(new CustomEvent('upec-admin-toast', { detail: { message: 'You do not have permission to manage website content.', kind: 'error' } }));
      return;
    }
    if (tab === 'finance' && !canManageFinance) {
      window.dispatchEvent(new CustomEvent('upec-admin-toast', { detail: { message: 'You do not have permission to access Finance & Payments.', kind: 'error' } }));
      return;
    }
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      window.location.hash = tab;
      document.querySelector('main')?.scrollTo({ top: 0, behavior: 'instant' });
    }
  };

  const renderActivePage = () => {
    switch (activeTab) {
      case 'dashboard':
        return <AdminDashboardPage onNavigateTab={handleTabChange} />;
      case 'students':
        return <AdminStudentsPage />;
      case 'academic':
        return <AdminAcademicPage />;
      case 'cbt':
        return <AdminCbtPage />;
      case 'resources':
        return <AdminResourcesPage canPublish={['super_admin', 'admin', 'cbt_manager', 'content_editor'].includes(role)} />;
      case 'finance':
        return <AdminFinancePage />;
      case 'notices':
        return <AdminNoticeBoardPage />;
      case 'messages':
        return <AdminMessagesPage />;
      case 'notifications':
        return <AdminNotificationsPage />;
      case 'staff':
        return <AdminStaffPage />;
      case 'website-content':
        return <AdminWebsiteContentPage role={role} />;
      default:
        return <AdminDashboardPage onNavigateTab={handleTabChange} />;
    }
  };

  return (
    <AdminLayout
      activeTab={activeTab}
      allowedTabs={ADMIN_NAV_ITEMS.filter(item => (canManageFinance || item.id !== 'finance') && (canManageContent || item.id !== 'website-content')).map(item => item.id)}
      onTabChange={handleTabChange}
      onNavigate={onNavigate}
      onLogout={onLogout}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
    >
      <div key={activeTab} className={`site-page-enter min-w-0 w-full ${activeTab === "cbt" || activeTab === "students" || activeTab === "academic" ? "h-full min-h-0" : ""}`}>{renderActivePage()}</div>

    </AdminLayout>
  );
}
