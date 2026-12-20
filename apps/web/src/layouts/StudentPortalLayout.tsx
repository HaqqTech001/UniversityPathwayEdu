import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  LayoutDashboard,
  User,
  FileText,
  FileCheck,
  Bell,
  Settings,
  BookOpenCheck,
  BookOpen,
  Mail,
  CreditCard,
  CalendarCheck,
  LogOut,
  Menu,
  X,
  ChevronRight,
  ChevronDown,
  ShieldCheck,
  ExternalLink,
  ChevronLeft,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import UniversityPathwayLogo from '../components/UniversityPathwayLogo';
import {getStudentToken} from '../context/AuthContext';
import {notifyPortal} from '../components/PortalToasts';
import {upecAuthApi} from '../lib/upecAuthApi';

export interface PortalNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  badge?: string;
}

export const STUDENT_PORTAL_NAV_ITEMS: PortalNavItem[] = [
  { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'profile', label: 'My Profile', icon: User },
  { id: 'applications', label: 'Applications', icon: FileCheck },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'cbt', label: 'CBT Practice', icon: BookOpenCheck },
  { id: 'resources', label: 'Learning Resources', icon: BookOpen },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'notices', label: 'Notice Board', icon: Bell },
  { id: 'messages', label: 'Messages', icon: Mail },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface StudentPortalLayoutProps {
  activeTab: string;
  onTabChange: (tabId: string) => void;
  onNavigate: (path: string) => void;
  children: React.ReactNode;
  lockedTabs?: string[];
}

