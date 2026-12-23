import {notifyPortal} from '../components/PortalToasts';
import StudentPaymentHistory from '../portal/StudentPaymentHistory';
import StudentFeeStatement from '../portal/StudentFeeStatement';
import StudentRegistrationFees from '../portal/StudentRegistrationFees';
import StudentSupportChat from '../portal/StudentSupportChat';
import StudentNotifications from '../portal/StudentNotifications';
import PushNotifications from '../components/PushNotifications';
import StudentPhotoUpload from '../portal/StudentPhotoUpload';
import StudentApplicationRegister from '../portal/StudentApplicationRegister';
import StudentHostelRequests from '../portal/StudentHostelRequests';
import CommonApplicationForm from '../portal/CommonApplicationForm';
import ConductAcknowledgement from '../portal/ConductAcknowledgement';
import StudentMonthlyFees from '../portal/StudentMonthlyFees';
import GuardianContact from '../portal/GuardianContact';
import StudentNotices from '../portal/StudentNotices';
import AttendanceTabView from '../portal/AttendanceTabView';
import StudentLearningResources from '../portal/StudentLearningResources';
import InstitutionalAssessments from '../portal/InstitutionalAssessments';
import React, { useState } from 'react';
import {
  ArrowRight,
  GraduationCap,
  User,
  Key,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  AlertCircle,
  Download,
  TrendingUp,
  Sparkles,
  ShieldCheck,
  Mail,
  Phone,
  MapPin,
  LogOut,
  FileCheck,
  Printer,
  Edit3,
  Save,
  X,
  ExternalLink,
  Lock,
  Bell,
  Settings as SettingsIcon,
  HelpCircle,
  Check,
  Award,
} from 'lucide-react';
import CbtExamWizard from '../portal/CbtExamWizard';
import JambPastQuestions from '../portal/JambPastQuestions';
import StudentBiodataForm from '../components/StudentBiodataForm';
import { useAuth, getStudentToken } from '../context/AuthContext';
import { upecAuthApi } from '../lib/upecAuthApi';
import StudentPortalLayout from '../layouts/StudentPortalLayout';
import AuthPage from './AuthPage';

import ProfileTabView from '../portal/views/ProfileTabView';
import ApplicationsTabView from '../portal/views/ApplicationsTabView';
import DocumentsTabView from '../portal/views/DocumentsTabView';
import CbtTabView from '../portal/views/CbtTabView';
import LearningResourcesTabView from '../portal/views/LearningResourcesTabView';
import NoticeBoardTabView from '../portal/views/NoticeBoardTabView';
import PaymentsTabView from '../portal/views/PaymentsTabView';
import SettingsTabView from '../portal/views/SettingsTabView';

interface PageProps {
  onNavigate: (path: string) => void;
}