export default function StudentPortalLayout({
  activeTab,
  onTabChange,
  onNavigate,
  children,
  lockedTabs = [],
}: StudentPortalLayoutProps) {
  const { currentUser, logout } = useAuth();
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  useEffect(() => {
    let mounted=true;
    const refresh=async()=>{const token=getStudentToken();if(!token){if(mounted)setUnreadCount(0);return;}try{const data=await upecAuthApi.studentNotifications(token);if(mounted)setUnreadCount(Array.isArray(data.notifications)?data.notifications.filter(n=>!n.read).length:0);}catch{ /* notification access must never block portal navigation */ }};
    void refresh();const timer=window.setInterval(()=>void refresh(),15000);
    window.addEventListener('upec-notifications-changed',refresh);
    window.addEventListener('upec:student-notifications-refresh',refresh);
    return()=>{mounted=false;window.clearInterval(timer);window.removeEventListener('upec-notifications-changed',refresh);window.removeEventListener('upec:student-notifications-refresh',refresh);};
  },[activeTab]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setProfileMenuOpen(false); };
    const closeOnOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-student-profile-menu]')) setProfileMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    document.addEventListener('mousedown', closeOnOutside);
    return () => { window.removeEventListener('keydown', closeOnEscape); document.removeEventListener('mousedown', closeOnOutside); };
  }, [profileMenuOpen]);

  // Keyboard Escape listener & body scroll lock for mobile drawer
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileDrawerOpen) {
        setIsMobileDrawerOpen(false);
      }
    };

    if (isMobileDrawerOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleKeyDown);
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMobileDrawerOpen]);

  const handleSelectTab = (tabId: string) => {
    onTabChange(tabId);
    if (isMobileDrawerOpen) {
      setIsMobileDrawerOpen(false);
    }
  };

  const handleSignOut = () => {
    const weekday=new Intl.DateTimeFormat('en-NG',{weekday:'long',timeZone:'Africa/Lagos'}).format(new Date());
    const farewell=weekday==='Friday'
      ?'Enjoy your weekend, and have a safe journey home.'
      :weekday==='Saturday'
      ?'Enjoy the rest of your weekend. Have a safe journey home; see you at your next scheduled class.'
      :weekday==='Sunday'
      ?'Have a peaceful week ahead and a safe journey home. See you at your next scheduled class.'
      :'Have a safe journey home. See you at your next scheduled class.';
    notifyPortal('success',farewell,4500);
    logout();
    onNavigate('/student/login');
  };

  return (
    <div className="flex h-dvh max-h-dvh min-h-0 flex-col overflow-hidden bg-[#f4f7fb] font-sans text-[#0b1a42]">
      {/* =========================================================================
          COMPACT PORTAL TOP BAR
          ========================================================================= */}
      <header className="sticky top-0 z-40 shrink-0 bg-[#08163b] text-white border-b border-[#0f2150] shadow-sm">
        <div className="mx-auto flex min-h-[64px] items-center justify-between gap-3 px-3 py-2 sm:px-5 lg:min-h-[70px] lg:px-6">
          {/* Left: Hamburger & Institution Branding */}
          <div className="flex items-center gap-3">
            {/* Hamburger button for Drawer */}
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setIsMobileDrawerOpen(!isMobileDrawerOpen);
                } else {
                  setIsDesktopCollapsed(!isDesktopCollapsed);
                }
              }}
              aria-label="Toggle student portal navigation drawer"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer border border-white/15"
            >
              <Menu size={20} />
            </button>

            {/* University Pathway Institutional Branding */}
            <div className="flex items-center gap-2">
              <UniversityPathwayLogo variant="footer" className="scale-90 origin-left" />
              <div className="hidden sm:block pl-2 border-l border-white/15 leading-tight">
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#f0bb5b] block">
                  STUDENT PORTAL
                </span>
                <span className="text-[10px] text-slate-300 font-medium">
                  Student Workspace
                </span>
              </div>
            </div>

          </div>

          {/* Right: Notifications, Identity Card & Logout */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Notifications open the dedicated notification centre. */}
            <button type="button" onClick={() => handleSelectTab('notifications')} aria-label={unreadCount ? `Open notifications, ${unreadCount} unread` : 'Open notifications'} title={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'} className="relative inline-flex shrink-0 rounded-xl bg-white/5 p-2.5 text-slate-200 transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0bb5b]">
              <Bell size={18} />
              {unreadCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c62839] px-1 text-[9px] font-extrabold text-white ring-2 ring-[#08163b]" aria-label={`${unreadCount} unread notifications`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
            </button>

            {/* Student account menu: initials open the menu; sign-out is always last. */}
            <div className="relative" data-student-profile-menu>
              <button type="button" onClick={() => setProfileMenuOpen(value => !value)} aria-haspopup="menu" aria-expanded={profileMenuOpen} aria-label="Open student account menu" className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 p-1.5 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0bb5b] sm:px-3 sm:py-1.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-gradient-to-tr from-[#c62839] to-[#e84d60] text-xs font-extrabold text-white shadow-inner">{currentUser?.biodata.firstName?.[0] || 'U'}{currentUser?.biodata.surname?.[0] || 'P'}</span>
                <span className="hidden max-w-[130px] text-left text-xs leading-tight sm:block"><span className="block truncate font-bold">{currentUser?.fullName || 'Student'}</span><span className="mt-0.5 block truncate text-[10px] font-mono text-slate-300">{currentUser?.studentId || currentUser?.regNumber || 'Registration pending'}</span></span>
                <ChevronDown size={14} className="hidden text-slate-300 sm:block" />
              </button>
              {profileMenuOpen && <div role="menu" className="site-dropdown-enter absolute right-0 z-[60] mt-2 w-[min(18rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white py-2 text-[#111A43] shadow-2xl">
                <div className="border-b border-slate-100 px-4 py-3"><p className="truncate text-xs font-extrabold">{currentUser?.fullName || 'Student account'}</p><p className="mt-1 truncate text-[11px] text-slate-500">{currentUser?.email || 'Student portal account'}</p></div>
                <div className="py-1 text-xs font-semibold">
                  <button type="button" role="menuitem" onClick={() => {setProfileMenuOpen(false);handleSelectTab('profile');}} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-slate-700 transition hover:bg-slate-50"><User size={15} className="text-[#c62839]"/>My Profile</button>
                  <button type="button" role="menuitem" onClick={() => {setProfileMenuOpen(false);handleSelectTab('settings');}} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-slate-700 transition hover:bg-slate-50"><Settings size={15} className="text-[#2563eb]"/>Account Settings</button>
                  <button type="button" role="menuitem" onClick={() => {setProfileMenuOpen(false);onNavigate('/');}} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-slate-700 transition hover:bg-slate-50"><ExternalLink size={15} className="text-slate-500"/>Return to Public Website</button>
                </div>
                <div className="border-t border-slate-100 pt-1"><button type="button" role="menuitem" onClick={handleSignOut} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-xs font-extrabold text-[#c62839] transition hover:bg-red-50"><LogOut size={15}/>Sign Out</button></div>
              </div>}
            </div>
          </div>
        </div>
      </header>

      {/* =========================================================================
          PORTAL SHELL: LEFT SIDEBAR / DRAWER + MAIN CONTENT AREA
          ========================================================================= */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* DESKTOP LEFT SIDEBAR */}
        <aside
          className={`hidden lg:flex h-full min-h-0 flex-col bg-[#0b1a42] text-white transition-all duration-300 border-r border-[#152a5e] shrink-0 ${
            isDesktopCollapsed ? 'w-[76px]' : 'w-[248px] xl:w-[260px]'
          }`}
        >
          {/* Collapse/Expand Toggle Header */}
          <div className="p-3 border-b border-white/10 flex items-center justify-between text-xs text-slate-400">
            {!isDesktopCollapsed && (
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#f0bb5b]">
                PORTAL NAVIGATION
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsDesktopCollapsed(!isDesktopCollapsed)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 transition-colors mx-auto"
              title={isDesktopCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isDesktopCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
            {STUDENT_PORTAL_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const isLocked = lockedTabs.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  title={item.label}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'bg-[#c62839] text-white shadow-md shadow-[#c62839]/30'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon size={18} className="shrink-0" />
                  {!isDesktopCollapsed && (
                    <>
                      <span className="flex-1 text-left truncate">{item.label}</span>
                      {isLocked && <Lock size={13} className="shrink-0 text-[#f0bb5b]" aria-label="Approval required" />}
                      {item.id === 'notifications' && unreadCount > 0 && <span className={`flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c62839] px-1.5 text-[9px] font-extrabold text-white ${isActive ? 'ring-1 ring-white/40' : ''}`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
                      {item.badge && (
                        <span
                          className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                            isActive
                              ? 'bg-white text-[#c62839]'
                              : 'bg-white/10 text-[#f0bb5b]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Sidebar Footer info */}
          {!isDesktopCollapsed && (
            <div className="p-4 border-t border-white/10 bg-[#071333] text-[11px] text-slate-400">
              <p className="font-semibold text-white">Student workspace</p>
              <p className="text-[10px] text-slate-500 mt-0.5">University Pathway</p>
            </div>
          )}
        </aside>

        {/* MOBILE / TABLET OVERLAY LEFT DRAWER */}
        {isMobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            {/* Semi-transparent backdrop */}
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
              onClick={() => setIsMobileDrawerOpen(false)}
            />

            {/* Left Drawer Panel */}
            <div className="fixed inset-y-0 left-0 w-4/5 max-w-xs bg-[#0b1a42] text-white shadow-2xl flex flex-col z-50 animate-in slide-in-from-left duration-200">
              {/* Drawer Header */}
              <div className="p-4 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UniversityPathwayLogo variant="footer" className="scale-85 origin-left" />
                </div>

                <button
                  type="button"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
                  aria-label="Close drawer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Student info strip */}
              <div className="px-4 py-3 bg-[#071333] border-b border-white/10 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#c62839] to-[#e84d60] text-white flex items-center justify-center text-xs font-bold shrink-0">
                  {currentUser?.biodata.firstName?.[0] || 'U'}
                  {currentUser?.biodata.surname?.[0] || 'P'}
                </div>
                <div className="text-xs leading-tight">
                  <p className="font-bold text-white truncate max-w-[170px]">
                    {currentUser?.fullName || 'Student'}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {currentUser?.regNumber || 'Registration pending'}
                  </p>
                </div>
              </div>

              {/* Drawer Links */}
              <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
                {STUDENT_PORTAL_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const isLocked = lockedTabs.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#c62839] text-white shadow-md'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon size={18} className="shrink-0" />
                      <span className="flex-1 text-left">{item.label}</span>
                      {isLocked && <Lock size={13} className="shrink-0 text-[#f0bb5b]" aria-label="Approval required" />}
                      {item.badge && (
                        <span
                          className={`text-[9px] px-2 py-0.5 rounded-full font-bold uppercase ${
                            isActive
                              ? 'bg-white text-[#c62839]'
                              : 'bg-white/10 text-[#f0bb5b]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Drawer Bottom Actions */}
              <div className="p-4 border-t border-white/10 bg-[#071333] space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    onNavigate('/');
                  }}
                  className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white flex items-center justify-center gap-2"
                >
                  <ExternalLink size={14} />
                  <span>Return to Public Website</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full py-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/30 text-xs font-bold flex items-center justify-center gap-2"
                >
                  <LogOut size={14} />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* DEDICATED MAIN CONTENT AREA */}
        <main className={activeTab === 'messages' ? "app-scroll-refresh flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden p-0" : "app-scroll-refresh min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-3 py-4 sm:px-5 sm:py-6 lg:px-6 lg:py-7 xl:px-8"}>
          {children}
        </main>
      </div>
    </div>
  );
}