export default function StudentPortalPage({ onNavigate }: PageProps) {
  const { currentUser, isAuthenticated, updateBiodata, refreshStudent, logout } = useAuth();

  // Navigation tab state controlled by the Left Navigation Drawer
  const portalTabs = [
    'overview',
    'profile',
    'applications',
    'documents',
    'cbt',
    'resources',
    'notifications',
    'notices',
    'messages',
    'payments',
    'attendance',
    'settings',
  ];
  const tabFromHash = () => {
    const hash = window.location.hash.slice(1);
    return portalTabs.includes(hash) ? hash : 'overview';
  };
  const [dashboardTab, setDashboardTab] = useState<string>(() =>
    typeof window === 'undefined' ? 'overview' : tabFromHash()
  );

  // Refresh only the active module; preserve the portal shell, selected tab and sidebar.
  const [moduleRefreshKey, setModuleRefreshKey] = useState(0);
  React.useEffect(() => {
    const refreshActiveModule = () => {
      setModuleRefreshKey(value => value + 1);
      void refreshStudent().catch(() => {});
    };
    window.addEventListener('upec-app-pull-refresh', refreshActiveModule);
    return () => window.removeEventListener('upec-app-pull-refresh', refreshActiveModule);
  }, [refreshStudent]);

  const [applicationProgress, setApplicationProgress] = useState<Array<{id:string;status:'not_completed'|'completed';reference?:string;startedAt:string}>>([]);
  const [serverApplications, setServerApplications] = useState<Array<{id:string;reference_number:string;status:string}>>([]);
  React.useEffect(() => {
    if (!isAuthenticated || !currentUser?.id) { setServerApplications([]); return; }
    const controller = new AbortController();
    const token = getStudentToken();
    if (!token) return;
    const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:4000';
    const base = apiUrl.endsWith('/') ? apiUrl.slice(0, -1) : apiUrl;
    const loadApplications = () => fetch(base + '/api/student/applications/list', { headers: { Authorization: 'Bearer ' + token }, signal: controller.signal })
      .then(async response => { const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(''); return data; })
      .then(data => { if (!controller.signal.aborted) setServerApplications(Array.isArray(data.applications) ? data.applications : []); })
      .catch(() => {});
    void loadApplications();
    window.addEventListener('upec:application-submitted', loadApplications);
    window.addEventListener('upec-app-pull-refresh', loadApplications);
    const syncStatus=()=>{if(document.visibilityState==='visible'){void loadApplications();void refreshStudent();}};
    const statusTimer=window.setInterval(syncStatus,20000);
    window.addEventListener('focus',syncStatus);
    document.addEventListener('visibilitychange',syncStatus);
    window.addEventListener('upec:student-application-status-changed',syncStatus);
    return () => { controller.abort();window.clearInterval(statusTimer);window.removeEventListener('focus',syncStatus);document.removeEventListener('visibilitychange',syncStatus);window.removeEventListener('upec:student-application-status-changed',syncStatus);window.removeEventListener('upec:application-submitted', loadApplications); window.removeEventListener('upec-app-pull-refresh', loadApplications); };
  }, [isAuthenticated, currentUser?.id]);
  React.useEffect(() => {
    const syncProgress = () => {
      try {
        const raw = window.localStorage.getItem(`upec_application_progress:${currentUser?.id || ''}`) || '[]';
        const parsed = JSON.parse(raw);
        setApplicationProgress(Array.isArray(parsed) ? parsed : []);
      } catch { setApplicationProgress([]); }
    };
    syncProgress();
    window.addEventListener('upec:application-progress-changed', syncProgress);
    window.addEventListener('upec:application-submitted', syncProgress);
    window.addEventListener('storage', syncProgress);
    return () => {
      window.removeEventListener('upec:application-progress-changed', syncProgress);
      window.removeEventListener('upec:application-submitted', syncProgress);
      window.removeEventListener('storage', syncProgress);
    };
  }, [currentUser?.id]);
  const [dashboardPhoto,setDashboardPhoto] = useState<string | null>(null);
  React.useEffect(()=>{
    if (!currentUser?.id || dashboardTab !== 'overview') return;
    const controller=new AbortController();
    const token=getStudentToken();
    if (!token) return;
    const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
    fetch(base+'/api/student/profile/photo',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then(data=>{if(!controller.signal.aborted)setDashboardPhoto(typeof data?.url==='string'?data.url:null);})
      .catch(()=>{});
    return ()=>controller.abort();
  },[currentUser?.id,dashboardTab]);

  const [dashboardNotices,setDashboardNotices]=useState<Array<{key:string;title:string;body:string;createdAt:string;read:boolean}>>([]);
  const [noticesLoading,setNoticesLoading]=useState(false);
  const [noticesError,setNoticesError]=useState('');
  React.useEffect(()=>{
    if(dashboardTab!=='overview'||!isAuthenticated)return;
    const token=getStudentToken();if(!token)return;
    let active=true;setNoticesLoading(true);setNoticesError('');
    const loadNotices=()=>upecAuthApi.studentNotifications(token).then(result=>{
      if(active)setDashboardNotices((result.notifications||[]).slice(0,3));
    }).catch(error=>{if(active)setNoticesError(error instanceof Error?error.message:'Unable to load notifications.');}).finally(()=>{if(active)setNoticesLoading(false);});
    void loadNotices();
    const sync=()=>{if(document.visibilityState==='visible')void loadNotices();};
    const timer=window.setInterval(sync,20000);
    window.addEventListener('focus',sync);
    document.addEventListener('visibilitychange',sync);
    window.addEventListener('upec:student-notifications-refresh-request',sync);
    return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',sync);document.removeEventListener('visibilitychange',sync);window.removeEventListener('upec:student-notifications-refresh-request',sync);};
  },[dashboardTab,isAuthenticated]);

  React.useEffect(() => {
    const onHashChange = () => setDashboardTab(tabFromHash());
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('popstate', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('popstate', onHashChange);
    };
  }, []);

  const selectPortalTab = (tab: string) => {
    if (!portalTabs.includes(tab)) return;
    setDashboardTab(tab);
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search + '#' + tab);
  };

  const [correctionOpen,setCorrectionOpen]=useState(false);
  const [correctionForm,setCorrectionForm]=useState<Record<string,unknown>>({});
  const [correctionBusy,setCorrectionBusy]=useState(false);
  const [correctionMessage,setCorrectionMessage]=useState('');
  const [applicationHistory,setApplicationHistory]=useState<Array<{id:string;new_status:string;created_at:string}>>([]);
  const [historyLoading,setHistoryLoading]=useState(false);
  const [historyError,setHistoryError]=useState('');
  const applicationId=currentUser?.application?.id;
  const isAdmitted=currentUser?.application?.status==='approved'||serverApplications.some(application=>application.status==='approved');
  const latestServerApplication=serverApplications[0];
  const normalizeApplicationStatus=(status?:string)=>{
    if(!status)return 'Not started';
    if(['approved','action_required','rejected','under_review'].includes(status))return status.replace(/_/g,' ');
    return 'under review';
  };
  const hasSubmittedApplication=serverApplications.length>0||Boolean(currentUser?.application&&currentUser.application.status!=='draft');
  const dashboardApplicationStatus=latestServerApplication
    ? normalizeApplicationStatus(latestServerApplication.status)
    : currentUser?.application ? normalizeApplicationStatus(currentUser.application.status)
    : applicationProgress.length>0 ? 'Not completed' : 'Not started';

  const [studentAccess,setStudentAccess]=useState<'checking'|'approved'|'restricted'|'error'>('checking');
  const [accessRetry,setAccessRetry]=useState(0);
  const protectedStudentTab=['documents','cbt','resources'].includes(dashboardTab);
  const restrictionModalOpen=protectedStudentTab && studentAccess!=='approved';
  React.useEffect(()=>{
    if(!restrictionModalOpen)return;
    const previousBodyOverflow=document.body.style.overflow;
    const previousRootOverflow=document.documentElement.style.overflow;
    document.body.style.overflow='hidden';
    document.documentElement.style.overflow='hidden';
    return()=>{
      document.body.style.overflow=previousBodyOverflow;
      document.documentElement.style.overflow=previousRootOverflow;
    };
  },[restrictionModalOpen]);
  React.useEffect(()=>{const restricted=()=>setStudentAccess('restricted');window.addEventListener('upec:student-module-access-restricted',restricted);return()=>window.removeEventListener('upec:student-module-access-restricted',restricted);},[]);
  React.useEffect(()=>{
    if (!isAuthenticated || !currentUser?.id) { setStudentAccess('restricted'); return; }
    const token=getStudentToken();
    if(!token){setStudentAccess('error');return;}
    let cancelled=false;
    const apiUrl=import.meta.env.VITE_API_URL||'http://localhost:4000';
    const base=apiUrl.endsWith('/')?apiUrl.slice(0,-1):apiUrl;
    const checkAccess=async()=>{
      try{
        const response=await fetch(base+'/api/student/access',{
          headers:{Authorization:'Bearer '+token},
          cache:'no-store'
        });
        const data=await response.json().catch(()=>({}));
        if(!response.ok){
          // Preserve a previously confirmed approval during temporary API/auth/network failures.
          if(!cancelled)setStudentAccess(current=>current==='approved'?'approved':'error');
          return;
        }
        if(!cancelled)setStudentAccess(data.approved===true?'approved':'restricted');
      }catch{
        // A temporary network failure must not re-lock modules that were already confirmed as accessible.
        if(!cancelled)setStudentAccess(current=>current==='approved'?'approved':'error');
      }
    };
    void checkAccess();
    const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void checkAccess();},20000);
    const refresh=()=>void checkAccess();
    window.addEventListener('focus',refresh);
    window.addEventListener('upec:student-module-access-refresh',refresh);
    window.addEventListener('upec:application-submitted',refresh);
    window.addEventListener('upec:student-application-status-changed',refresh);
    document.addEventListener('visibilitychange',refresh);
    return()=>{
      cancelled=true;
      window.clearInterval(timer);
      window.removeEventListener('focus',refresh);
      window.removeEventListener('upec:student-module-access-refresh',refresh);
      window.removeEventListener('upec:application-submitted',refresh);
      window.removeEventListener('upec:student-application-status-changed',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[protectedStudentTab,isAuthenticated,currentUser?.id,accessRetry]);
  React.useEffect(()=>{
    if(!isAuthenticated||!applicationId){setApplicationHistory([]);setHistoryError('');return;}
    const token=getStudentToken();
    if(!token)return;
    let cancelled=false;
    setHistoryLoading(true);setHistoryError('');
    upecAuthApi.applicationHistory(token,applicationId).then(data=>{
      if(!cancelled)setApplicationHistory(data.reviews);
    }).catch(error=>{if(!cancelled)setHistoryError(error instanceof Error?error.message:'Unable to load status history.');})
      .finally(()=>{if(!cancelled)setHistoryLoading(false);});
    return()=>{cancelled=true;};
  },[isAuthenticated,applicationId,dashboardTab]);

  const submitCorrection=async(e:React.FormEvent)=>{
    e.preventDefault();
    const id=currentUser?.application?.id,token=getStudentToken();
    if(!id||!token)return;
    setCorrectionBusy(true);setCorrectionMessage('');
    try{
      await upecAuthApi.correctApplication(token,id,correctionForm);
      setCorrectionOpen(false);
      setCorrectionMessage('Corrections submitted successfully. The admissions team will review your application again.');
      notifyPortal('success','Application corrections submitted for admissions review.');
      await refreshStudent();
    }catch(error){const message=error instanceof Error?error.message:'Unable to resubmit correction.';setCorrectionMessage(message);notifyPortal('error',message);}
    finally{setCorrectionBusy(false);}
  };

  // Edit biodata modal state
  const [isEditingBiodata, setIsEditingBiodata] = useState(false);
  const [editSuccessMsg, setEditSuccessMsg] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    surname: '',
    firstName: '',
    otherNames: '',
    gender: 'Female',
    dateOfBirth: '',
    phone: '',
    email: '',
    address: '',
    stateOfOrigin: '',
    lga: '',
    guardianName: '',
    guardianPhone: '',
    guardianRelationship: '',
    previousSchool: '',
    targetInstitution: '',
    targetCourse: '',
  });

  // Settings tab states
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [passwordState, setPasswordState] = useState({
    current: '',
    newPass: '',
    confirmPass: '',
  });
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  // If unauthenticated, render the approved two-column AuthPage directly
  if (!isAuthenticated || !currentUser) {
    return <AuthPage initialMode="signin" onNavigate={onNavigate} />;
  }

  const startEditing = () => {
    if (!currentUser.biodataEditAllowed) return;
    setEditForm({
      surname: currentUser.biodata.surname,
      firstName: currentUser.biodata.firstName,
      otherNames: currentUser.biodata.otherNames || '',
      gender: currentUser.biodata.gender,
      dateOfBirth: currentUser.biodata.dateOfBirth,
      phone: currentUser.phone,
      email: currentUser.email,
      address: currentUser.biodata.address,
      stateOfOrigin: currentUser.biodata.stateOfOrigin,
      lga: currentUser.biodata.lga,
      guardianName: currentUser.biodata.guardianName,
      guardianPhone: currentUser.biodata.guardianPhone,
      guardianRelationship: currentUser.biodata.guardianRelationship,
      previousSchool: currentUser.biodata.previousSchool,
      targetInstitution: currentUser.biodata.targetInstitution,
      targetCourse: currentUser.biodata.targetCourse,
    });
    setIsEditingBiodata(true);
  };

  const handleSaveBiodata = (e: React.FormEvent) => {
    e.preventDefault();
    updateBiodata({
      surname: editForm.surname,
      firstName: editForm.firstName,
      otherNames: editForm.otherNames,
      gender: editForm.gender as 'Male' | 'Female',
      dateOfBirth: editForm.dateOfBirth,
      phone: editForm.phone,
      email: editForm.email,
      address: editForm.address,
      stateOfOrigin: editForm.stateOfOrigin,
      lga: editForm.lga,
      guardianName: editForm.guardianName,
      guardianPhone: editForm.guardianPhone,
      guardianRelationship: editForm.guardianRelationship,
      previousSchool: editForm.previousSchool,
      targetInstitution: editForm.targetInstitution,
      targetCourse: editForm.targetCourse,
    });
    setIsEditingBiodata(false);
    notifyPortal('success','Your biodata was saved successfully.');
    setTimeout(() => setEditSuccessMsg(null), 4000);
  };

  // Password changes require a verified backend session. Do not simulate success.
  const handlePasswordChange = (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordNotice('Password changes are unavailable while secure account services are being configured. Your password has not been changed.');
    setPasswordState({ current: '', newPass: '', confirmPass: '' });
  };

  return (
    <StudentPortalLayout
      activeTab={dashboardTab}
      onTabChange={selectPortalTab}
      onNavigate={onNavigate}
      lockedTabs={[...(studentAccess === 'approved' ? [] : ['documents','cbt','resources']), ...(!isAdmitted ? ['attendance'] : [])]}
    >
      <div className="relative min-h-full">
      {isAuthenticated && <PushNotifications />}
      {protectedStudentTab && studentAccess !== 'approved' ? (
        <section className="fixed inset-0 z-[70] grid place-items-center overflow-hidden overscroll-none bg-[#111A43]/20 p-3 backdrop-blur-md sm:p-6" aria-labelledby="student-access-title">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none space-y-4 overflow-hidden p-4 blur-md opacity-60 sm:p-8">
            <div className="h-12 rounded-xl bg-white"/><div className="grid gap-4 md:grid-cols-3"><div className="h-36 rounded-2xl bg-white"/><div className="h-36 rounded-2xl bg-white"/><div className="h-36 rounded-2xl bg-white"/></div><div className="h-64 rounded-2xl bg-white"/>
          </div>
          <div className="pointer-events-none absolute inset-0 bg-slate-900/20 backdrop-blur-[2px]"/>
          <div role="dialog" aria-modal="true" aria-labelledby="student-access-title" className="relative z-10 max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-3xl border border-white/80 bg-white p-5 text-center shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:p-8">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111A43]/10 text-[#111A43]"><Lock size={26}/></div>
              <h2 id="student-access-title" className="mt-4 text-xl font-black text-[#111A43]">{studentAccess==='checking'?'Checking module access':!currentUser.profileCompleted?'Complete your profile':studentAccess==='error'?'Application not verified':'Submit application to access this module'}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{studentAccess==='checking'?'Please wait while we securely check your access.':!currentUser.profileCompleted?'Complete your profile before starting your programme application.':studentAccess==='error'?'Your application status could not be confirmed. Complete and submit your application for review to access this module.':'Submit your completed programme application. Access will be available once the Admissions team verifies and approves it.'}</p>
              {studentAccess==='checking' ? <div className="mx-auto mt-5 h-1.5 w-28 overflow-hidden rounded-full bg-slate-200"><div className="h-full w-1/2 animate-pulse rounded-full bg-[#C62839]"/></div> : <div className="mt-5 flex justify-center"><button type="button" onClick={()=>selectPortalTab(currentUser.profileCompleted?'applications':'profile')} className="rounded-xl bg-[#C62839] px-5 py-3 text-sm font-bold text-white">{currentUser.profileCompleted?'Complete / Submit Application':'Complete Profile'}</button></div>}
          </div>
        </section>
      ) : null}
      <div key={dashboardTab + "-" + moduleRefreshKey} className={dashboardTab === 'messages' ? "app-page-transition flex h-full min-h-0 w-full min-w-0 flex-col overflow-hidden" : "app-page-transition mx-auto w-full max-w-[1250px] min-w-0 space-y-4 sm:space-y-5"}>
        {/* Success Alert */}
        {editSuccessMsg && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>{editSuccessMsg}</span>
          </div>
        )}

        {/* Dashboard-only welcome / identity card — no duplicate on module screens. */}
        {dashboardTab === 'overview' && (
          <div className="space-y-4 sm:space-y-5">
            <section className="relative overflow-hidden rounded-[22px] border border-[#dbe5f3] bg-gradient-to-r from-[#edf3ff] via-[#f0f6ff] to-[#dbe8fa] shadow-sm">
              <div className="absolute inset-y-0 right-0 hidden w-[38%] lg:block">
                <img src="https://images.pexels.com/photos/9158364/pexels-photo-9158364.jpeg?auto=compress&cs=tinysrgb&w=2200" alt="" className="h-full w-full object-cover opacity-30"/>
              </div>
              <div className="relative flex min-h-[184px] flex-col justify-between gap-5 px-5 py-6 sm:px-7 lg:min-h-[205px] lg:flex-row lg:items-center lg:gap-8 lg:px-8">
                <div className="flex min-w-0 items-start gap-4 sm:items-center sm:gap-5">
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-[3px] border-white bg-[#14285e] text-xl font-black text-white shadow-md sm:h-24 sm:w-24">
                    {dashboardPhoto ? <img src={dashboardPhoto} alt="Student passport photograph" className="h-full w-full object-cover"/> : <span>{currentUser.biodata.firstName?.[0] || 'S'}{currentUser.biodata.surname?.[0] || ''}</span>}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[#52658b] sm:text-sm">Welcome back,</p>
                    <h1 className="mt-1 break-words text-xl font-black tracking-tight text-[#111A43] sm:text-[28px]">{currentUser.fullName}</h1>
                    <p className="mt-2 text-xs font-medium text-[#435779] sm:text-sm">{currentUser.biodata.targetExam || 'Programme not selected'}</p>
                    <span className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${isAdmitted?'bg-emerald-100 text-emerald-800':currentUser.application?'bg-amber-100 text-amber-800':'bg-white/90 text-[#244274]'}`}>
                      <span className="h-1.5 w-1.5 rounded-full bg-current"/>{dashboardApplicationStatus}
                    </span>
                  </div>
                </div>
                <button type="button" onClick={()=>selectPortalTab('profile')} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 self-start rounded-xl bg-[#C62839] px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#a51b2b] lg:self-center">View My Profile <ArrowRight size={16}/></button>
              </div>
            </section>

            <section aria-label="Student overview" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <article className="min-w-0 rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between"><span className="rounded-xl bg-[#eaf3ff] p-2.5 text-[#2456a0]"><User size={22}/></span><span className="text-xs font-semibold text-slate-500">Profile status</span></div>
                <h2 className="mt-3 text-[19px] font-black text-[#111A43]">{currentUser.profileCompleted?'Completed':'Incomplete'}</h2>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#edf1f7]"><div className={`h-full rounded-full ${currentUser.profileCompleted?'w-full bg-emerald-500':'w-0'}`}/></div>
                <button type="button" onClick={()=>selectPortalTab('profile')} className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#C62839]">View profile <ArrowRight size={15}/></button>
              </article>
              <article className="min-w-0 rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between"><span className="rounded-xl bg-[#fff1df] p-2.5 text-[#bf791d]"><FileText size={22}/></span><span className="text-xs font-semibold text-slate-500">Application status</span></div>
                <h2 className="mt-3 break-words text-[19px] font-black capitalize text-[#111A43]">{dashboardApplicationStatus}</h2>
                {(serverApplications.length>0||applicationProgress.length>0)&&<p className="mt-2 text-xs text-slate-500">{serverApplications.length+applicationProgress.filter(item=>item.status==='completed'&&!serverApplications.some(app=>app.reference_number===item.reference)).length} completed · {applicationProgress.filter(item=>item.status==='not_completed').length} not completed</p>}
                <p className="mt-2 text-xs text-slate-500">Reference: {serverApplications[0]?.reference_number||currentUser.application?.referenceNumber||'Not issued'}</p>
                <button type="button" onClick={()=>selectPortalTab('applications')} className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#C62839]">View application <ArrowRight size={15}/></button>
              </article>
              <article className="min-w-0 rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm sm:col-span-2 xl:col-span-1">
                <div className="flex items-center justify-between"><span className="rounded-xl bg-[#e9f7ec] p-2.5 text-emerald-700"><ShieldCheck size={22}/></span><span className="text-xs font-semibold text-slate-500">Account verification</span></div>
                <h2 className="mt-3 text-[19px] font-black text-[#111A43]">{currentUser.isEmailVerified?'Verified':'Pending'}</h2>
                <p className="mt-2 break-all text-xs text-slate-500">{currentUser.email}</p>
                <button type="button" onClick={()=>selectPortalTab('settings')} className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#C62839]">Account settings <ArrowRight size={15}/></button>
              </article>
            </section>

            <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(260px,1fr)]">
              <div className="min-w-0 space-y-4">
                <section className="rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><h2 className="text-[17px] font-extrabold text-[#111A43]">Application Journey</h2><p className="mt-1 text-xs text-slate-500">Track your progress step by step</p></div>
                    <button type="button" onClick={()=>selectPortalTab('applications')} className="rounded-lg bg-[#111A43] px-4 py-2 text-xs font-bold text-white">Continue</button>
                  </div>
                  <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {[
                      {label:'Account',done:true},
                      {label:'Profile',done:currentUser.profileCompleted},
                      {label:'Application',done:hasSubmittedApplication},
                      {label:'Review & Status',done:isAdmitted}
                    ].map((step,index)=><div key={step.label} className="flex min-w-0 flex-col items-center text-center">
                      <span className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${step.done?'bg-[#14a376] text-white':'bg-[#eef1f7] text-[#69738a]'}`}>{step.done?<Check size={18}/>:index+1}</span>
                      <span className="mt-3 text-xs font-bold text-[#111A43]">{step.label}</span>
                      <span className={`mt-1 text-[10px] font-semibold ${step.done?'text-emerald-700':'text-slate-500'}`}>{step.label==='Application'&&step.done?'Submitted':step.label==='Review & Status'&&hasSubmittedApplication&&!isAdmitted?'Under Review':step.done?'Completed':'Pending'}</span>
                    </div>)}
                  </div>
                </section>
                <section className="rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="text-[17px] font-extrabold text-[#111A43]">Quick Access</h2>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[
                      {label:'My Profile',tab:'profile',Icon:User,tone:'bg-[#eef3ff] text-[#3359a5]'},
                      {label:'Applications',tab:'applications',Icon:FileText,tone:'bg-[#fff1e5] text-[#ab651a]'},
                      {label:'CBT Practice',tab:'cbt',Icon:BookOpen,tone:'bg-[#f3ecff] text-[#754cb2]'},
                      {label:'Documents',tab:'documents',Icon:Download,tone:'bg-[#e9f6ee] text-[#237e52]'},
                      {label:'Attendance',tab:'attendance',Icon:Calendar,tone:'bg-[#e8f2ff] text-[#2456a0]',locked:!isAdmitted}
                    ].map(item=><button type="button" key={item.tab} onClick={()=>selectPortalTab(item.tab)} className={`relative flex min-h-[100px] min-w-0 flex-col items-center justify-center gap-2.5 rounded-xl p-3 text-center text-xs font-bold transition-transform hover:-translate-y-0.5 ${item.tone}`}>{item.locked&&<Lock size={13} className="absolute right-2 top-2"/>}<item.Icon size={24}/>{item.label}</button>)}
                  </div>
                </section>
              </div>
              <aside className="min-w-0 space-y-4">
                <section className="rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm sm:p-6">
                  <div className="flex items-center justify-between gap-3"><h2 className="text-[17px] font-extrabold text-[#111A43]">Notifications</h2><button type="button" onClick={()=>selectPortalTab('notices')} className="text-xs font-bold text-[#C62839]">View All</button></div>
                  <div className="mt-4 space-y-2">{noticesLoading?<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Loading notifications…</p>:noticesError?<p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">Could not load notifications. Please refresh to retry.</p>:dashboardNotices.length?dashboardNotices.map(item=><button type="button" key={item.key} onClick={()=>selectPortalTab('notices')} className="block w-full rounded-xl bg-slate-50 p-3 text-left"><span className="block text-sm font-semibold text-[#111A43]">{item.title}</span><span className="mt-1 block text-xs text-slate-500">{item.body}</span></button>):<p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No new notifications</p>}</div>
                </section>
                <section className="rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm sm:p-6">
                  <h2 className="text-[17px] font-extrabold text-[#111A43]">Important Dates</h2>
                  <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No official dates have been published.</div>
                </section>
              </aside>
            </div>
          </div>
        )}

        {/* =========================================================================
            TAB 2: MY PROFILE (Dedicated Photo & Particulars — NO Welcome Banner)
            ========================================================================= */}
        {dashboardTab === 'profile' && (
          <ProfileTabView
            currentUser={currentUser}
            onEditBiodata={startEditing}
            dashboardPhoto={dashboardPhoto}
          />
        )}

        {/* =========================================================================
            TAB 3: APPLICATIONS (Stages Stepper, Radial Donut, History & Deadlines)
            ========================================================================= */}
        {dashboardTab === 'applications' && (
          <ApplicationsTabView
            currentUser={currentUser}
            onNavigateTab={selectPortalTab}
            correctionOpen={correctionOpen}
            setCorrectionOpen={setCorrectionOpen}
            correctionForm={correctionForm}
            setCorrectionForm={setCorrectionForm}
            correctionBusy={correctionBusy}
            correctionMessage={correctionMessage}
            submitCorrection={submitCorrection}
            applicationHistory={applicationHistory}
            historyLoading={historyLoading}
            historyError={historyError}
          />
        )}

        {/* =========================================================================
            TAB 4: DOCUMENTS & SLIPS (Filter Tabs, Upload Zone, Guidelines)
            ========================================================================= */}
        {dashboardTab === 'documents' && studentAccess === 'approved' && (
          <DocumentsTabView
            currentUser={currentUser}
            onNavigateTab={selectPortalTab}
          />
        )}

        {/* =========================================================================
            TAB 5: CBT PRACTICE SIMULATOR (Subjects Grid, Active Practice Timer, Palette)
            ========================================================================= */}
        {dashboardTab === 'cbt' && (
          <CbtTabView
            currentUser={currentUser}
            onNavigateTab={selectPortalTab}
          />
        )}

        {/* =========================================================================
            TAB 6: LEARNING RESOURCES (Search, Featured Masterclasses, Subject Grid)
            ========================================================================= */}
        {dashboardTab === 'resources' && (
          <LearningResourcesTabView
            currentUser={currentUser}
            onNavigateTab={selectPortalTab}
          />
        )}

        {dashboardTab === 'notifications' && <StudentNotifications />}

        {dashboardTab === 'attendance' && (isAdmitted ? <AttendanceTabView /> : <section className="mx-auto max-w-2xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#111A43]/10 text-[#111A43]"><Lock size={26}/></div><h2 className="mt-4 text-xl font-black text-[#111A43]">Attendance is locked</h2><p className="mt-2 text-sm leading-6 text-slate-600">Complete and submit your programme application. Attendance becomes available once your application is approved by Admissions.</p><button type="button" onClick={()=>selectPortalTab('applications')} className="mt-5 rounded-xl bg-[#C62839] px-5 py-3 text-sm font-bold text-white">View my application</button></section>)}

        {/* =========================================================================
            TAB 7: NOTICE BOARD (Category Pills, Pinned Cards, Feed & Important Dates)
            ========================================================================= */}
        {dashboardTab === 'notices' && (
          <NoticeBoardTabView
            currentUser={currentUser}
            onNavigateTab={selectPortalTab}
          />
        )}

        {/* =========================================================================
            TAB 8: MESSAGES (Two-Column Chat, Department Threads, Active Composer)
            ========================================================================= */}
        {dashboardTab === 'messages' && (
          <StudentSupportChat />
        )}

        {/* =========================================================================
            TAB 9: PAYMENTS (4 Metric Cards, Subtabs, Approved Accounts & Upload Evidence)
            ========================================================================= */}

        {dashboardTab === 'payments' && (
          <PaymentsTabView
            currentUser={currentUser}
            onNavigateTab={selectPortalTab}
          />
        )}

        {/* =========================================================================
            TAB 10: SETTINGS (2x3 Grid, Password Form, Toggles, Quick Actions)
            ========================================================================= */}
        {dashboardTab === 'settings' && (
          <SettingsTabView
            currentUser={currentUser}
            onNavigateTab={selectPortalTab}
            onSignOut={() => {
              logout();
              onNavigate('/student/login');
            }}
          />
        )}
      </div>

      {/* =========================================================================
      {/* =========================================================================
          COMPREHENSIVE STUDENT BIODATA FORM MODAL
          ========================================================================= */}
      {isEditingBiodata && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full p-4 sm:p-8 my-auto max-h-[95vh] overflow-y-auto">
            <StudentBiodataForm
              onCancel={() => setIsEditingBiodata(false)}
              onSuccess={() => {
                setIsEditingBiodata(false);
                notifyPortal('success','Your biodata was saved successfully.');
                setTimeout(() => setEditSuccessMsg(null), 4000);
              }}
            />
          </div>
        </div>
      )}
      </div>
    </StudentPortalLayout>
  );
}
