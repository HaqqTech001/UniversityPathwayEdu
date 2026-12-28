import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  FileQuestion,
  Lock,
  Plus,
  Radio,
  Search,
  Send,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Users,
  X
} from 'lucide-react';

type SectionTab =
  | 'Overview'
  | 'Question Bank'
  | 'Examinations'
  | 'Candidates'
  | 'Results & Analytics'
  | 'CBT Settings'
  | 'Live Monitoring Desk';

type Exam = {
  id: string;
  subject_id: string;
  title: string;
  duration_minutes: number;
  status: 'draft' | 'published' | 'closed';
  created_at: string;
  created_by?: string;
  opens_at?: string | null;
  closes_at?: string | null;
  restricted?: boolean;
  question_source?: 'institutional' | 'external_provider';
  results_published_at?: string | null;
  correction_release_mode?: 'after_close' | 'scheduled' | 'manual';
  corrections_release_at?: string | null;
  corrections_released_at?: string | null;
};

type Question = {
  id: string;
  subject_id: string;
  prompt: string;
  options?: { A: string; B: string; C: string; D: string };
  correct_option?: 'A' | 'B' | 'C' | 'D';
  explanation?: string;
  solution_steps?: string;
  topic?: string;
  subtopic?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  exam_type?: string;
  exam_year?: number | null;
  question_type?: string;
  source_name?: string;
  source_reference?: string;
  source_license?: string;
  status: 'draft' | 'published';
  created_at: string;
};

const getAuditFieldLabel = (key: string) => ({
  prompt: 'Question prompt', options: 'Answer options', correct_option: 'Correct answer',
  explanation: 'Explanation', solution_steps: 'Worked solution', topic: 'Topic',
  subtopic: 'Subtopic', difficulty: 'Difficulty', exam_type: 'Exam type',
  exam_year: 'Exam year', source_name: 'Source', source_reference: 'Source reference',
  source_license: 'Permission / licence', status: 'Publication status',
  subject_id: 'Subject', question_type: 'Question type'
}[key] || key.replace(/_/g, ' ').replace(/^./, value => value.toUpperCase()));

const formatAuditValue = (value: any): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
};

const getAuditChanges = (entry: any) => {
  const before = entry.before_data || {};
  const after = entry.after_data || {};
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
    .filter(key => !['id', 'created_at', 'updated_at', 'author_account_id'].includes(key));
  return keys.filter(key => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null))
    .map(key => ({ key, label: getAuditFieldLabel(key), before: formatAuditValue(before[key]), after: formatAuditValue(after[key]) }));
};

const getQuestionReview = (question: Question) => {
  const issues: string[] = [];
  if (!question.prompt || question.prompt.trim().length < 10) issues.push('Question prompt is missing or too short');
  if (!['A','B','C','D'].every(key => typeof question.options?.[key as 'A'|'B'|'C'|'D'] === 'string' && question.options[key as 'A'|'B'|'C'|'D'].trim())) issues.push('All four answer options are required');
  if (!['A','B','C','D'].includes(question.correct_option || '')) issues.push('Correct answer is not confirmed');
  if (!question.topic?.trim()) issues.push('Topic is missing');
  if (!question.explanation?.trim() && !question.solution_steps?.trim()) issues.push('Add an explanation or worked solution');
  return { ready: issues.length === 0, issues };
};

type Subject = {
  id: string;
  name: string;
  code: string | null;
  programme_id?: string;
  programme_name?: string;
};

type Attempt = {
  id: string;
  student_account_id: string;
  student_name?: string | null;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  score: number | null;
  total_questions: number | null;
  status?: 'expired' | 'submitted' | 'time-expired' | 'in-progress';
  last_heartbeat_at?: string | null;
  last_saved_at?: string | null;
  connection_state?: 'Finished' | 'Awaiting signal' | 'Connected' | 'No recent signal';
  remaining_seconds?: number;
  tab_focus_lost_count?: number | null;
  current_question_index?: number | null;
  camera_status?: 'not_requested' | 'requested' | 'active' | 'stopped' | 'denied' | 'unsupported';
  screen_share_status?: 'not_requested' | 'requested' | 'active' | 'stopped' | 'denied' | 'unsupported';
  camera_consent_at?: string | null;
  screen_share_consent_at?: string | null;
  media_status_updated_at?: string | null;
};

type ResultRecord = {
  student_account_id: string;
  student_name?: string | null;
  score: number | null;
  total_questions: number | null;
  submitted_at: string | null;
};

type CandidateStudent = {
  id: string;
  full_name: string;
};

type SectionState<T> = {
  data: T;
  loading: boolean;
  error: string | null;
  statusCode?: number | null;
};

const notify = (message: string, kind: 'success' | 'error' | 'info' = 'info') =>
  window.dispatchEvent(new CustomEvent('upec-admin-toast', { detail: { message, kind } }));

const base = (import.meta.env.VITE_API_URL || `${window.location.protocol}//${window.location.hostname}:5000`).replace(/\/$/, '');

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

async function api(path: string, init: RequestInit = {}) {
  const token = sessionStorage.getItem('upec_admin_session');
  if (!token) throw new ApiError('Staff authentication token required. Please sign in to the staff portal.', 401);
  const response = await fetch(base + path, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(init.body ? { 'Content-Type': 'application/json' } : {})
    }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(data.error || `Server request failed with status ${response.status}`, response.status);
  }
  return data;
}


const parseQuestionCsv = (input: string) => {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"' && quoted && input[i + 1] === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) {
      if (ch === '\r' && input[i + 1] === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(value => value !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error('The CSV contains an unclosed quotation mark.');
  row.push(cell.trim());
  if (row.some(value => value !== '')) rows.push(row);
  if (rows.length < 2) throw new Error('Choose a CSV with a header and at least one question.');
  const headers = rows[0].map(value => value.toLowerCase().replace(/[\s_-]+/g, ''));
  const required = ['prompt','optiona','optionb','optionc','optiond','correctoption'];
  const missing = required.filter(header => !headers.includes(header));
  if (missing.length) throw new Error('Missing required CSV columns: ' + missing.join(', '));
  if (new Set(headers).size !== headers.length) throw new Error('The CSV contains duplicate column headings.');
  return rows.slice(1).map((values, index) => {
    if (values.length !== headers.length) throw new Error('CSV row ' + (index + 2) + ' has ' + values.length + ' values; expected ' + headers.length + '.');
    return Object.fromEntries(headers.map((header, column) => [header, values[column] || '']));
  });
};

const SETTINGS_STORAGE_KEY = 'upec_cbt_station_settings';

export default function AdminCbtPage() {
  const [activeSection, setActiveSection] = useState<SectionTab>('Overview');
  const [refreshVersion, setRefreshVersion] = useState(0);
  useEffect(() => { const refresh=()=>setRefreshVersion(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh); }, []);
  const [isMobileActionsOpen, setIsMobileActionsOpen] = useState(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [isMobileSectionPickerOpen, setIsMobileSectionPickerOpen] = useState(false);
  const mobileSectionItems = [
    { tab: 'Overview' as SectionTab, label: 'Overview', description: 'Workspace summary and key activity', icon: Award },
    { tab: 'Question Bank' as SectionTab, label: 'Question Bank', description: 'Create, review and organise questions', icon: FileQuestion },
    { tab: 'Examinations' as SectionTab, label: 'Examinations', description: 'Build exams, schedules and access rules', icon: ClipboardList },
    { tab: 'Candidates' as SectionTab, label: 'Candidates', description: 'Candidate records and eligibility', icon: Users },
    { tab: 'Results & Analytics' as SectionTab, label: 'Results & Analytics', description: 'Scores, attempts and performance reports', icon: Award },
    { tab: 'CBT Settings' as SectionTab, label: 'CBT Settings', description: 'Local examination station preferences', icon: Settings },
    { tab: 'Live Monitoring Desk' as SectionTab, label: 'Live Monitoring Desk', description: 'Watch active examination sessions', icon: Radio }
  ];

  // Granular Section-Level Data & Error States (preserving successful sections when others fail)
  const [examsState, setExamsState] = useState<SectionState<Exam[]>>({ data: [], loading: true, error: null });
  const [questionsState, setQuestionsState] = useState<SectionState<Question[]>>({ data: [], loading: true, error: null });
  const [subjectsState, setSubjectsState] = useState<SectionState<Subject[]>>({ data: [], loading: true, error: null });
  const [resultsState, setResultsState] = useState<SectionState<{ title: string; results: ResultRecord[] } | null>>({
    data: null,
    loading: false,
    error: null
  });
  const [attemptsState, setAttemptsState] = useState<SectionState<Attempt[]>>({ data: [], loading: false, error: null });
  const resultsRequestRef = useRef(0);
  const attemptsRequestRef = useRef(0);
  const fetchErrorToastRef = useRef<Map<string, number>>(new Map());
  const notifyFetchError = (key: string, message: string) => {
    const now = Date.now();
    if (now - (fetchErrorToastRef.current.get(key) || 0) < 120000) return;
    fetchErrorToastRef.current.set(key, now);
    notify(message, 'error');
  };

  // Filtering & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Selected Exam Targets
  const [selectedExamForResults, setSelectedExamForResults] = useState<string>('');
  const [monitoringExamId, setMonitoringExamId] = useState<string>('');
  const [selectedMonitoringAttemptId, setSelectedMonitoringAttemptId] = useState('');
  const [monitoringEvents, setMonitoringEvents] = useState<Array<{id:string;event_type:string;event_data:Record<string,unknown>;occurred_at:string}>>([]);
  const [monitoringEventsLoading, setMonitoringEventsLoading] = useState(false);
  const [liveMediaAttemptId,setLiveMediaAttemptId]=useState('');
  const [liveMediaState,setLiveMediaState]=useState<'idle'|'connecting'|'connected'|'failed'>('idle');
  const [liveMediaStream,setLiveMediaStream]=useState<MediaStream|null>(null);
  const liveMediaVideoRef=useRef<HTMLVideoElement|null>(null);
  const liveMediaPeerRef=useRef<RTCPeerConnection|null>(null);
  const liveMediaPollRef=useRef<number|null>(null);
  const liveMediaCursorRef=useRef('');
  const liveMediaBusyRef=useRef(false);
  const liveMediaAttemptRef=useRef('');


  const stopLiveMedia = async (notifyStudent=false) => {
    const attemptId=liveMediaAttemptRef.current;
    if(liveMediaPollRef.current!==null){window.clearInterval(liveMediaPollRef.current);liveMediaPollRef.current=null;}
    const pc=liveMediaPeerRef.current;liveMediaPeerRef.current=null;
    if(pc){try{pc.ontrack=null;pc.onicecandidate=null;pc.close();}catch{}}
    if(notifyStudent&&attemptId&&monitoringExamId){try{await api('/api/staff/academic/assessments/'+encodeURIComponent(monitoringExamId)+'/attempts/'+encodeURIComponent(attemptId)+'/media-signals',{method:'POST',body:JSON.stringify({messageType:'hangup',payload:{reason:'supervisor_ended'}})});}catch{}}
    liveMediaAttemptRef.current='';liveMediaCursorRef.current='';liveMediaBusyRef.current=false;
    setLiveMediaAttemptId('');setLiveMediaStream(null);setLiveMediaState('idle');
  };
  const startLiveMedia = async (attempt: Attempt) => {
    if(liveMediaAttemptRef.current===attempt.id)return;
    await stopLiveMedia(false);
    liveMediaAttemptRef.current=attempt.id;setLiveMediaAttemptId(attempt.id);setLiveMediaState('connecting');
    if(!window.isSecureContext||!window.RTCPeerConnection){setLiveMediaState('failed');notify('Live video is not supported by this browser or secure connection.','error');return;}
    const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}]});
    liveMediaPeerRef.current=pc;const remote=new MediaStream();setLiveMediaStream(remote);
    pc.ontrack=event=>{if(event.track&&!remote.getTracks().some(track=>track.id===event.track.id))remote.addTrack(event.track);setLiveMediaState('connected');};
    pc.onicecandidate=event=>{if(event.candidate)void api('/api/staff/academic/assessments/'+encodeURIComponent(monitoringExamId)+'/attempts/'+encodeURIComponent(attempt.id)+'/media-signals',{method:'POST',body:JSON.stringify({messageType:'ice-candidate',payload:{candidate:event.candidate.toJSON()}})}).catch(()=>notify('A live connection signal could not be sent.','error'));};
    pc.onconnectionstatechange=()=>{if(pc.connectionState==='connected')setLiveMediaState('connected');else if(['failed','disconnected','closed'].includes(pc.connectionState))setLiveMediaState('failed');};
    let after='';
    liveMediaPollRef.current=window.setInterval(async()=>{
      if(liveMediaBusyRef.current||liveMediaPeerRef.current!==pc)return;
      liveMediaBusyRef.current=true;
      try{
        const result=await api('/api/staff/academic/assessments/'+encodeURIComponent(monitoringExamId)+'/attempts/'+encodeURIComponent(attempt.id)+'/media-signals'+(after?'?after='+encodeURIComponent(after):''));
        for(const signal of result.signals||[]){
          after=signal.created_at;
          if(signal.message_type==='offer'&&pc.signalingState==='stable'&&typeof signal.payload.sdp==='string'){
            await pc.setRemoteDescription({type:'offer',sdp:signal.payload.sdp});
            const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
            await api('/api/staff/academic/assessments/'+encodeURIComponent(monitoringExamId)+'/attempts/'+encodeURIComponent(attempt.id)+'/media-signals',{method:'POST',body:JSON.stringify({messageType:'answer',payload:{type:pc.localDescription?.type,sdp:pc.localDescription?.sdp}})});
          }else if(signal.message_type==='ice-candidate'&&signal.payload.candidate){try{await pc.addIceCandidate(signal.payload.candidate as RTCIceCandidateInit);}catch{}}
          else if(signal.message_type==='hangup'){await stopLiveMedia(false);return;}
        }
        if(result.ended){await stopLiveMedia(false);return;}
      }catch{}finally{liveMediaBusyRef.current=false;}
    },1200);
  };
  useEffect(()=>{if(liveMediaVideoRef.current&&liveMediaStream)liveMediaVideoRef.current.srcObject=liveMediaStream;},[liveMediaStream]);
  useEffect(()=>()=>{if(liveMediaPollRef.current!==null)window.clearInterval(liveMediaPollRef.current);liveMediaPeerRef.current?.close();},[]);
  const loadMonitoringEvents = async (attemptId: string) => {
    setSelectedMonitoringAttemptId(attemptId);
    setMonitoringEvents([]);
    setMonitoringEventsLoading(true);
    try {
      const response = await api('/api/staff/academic/assessments/' + encodeURIComponent(monitoringExamId) + '/attempts/' + encodeURIComponent(attemptId) + '/events');
      setMonitoringEvents(Array.isArray(response.events) ? response.events : []);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to load candidate activity.', 'error');
    } finally {
      setMonitoringEventsLoading(false);
    }
  };

  // Modals & Action Forms
  const [isCreatingQuestion, setIsCreatingQuestion] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [bulkCsv, setBulkCsv] = useState('');
  const [isPdfExtractOpen, setIsPdfExtractOpen] = useState(false);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfSubjectId, setPdfSubjectId] = useState('');
  const [pdfExamType, setPdfExamType] = useState('JAMB');
  const [pdfExamYear, setPdfExamYear] = useState('');
  const [pdfSourceReference, setPdfSourceReference] = useState('');
  const [pdfSourceLicense, setPdfSourceLicense] = useState('');
  const [pdfCandidates, setPdfCandidates] = useState<any[]>([]);
  const [pdfExtracting, setPdfExtracting] = useState(false);
  const [isProviderImportOpen, setIsProviderImportOpen] = useState(false);
  const [providerName, setProviderName] = useState('auto');
  const [providerExam, setProviderExam] = useState('utme');
  const [providerSubject, setProviderSubject] = useState('mathematics');
  const [providerYear, setProviderYear] = useState('2024');
  const [providerTargetSubject, setProviderTargetSubject] = useState('');
  const [providerPreview, setProviderPreview] = useState<any[]>([]);
  const [providerSelected, setProviderSelected] = useState<number[]>([]);
  const [providerLoading, setProviderLoading] = useState(false);

  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [questionHistoryTarget, setQuestionHistoryTarget] = useState<Question | null>(null);
  const [questionHistory, setQuestionHistory] = useState<any[]>([]);
  const [questionHistoryLoading, setQuestionHistoryLoading] = useState(false);
  const [questionHistoryError, setQuestionHistoryError] = useState('');
  const [questionForm, setQuestionForm] = useState({
    subjectId: '',
    prompt: '',
    optionA: '',
    optionB: '',
    optionC: '',
    optionD: '',
    correctOption: 'A' as 'A' | 'B' | 'C' | 'D',
    explanation: '',
    solutionSteps: '', topic: '', subtopic: '', difficulty: 'medium', examType: '', examYear: '', questionType: 'single_choice',
    sourceName: '', sourceReference: '', sourceLicense: ''
  });

  const [isCreatingExam, setIsCreatingExam] = useState(false);
  const [isExternalExamOpen,setIsExternalExamOpen]=useState(false);
  const [externalExamForm,setExternalExamForm]=useState({title:'',examType:'utme',durationMinutes:120,opensAt:'',closesAt:'',interruptionGraceSeconds:0,shuffleQuestions:true,shuffleOptions:true,subjects:[{subjectId:'',subject:'english',year:2025,questionCount:40}] as Array<{subjectId:string;subject:string;year:number;questionCount:number}>});
  const [externalPapers,setExternalPapers]=useState<any[]>([]);
  const [externalPapersLoading,setExternalPapersLoading]=useState(false);
  const [examForm, setExamForm] = useState({
    title: '',
    subjectId: '',
    durationMinutes: 60,
    questionIds: [] as string[],
    shuffleQuestions: false,
    shuffleOptions: false,
    hideScoreUntilClosed: false
  });

  const [isSchedulingExam, setIsSchedulingExam] = useState<Exam | null>(null);
  const [scheduleForm, setScheduleForm] = useState({ opensAt: '', closesAt: '' });
  const [correctionPolicyExam, setCorrectionPolicyExam] = useState<Exam | null>(null);
  const [correctionMode, setCorrectionMode] = useState<'after_close' | 'scheduled' | 'manual'>('after_close');
  const [correctionReleaseAt, setCorrectionReleaseAt] = useState('');

  const [isEligibilityModal, setIsEligibilityModal] = useState<Exam | null>(null);
  const [restrictedMode, setRestrictedMode] = useState(false);
  const [eligibleStudents, setEligibleStudents] = useState<string[]>([]);
  const [studentSearchInput, setStudentSearchInput] = useState('');
  const [searchedStudents, setSearchedStudents] = useState<CandidateStudent[]>([]);
  const [searchingStudents, setSearchingStudents] = useState(false);
  const [studentSearchError, setStudentSearchError] = useState('');

  const [isNotifyingGuardians, setIsNotifyingGuardians] = useState<Exam | null>(null);
  const [notificationMode, setNotificationMode] = useState<'schedule' | 'attendance' | 'performance'>('schedule');
  const [sendingNotification, setSendingNotification] = useState(false);

  // These preferences are local to this browser; they are not server-enforced exam settings.
  type StationSettings = {
    defaultPassMark: number;
    defaultDurationMinutes: number;
  };

  const [stationSettings, setStationSettings] = useState<StationSettings>(() => {
    try {
      const stored = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (stored) return JSON.parse(stored) as StationSettings;
    } catch {
      // fallback
    }
    return {
      defaultPassMark: 50,
      defaultDurationMinutes: 60,
    };
  });
  const [savingAction, setSavingAction] = useState(false);

  // Independent Data Fetchers
  const fetchAssessments = async () => {
    setExamsState(prev => ({ ...prev, loading: true, error: null }));
    try {
      const res = await api('/api/staff/academic/assessments');
      fetchErrorToastRef.current.delete('assessments');
      setExamsState({ data: res.assessments || [], loading: false, error: null, statusCode: 200 });
      if (res.assessments?.length) {
        setSelectedExamForResults(prev => prev || res.assessments[0].id);
        setMonitoringExamId(prev => prev || res.assessments[0].id);
      }
    } catch (err: any) {
      const message = err.message || 'Failed to fetch assessments.';
      notifyFetchError('assessments', message);
      setExamsState(prev => ({ ...prev, loading: false, error: message, statusCode: err.status || 500 }));
    }
  };

  const fetchQuestions = async () => {
    setQuestionsState(prev => ({ ...prev, loading: true, error: null }));
    try {
      const pageSize = 200;
      let offset = 0;
      let total = 0;
      const allQuestions: Question[] = [];
      do {
        const res = await api('/api/staff/academic/questions?limit=' + pageSize + '&offset=' + offset);
        const page = Array.isArray(res.questions) ? res.questions as Question[] : [];
        allQuestions.push(...page);
        total = Number(res.total ?? allQuestions.length);
        offset += page.length;
        if (!page.length || allQuestions.length >= total) break;
      } while (offset < total);
      fetchErrorToastRef.current.delete('questions');
      setQuestionsState({ data: allQuestions, loading: false, error: null, statusCode: 200 });
    } catch (err: any) {
      const message = err.message || 'Failed to fetch questions.';
      notifyFetchError('questions', message);
      setQuestionsState(prev => ({ ...prev, loading: false, error: message, statusCode: err.status || 500 }));
    }
  };

  const fetchCatalogue = async () => {
    setSubjectsState(prev => ({ ...prev, loading: true, error: null }));
    try {
      const res = await api('/api/staff/academic/catalogue');
      fetchErrorToastRef.current.delete('catalogue');
      const programmeNames = new Map((res.programmes || []).map((programme: any) => [programme.id, programme.name]));
      const catalogueSubjects = (res.subjects || []).filter((subject: Subject) => subject.active !== false).map((subject: Subject) => ({
        ...subject,
        programme_name: programmeNames.get(subject.programme_id || '') || ''
      }));
      setSubjectsState({ data: catalogueSubjects, loading: false, error: null, statusCode: 200 });
    } catch (err: any) {
      const message = err.message || 'Failed to fetch subject catalogue.';
      notifyFetchError('catalogue', message);
      setSubjectsState(prev => ({ ...prev, loading: false, error: message, statusCode: err.status || 500 }));
    }
  };

  // Initial Data Load
  useEffect(() => {
    void fetchAssessments();
    void fetchQuestions();
    void fetchCatalogue();
  }, [refreshVersion]);

  // Fetch Results for Selected Examination
  const fetchResults = async (examId: string) => {
    if (!examId) return;
    const requestId = ++resultsRequestRef.current;
    setResultsState(prev => ({ ...prev, loading: true, error: null }));
    try {
      const res = await api(`/api/staff/academic/assessments/${examId}/results`);
      if (requestId !== resultsRequestRef.current) return;
      fetchErrorToastRef.current.delete('results');
      setResultsState({ data: res, loading: false, error: null, statusCode: 200 });
    } catch (err: any) {
      if (requestId !== resultsRequestRef.current) return;
      const message = err.status === 403
        ? 'Access Denied: As an academic teacher, you may only view examination results for assessments you authored.'
        : err.message || 'Failed to fetch examination results.';
      notifyFetchError('results', message);
      setResultsState({ data: null, loading: false, error: message, statusCode: err.status || 500 });
    }
  };

  useEffect(() => {
    if (activeSection !== 'Results & Analytics') return;
    if (!selectedExamForResults) {
      resultsRequestRef.current += 1;
      setResultsState({ data: null, loading: false, error: null });
      return;
    }
    // Never leave the previous examination's scores visible while the new
    // examination's result request is in flight.
    setResultsState({ data: null, loading: true, error: null });
    void fetchResults(selectedExamForResults);
  }, [selectedExamForResults, activeSection, refreshVersion]);

  // Keep the results view current while staff are monitoring a recently closed exam.
  useEffect(() => {
    if (!selectedExamForResults || activeSection !== 'Results & Analytics') return;
    const refreshInterval = window.setInterval(() => {
      void fetchResults(selectedExamForResults);
    }, 30000);
    return () => window.clearInterval(refreshInterval);
  }, [selectedExamForResults, activeSection]);

  // Fetch Attempts for Live Monitoring Desk (Strictly using /assessments/:id/attempts)
  const fetchLiveAttempts = async (examId: string) => {
    if (!examId) return;
    const requestId = ++attemptsRequestRef.current;
    setAttemptsState(prev => ({ ...prev, loading: true, error: null }));
    try {
      const res = await api(`/api/staff/academic/assessments/${examId}/attempts`);
      if (requestId !== attemptsRequestRef.current) return;
      fetchErrorToastRef.current.delete('attempts');
      setAttemptsState({ data: res.attempts || [], loading: false, error: null, statusCode: 200 });
    } catch (err: any) {
      if (requestId !== attemptsRequestRef.current) return;
      const message = err.status === 403
        ? 'Access Denied: As an academic teacher, you may only monitor assessments you authored.'
        : err.message || 'Failed to query active candidate sessions from server.';
      notifyFetchError('attempts', message);
      setAttemptsState({ data: [], loading: false, error: message, statusCode: err.status || 500 });
    }
  };

  useEffect(() => {
    if (activeSection !== 'Live Monitoring Desk') return;
    if (!monitoringExamId) {
      attemptsRequestRef.current += 1;
      setAttemptsState({ data: [], loading: false, error: null });
      return;
    }
    // Clear the prior examination's sessions immediately on selection change.
    setAttemptsState({ data: [], loading: true, error: null });
    void fetchLiveAttempts(monitoringExamId);
    const refreshInterval = window.setInterval(() => {
      void fetchLiveAttempts(monitoringExamId);
    }, 10000);
    return () => window.clearInterval(refreshInterval);
  }, [monitoringExamId, activeSection, refreshVersion]);

  // Student Search for Eligibility. Preserve API errors instead of presenting
  // a failed request as a successful search with zero matching candidates.
  useEffect(() => {
    const query = studentSearchInput.trim();
    if (query.length < 2) {
      setSearchedStudents([]);
      setStudentSearchError('');
      setSearchingStudents(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingStudents(true);
      setStudentSearchError('');
      try {
        const data = await api(`/api/staff/academic/students/search?q=${encodeURIComponent(query)}`);
        if (!cancelled) setSearchedStudents(data.students || []);
      } catch (err: any) {
        if (!cancelled) {
          setSearchedStudents([]);
          const message = err.message || 'Candidate search failed. Retry the search.';
          setStudentSearchError(message);
          notifyFetchError('student-search', message);
        }
      } finally {
        if (!cancelled) setSearchingStudents(false);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [studentSearchInput]);

  // Create Question
  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionForm.subjectId || !questionForm.prompt.trim()) {
      notify('Please select a subject and enter a question prompt.', 'error');
      return;
    }
    setSavingAction(true);
    try {
      await api(editingQuestion ? `/api/staff/academic/questions/${editingQuestion.id}` : '/api/staff/academic/questions', {
        method: editingQuestion ? 'PATCH' : 'POST',
        body: JSON.stringify({
          subjectId: questionForm.subjectId,
          prompt: questionForm.prompt.trim(),
          options: {
            A: questionForm.optionA.trim(),
            B: questionForm.optionB.trim(),
            C: questionForm.optionC.trim(),
            D: questionForm.optionD.trim()
          },
          correctOption: questionForm.correctOption,
          explanation: questionForm.explanation.trim(),
          solutionSteps: questionForm.solutionSteps.trim(), topic: questionForm.topic.trim(), subtopic: questionForm.subtopic.trim(),
          difficulty: questionForm.difficulty, examType: questionForm.examType.trim(), examYear: questionForm.examYear || null,
          questionType: questionForm.questionType,
          sourceName: questionForm.sourceName.trim(), sourceReference: questionForm.sourceReference.trim(), sourceLicense: questionForm.sourceLicense.trim()
        })
      });
      notify(editingQuestion ? 'Question changes saved.' : 'Question added to Question Bank in draft status.', 'success');
      setEditingQuestion(null);
      setIsCreatingQuestion(false);
      setQuestionForm({
        subjectId: '',
        prompt: '',
        optionA: '',
        optionB: '',
        optionC: '',
        optionD: '',
        correctOption: 'A',
        explanation: '', solutionSteps: '', topic: '', subtopic: '', difficulty: 'medium', examType: '', examYear: '', questionType: 'single_choice',
        sourceName: '', sourceReference: '', sourceLicense: ''
      });
      void fetchQuestions();
    } catch (err: any) {
      notify(err.message || 'Failed to create question.', 'error');
    } finally {
      setSavingAction(false);
    }
  };


  const updatePdfCandidate = (index: number, field: string, value: any) => {
    setPdfCandidates(current => current.map((question, i) => i === index ? { ...question, [field]: value } : question));
  };

  const extractPdfQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) { notify('Choose a PDF or DOCX question paper first.', 'error'); return; }
    const subjectId = pdfSubjectId || (selectedSubjectFilter !== 'all' ? selectedSubjectFilter : '');
    if (!subjectId) { notify('Choose the subject these questions belong to.', 'error'); return; }
    if (pdfFile.size > 12 * 1024 * 1024) { notify('Document must be 12 MB or smaller.', 'error'); return; }
    setPdfExtracting(true);
    setPdfCandidates([]);
    try {
      const token = sessionStorage.getItem('upec_admin_session');
      if (!token) throw new Error('Staff authentication token required. Please sign in again.');
      const params = new URLSearchParams({ subjectId, examType: pdfExamType, examYear: pdfExamYear });
      const response = await fetch(base + '/api/staff/academic/questions/extract-pdf?' + params.toString(), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': pdfFile.name.toLowerCase().endsWith('.docx') ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' : 'application/pdf' },
        body: pdfFile
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new ApiError(data.error || 'Document extraction failed.', response.status);
      setPdfCandidates((data.questions || []).map((q: any) => ({ ...q, sourceName: pdfFile.name, sourceReference: pdfSourceReference.trim() || pdfFile.name, sourceLicense: pdfSourceLicense.trim() })));
      if (Array.isArray(data.warnings) && data.warnings.length) {
        notify(data.warnings.join(' '), 'info');
      }
      if (data.truncated) {
        notify('The extraction reached its 300-question review limit. Split the document to extract the remaining questions.', 'info');
      } else {
        notify('Extracted ' + (data.extracted || 0) + ' question candidates. Review every answer before importing.', 'success');
      }
    } catch (err: any) {
      notify(err.message || 'Could not extract questions from this document.', 'error');
    } finally { setPdfExtracting(false); }
  };

  const importReviewedPdfQuestions = async () => {
    const subjectId = pdfSubjectId || (selectedSubjectFilter !== 'all' ? selectedSubjectFilter : '');
    const ready = pdfCandidates.filter(q => ['A','B','C','D'].includes(q.correctOption));
    if (!ready.length) { notify('Confirm the correct answer for at least one question before importing.', 'error'); return; }
    if (ready.length !== pdfCandidates.length) { notify('Some questions still need an answer confirmed. Resolve them or remove them before importing.', 'error'); return; }
    if (ready.some(q => String(q.reviewNotes || '').trim())) { notify('Resolve or explicitly clear every review note after checking the original document.', 'error'); return; }
    setSavingAction(true);
    try {
      const result = await api('/api/staff/academic/questions/bulk', {
        method: 'POST',
        body: JSON.stringify({ questions: ready.map(q => ({
          subjectId, prompt: q.diagramDescription ? q.prompt + '\n\nDiagram: ' + q.diagramDescription : q.prompt, options: q.options, correctOption: q.correctOption,
          explanation: q.explanation, solutionSteps: q.solutionSteps, topic: q.topic,
          subtopic: q.subtopic, difficulty: q.difficulty || 'medium', examType: q.examType || pdfExamType,
          examYear: q.examYear || (pdfExamYear ? Number(pdfExamYear) : null), questionType: 'single_choice',
          sourceName: q.sourceName || pdfFile?.name || 'Document upload', sourceReference: q.sourceReference || pdfFile?.name || '',
          sourceLicense: q.sourceLicense || ''
        })) })
      });
      notify('Imported ' + result.imported + ' reviewed questions as drafts. ' + (result.rejected?.length || 0) + ' were rejected.', result.rejected?.length ? 'info' : 'success');
      setPdfCandidates([]);
      setPdfFile(null);
      setIsPdfExtractOpen(false);
      void fetchQuestions();
    } catch (err: any) {
      notify(err.message || 'Could not import reviewed questions.', 'error');
    } finally { setSavingAction(false); }
  };

  const handleBulkQuestionImport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const records = parseQuestionCsv(bulkCsv);
      const questions = records.map(row => ({
        subjectId: row.subjectid || (selectedSubjectFilter !== 'all' ? selectedSubjectFilter : ''),
        prompt: row.prompt,
        options: { A: row.optiona, B: row.optionb, C: row.optionc, D: row.optiond },
        correctOption: (row.correctoption || '').toUpperCase(),
        explanation: row.explanation,
        questionType: row.questiontype || 'single_choice',
        topic: row.topic,
        subtopic: row.subtopic,
        difficulty: row.difficulty || 'medium',
        examType: row.examtype,
        examYear: row.examyear || null,
        solutionSteps: row.solutionsteps,
        sourceName: row.sourcename,
        sourceReference: row.sourcereference,
        sourceLicense: row.sourcelicense
      }));
      setSavingAction(true);
      const result = await api('/api/staff/academic/questions/bulk', {
        method: 'POST', body: JSON.stringify({ questions })
      });
      notify(`Imported ${result.imported} questions; ${result.rejected?.length || 0} rows need correction.`, result.rejected?.length ? 'info' : 'success');
      setBulkCsv('');
      setIsBulkImportOpen(false);
      void fetchQuestions();
    } catch (err: any) {
      notify(err.message || 'Bulk import failed.', 'error');
    } finally { setSavingAction(false); }
  };


  const fetchProviderPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setProviderLoading(true);
    setProviderPreview([]);
    setProviderSelected([]);
    try {
      const params = new URLSearchParams({
        provider: providerName, exam: providerExam, subject: providerSubject.trim().toLowerCase().replace(/\s+/g, '-'),
        year: providerYear, limit: '30'
      });
      const result = await api(`/api/staff/academic/provider-questions?${params.toString()}`);
      setProviderPreview(result.questions || []);
      setProviderSelected((result.questions || []).map((_: any, index: number) => index));
      notify(`Found ${result.importable || 0} importable questions from ${result.provider}.`, 'success');
    } catch (err: any) {
      notify(err.message || 'Could not retrieve provider questions.', 'error');
    } finally { setProviderLoading(false); }
  };

  const importProviderSelection = async () => {
    if (!providerTargetSubject) { notify('Select the UPEC subject these questions belong to.', 'error'); return; }
    const selected = providerSelected.map(index => providerPreview[index]).filter(Boolean);
    if (!selected.length) { notify('Select at least one question to import.', 'error'); return; }
    setProviderLoading(true);
    try {
      const questions = selected.map(q => ({
        subjectId: providerTargetSubject, prompt: q.prompt, options: q.options,
        correctOption: q.correctOption, explanation: q.explanation,
        solutionSteps: q.solutionSteps, questionType: 'single_choice',
        difficulty: 'medium', examType: q.examType, examYear: q.examYear,
        sourceName: q.sourceProvider, sourceReference: q.providerId,
        sourceLicense: 'Provider terms/licence to be verified before publication'
      }));
      const result = await api('/api/staff/academic/questions/bulk', {
        method: 'POST', body: JSON.stringify({ questions })
      });
      notify(`Imported ${result.imported} questions as drafts. ${result.rejected?.length || 0} were rejected.`, result.rejected?.length ? 'info' : 'success');
      setProviderPreview([]);
      setProviderSelected([]);
      setIsProviderImportOpen(false);
      void fetchQuestions();
    } catch (err: any) {
      notify(err.message || 'Provider import failed.', 'error');
    } finally { setProviderLoading(false); }
  };

  // Toggle Question Status
  const handleViewQuestionHistory = async (q: Question) => {
    setQuestionHistoryTarget(q);
    setQuestionHistory([]);
    setQuestionHistoryError('');
    setQuestionHistoryLoading(true);
    try {
      const response = await api('/api/staff/academic/questions/' + encodeURIComponent(q.id) + '/history');
      setQuestionHistory(Array.isArray(response.history) ? response.history : []);
    } catch (error: any) {
      const message = error?.message || 'Could not load question history.';
      setQuestionHistoryError(message);
      notifyFetchError('question-history', message);
    } finally {
      setQuestionHistoryLoading(false);
    }
  };

  const handleRestoreQuestionVersion = async (entry: any) => {
    if (!questionHistoryTarget || !entry?.id) return;
    const confirmed = window.confirm('Restore this saved version? The current content will be preserved in history, and the restored question will return to draft for review.');
    if (!confirmed) return;
    setQuestionHistoryLoading(true);
    setQuestionHistoryError('');
    try {
      await api('/api/staff/academic/questions/' + encodeURIComponent(questionHistoryTarget.id) + '/history/' + encodeURIComponent(entry.id) + '/restore', {
        method: 'POST',
        body: JSON.stringify({})
      });
      notify('Previous version restored as a draft. Review it before publishing.', 'success');
      await fetchQuestions();
      await handleViewQuestionHistory(questionHistoryTarget);
    } catch (error: any) {
      const message = error?.message || 'Could not restore this version.';
      setQuestionHistoryError(message);
      notifyFetchError('question-history-restore', message);
    } finally {
      setQuestionHistoryLoading(false);
    }
  };

  const handleToggleQuestionStatus = async (q: Question) => {
    const nextStatus = q.status === 'published' ? 'draft' : 'published';
    const review = getQuestionReview(q);
    if (nextStatus === 'published' && !review.ready) {
      notify('This question is not ready to publish: ' + review.issues.join('; ') + '.', 'error');
      return;
    }
    setSavingAction(true);
    try {
      await api(`/api/staff/academic/questions/${q.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus })
      });
      notify(`Question status updated to ${nextStatus}.`, 'success');
      void fetchQuestions();
    } catch (err: any) {
      notify(err.message || 'Failed to update question status.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const fetchExternalPapers=async()=>{setExternalPapersLoading(true);try{const result=await api('/api/staff/academic/assessments/external-papers');setExternalPapers(result.papers||[]);}catch(err:any){notify(err.message||'Unable to load external examination papers.','error');}finally{setExternalPapersLoading(false);}};
  const createExternalExam=async(e:React.FormEvent)=>{
   e.preventDefault();
   if(!externalExamForm.title.trim()||!externalExamForm.subjects.length||externalExamForm.subjects.some(s=>!s.subjectId||!s.subject||!s.questionCount)){notify('Complete the examination title and every subject row.','error');return;}
   setSavingAction(true);
   try{
    const payload={...externalExamForm,opensAt:externalExamForm.opensAt?new Date(externalExamForm.opensAt).toISOString():null,closesAt:externalExamForm.closesAt?new Date(externalExamForm.closesAt).toISOString():null};
    const result=await api('/api/staff/academic/assessments/external-draft',{method:'POST',body:JSON.stringify(payload)});
    notify('External-provider examination draft and question snapshot created.','success');
    setIsExternalExamOpen(false);setExternalExamForm(v=>({...v,title:''}));
    await fetchAssessments();await fetchExternalPapers();
    setActiveSection('Examinations');
   }catch(err:any){notify(err.message||'Unable to prepare the external examination paper.','error');}
   finally{setSavingAction(false);}
  };
  const validateExternalPaper=async(paperId:string)=>{
   setSavingAction(true);try{const result=await api('/api/staff/academic/assessments/external-papers/'+paperId+'/validate',{method:'POST',body:JSON.stringify({})});notify(result.paper?.status==='validated'?'Paper passed technical validation. Confirm provider rights before publication.':'Paper needs attention before publication.','info');await fetchExternalPapers();}catch(err:any){notify(err.message||'Paper validation failed.','error');}finally{setSavingAction(false);}
  };
  const publishExternalPaper=async(assessmentId:string)=>{
   if(!window.confirm('Have you verified that the institution has permission to store, display and use these provider questions in this examination?'))return;
   setSavingAction(true);try{await api('/api/staff/academic/assessments/'+assessmentId+'/external-publish',{method:'POST',body:JSON.stringify({providerRightsConfirmed:true})});notify('External examination published.','success');await fetchAssessments();await fetchExternalPapers();}catch(err:any){notify(err.message||'Unable to publish the examination.','error');}finally{setSavingAction(false);}
  };
  // Create Assessment
  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!examForm.subjectId || !examForm.title.trim() || !examForm.questionIds.length) {
      notify('Please complete the assessment details and select at least one saved question.', 'error');
      return;
    }
    setSavingAction(true);
    try {
      await api('/api/staff/academic/assessments', {
        method: 'POST',
        body: JSON.stringify({
          subjectId: examForm.subjectId,
          title: examForm.title.trim(),
          durationMinutes: Number(examForm.durationMinutes),
          questionIds: examForm.questionIds,
          shuffleQuestions: examForm.shuffleQuestions,
          shuffleOptions: examForm.shuffleOptions,
          hideScoreUntilClosed: examForm.hideScoreUntilClosed
        })
      });
      notify('Assessment successfully created as draft.', 'success');
      setIsCreatingExam(false);
      setExamForm({
        title: '',
        subjectId: '',
        durationMinutes: stationSettings.defaultDurationMinutes || 60,
        questionIds: [],
        shuffleQuestions: false,
        shuffleOptions: false,
        hideScoreUntilClosed: false
      });
      void fetchAssessments();
    } catch (err: any) {
      notify(err.message || 'Failed to create assessment.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  // Update Assessment Status
  const handlePublishResults=async(exam:Exam,published:boolean)=>{
   if(published&&!window.confirm('Publish this examination result to eligible candidates now?'))return;
   setSavingAction(true);
   try{await api('/api/staff/academic/assessments/'+exam.id+'/results-publication',{method:'PATCH',body:JSON.stringify({published})});notify(published?'Examination results published to candidates.':'Examination results hidden from candidates.','success');void fetchAssessments();}
   catch(err:any){notify(err.message||'Unable to update result publication.','error');}
   finally{setSavingAction(false);}
  };
  const handleChangeExamStatus = async (exam: Exam, newStatus: 'draft' | 'published' | 'closed') => {
    setSavingAction(true);
    try {
      await api(`/api/staff/academic/assessments/${exam.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus })
      });
      notify(`Assessment status updated to ${newStatus}.`, 'success');
      void fetchAssessments();
    } catch (err: any) {
      notify(err.message || 'Failed to update assessment status.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  // Save Schedule
  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSchedulingExam) return;
    if (scheduleForm.opensAt && scheduleForm.closesAt && new Date(scheduleForm.closesAt).getTime() <= new Date(scheduleForm.opensAt).getTime()) {
      notify('Closing time must be later than opening time.', 'error');
      return;
    }
    setSavingAction(true);
    try {
      await api(`/api/staff/academic/assessments/${isSchedulingExam.id}/schedule`, {
        method: 'PATCH',
        body: JSON.stringify({
          opensAt: scheduleForm.opensAt ? new Date(scheduleForm.opensAt).toISOString() : null,
          closesAt: scheduleForm.closesAt ? new Date(scheduleForm.closesAt).toISOString() : null
        })
      });
      notify('Assessment schedule successfully updated.', 'success');
      setIsSchedulingExam(null);
      setScheduleForm({ opensAt: '', closesAt: '' });
      void fetchAssessments();
    } catch (err: any) {
      notify(err.message || 'Failed to schedule assessment.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const handleSaveCorrectionPolicy = async () => {
    if (!correctionPolicyExam) return;
    setSavingAction(true);
    try {
      await api(`/api/staff/academic/assessments/${correctionPolicyExam.id}/correction-policy`, {
        method: 'PATCH',
        body: JSON.stringify({ mode: correctionMode, releaseAt: correctionMode === 'scheduled' ? new Date(correctionReleaseAt).toISOString() : null })
      });
      notify('Correction release policy saved.', 'success');
      setCorrectionPolicyExam(null);
      void fetchAssessments();
    } catch (err: any) {
      notify(err.message || 'Unable to save correction policy.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  const handleReleaseCorrections = async (exam: Exam) => {
    setSavingAction(true);
    try {
      await api(`/api/staff/academic/assessments/${exam.id}/corrections/release`, { method: 'POST', body: JSON.stringify({}) });
      notify('Corrections released to candidates.', 'success');
      void fetchAssessments();
    } catch (err: any) {
      notify(err.message || 'Corrections could not be released.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  // Open Eligibility Modal
  const handleOpenEligibility = async (exam: Exam) => {
    setIsEligibilityModal(exam);
    setRestrictedMode(Boolean(exam.restricted));
    setEligibleStudents([]);
    try {
      const data = await api(`/api/staff/academic/assessments/${exam.id}/eligibility`);
      setRestrictedMode(Boolean(data.restricted));
      setEligibleStudents(data.studentIds || []);
    } catch (err: any) {
      setEligibleStudents([]);
      notify(err.message || 'Could not load candidate eligibility. Refresh and try again before changing these settings.', 'error');
    }
  };

  // Save Eligibility
  const handleSaveEligibility = async () => {
    if (!isEligibilityModal) return;
    setSavingAction(true);
    try {
      await api(`/api/staff/academic/assessments/${isEligibilityModal.id}/eligibility`, {
        method: 'PUT',
        body: JSON.stringify({
          restricted: restrictedMode,
          studentIds: eligibleStudents
        })
      });
      notify('Candidate eligibility rules saved.', 'success');
      setIsEligibilityModal(null);
      void fetchAssessments();
    } catch (err: any) {
      notify(err.message || 'Failed to update candidate eligibility.', 'error');
    } finally {
      setSavingAction(false);
    }
  };

  // Send Guardian Notification (Authentic handling, no fabricated delivery counts)
  const handleSendGuardianNotification = async () => {
    if (!isNotifyingGuardians) return;
    setSendingNotification(true);
    try {
      const res = await api(`/api/staff/assessments/${isNotifyingGuardians.id}/notify-guardians`, {
        method: 'POST',
        body: JSON.stringify({ mode: notificationMode })
      });
      if (res.queued === 0 && res.studentsNotified === 0) {
        notify('No eligible candidates with verified guardian contacts found for this examination.', 'info');
      } else {
        const skippedText = res.skipped ? ` (${res.skipped} skipped without verified guardian email)` : '';
        notify(
          `Notification queued: ${res.queued} email(s) queued in outbox, ${res.studentsNotified} in-app alert(s) posted${skippedText}. Background notification worker will process delivery.`,
          'success'
        );
      }
      setIsNotifyingGuardians(null);
    } catch (err: any) {
      notify(
        err.status === 403
          ? 'Permission Denied: CBT management permission required to send candidate and guardian notifications.'
          : err.message || 'Notification transmission failed.',
        'error'
      );
    } finally {
      setSendingNotification(false);
    }
  };

  // Save browser-local administrative defaults.
  const handleSaveStationSettings = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(stationSettings));
      notify('Local defaults saved in this browser. They are not synced to other devices or enforced by the exam server.', 'success');
    } catch {
      notify('Unable to save local defaults to this browser.', 'error');
    }
  };

  // Filtered Questions
  const filteredQuestions = useMemo(() => {
    const term = searchQuery.toLowerCase().trim();
    return questionsState.data.filter(q => {
      const searchable = [q.prompt,q.topic,q.subtopic,q.exam_type,q.exam_year,q.source_name,q.source_reference].filter(value => value !== null && value !== undefined).join(' ').toLowerCase();
      const matchesSearch = searchable.includes(term);
      const matchesSubject = selectedSubjectFilter === 'all' || q.subject_id === selectedSubjectFilter;
      const review = getQuestionReview(q);
      const matchesStatus = statusFilter === 'all' || q.status === statusFilter ||
        (statusFilter === 'ready' && review.ready) ||
        (statusFilter === 'needs_review' && !review.ready);
      return matchesSearch && matchesSubject && matchesStatus;
    });
  }, [questionsState.data, searchQuery, selectedSubjectFilter, statusFilter]);

  // Filtered Exams
  const filteredExams = useMemo(() => {
    const term = searchQuery.toLowerCase().trim();
    return examsState.data.filter(e => {
      const matchesSearch = e.title.toLowerCase().includes(term);
      const matchesSubject = selectedSubjectFilter === 'all' || e.subject_id === selectedSubjectFilter;
      const matchesStatus = statusFilter === 'all' || e.status === statusFilter;
      return matchesSearch && matchesSubject && matchesStatus;
    });
  }, [examsState.data, searchQuery, selectedSubjectFilter, statusFilter]);

  // Saved questions (draft + approved) can be attached to an unpublished assessment.
  // Publication separately requires every linked question to be approved.
  const questionCountsBySubject = useMemo(() => {
    const counts = new Map<string, { total: number; drafts: number; approved: number }>();
    for (const question of questionsState.data) {
      if (!['draft', 'published'].includes(question.status)) continue;
      const current = counts.get(question.subject_id) || { total: 0, drafts: 0, approved: 0 };
      current.total += 1;
      if (question.status === 'draft') current.drafts += 1;
      else current.approved += 1;
      counts.set(question.subject_id, current);
    }
    return counts;
  }, [questionsState.data]);

  const selectedExamSubject = subjectsState.data.find(subject => subject.id === examForm.subjectId);
  const matchingSubjectsWithQuestions = selectedExamSubject
    ? subjectsState.data.filter(subject =>
        subject.id !== selectedExamSubject.id &&
        subject.name.trim().toLowerCase() === selectedExamSubject.name.trim().toLowerCase() &&
        (questionCountsBySubject.get(subject.id)?.total || 0) > 0
      )
    : [];

  const availablePublishedQuestions = useMemo(() => {
    if (!examForm.subjectId) return [];
    return questionsState.data.filter(q =>
      q.subject_id === examForm.subjectId && ['draft', 'published'].includes(q.status)
    );
  }, [questionsState.data, examForm.subjectId]);

  // Pagination
  const paginatedQuestions = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredQuestions.slice(start, start + pageSize);
  }, [filteredQuestions, currentPage]);

  const paginatedExams = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredExams.slice(start, start + pageSize);
  }, [filteredExams, currentPage]);

  const totalPages = Math.max(
    1,
    Math.ceil((activeSection === 'Question Bank' ? filteredQuestions.length : filteredExams.length) / pageSize)
  );

  // Keep pagination predictable when staff change sections or narrow a list.
  useEffect(() => {
    setCurrentPage(1);
  }, [activeSection, searchQuery, selectedSubjectFilter, statusFilter]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  const activeSessionCount = useMemo(
    () => attemptsState.data.filter(attempt => attempt.status === 'in-progress').length,
    [attemptsState.data]
  );

  // Results Analytics Calculation (Honest, verified denominators)
  const resultsAnalytics = useMemo(() => {
    if (!resultsState.data?.results) return null;
    const all = resultsState.data.results;
    const validScored = all.filter(r => r.score !== null && r.total_questions !== null && r.total_questions > 0);
    const totalSubmitted = all.length;

    if (!validScored.length) {
      return {
        totalSubmitted,
        validScoredCount: 0,
        averageScore: null,
        highestScore: null,
        lowestScore: null,
        passCount: 0,
        passRate: null
      };
    }

    const scores = validScored.map(r => r.score as number);
    const sumScore = scores.reduce((acc, v) => acc + v, 0);
    const avgScore = (sumScore / validScored.length).toFixed(1);
    const high = Math.max(...scores);
    const low = Math.min(...scores);
    const passCount = validScored.filter(
      r => ((r.score as number) / (r.total_questions as number)) * 100 >= stationSettings.defaultPassMark
    ).length;
    const passRate = Math.round((passCount / validScored.length) * 100);

    return {
      totalSubmitted,
      validScoredCount: validScored.length,
      averageScore: avgScore,
      highestScore: high,
      lowestScore: low,
      passCount,
      passRate
    };
  }, [resultsState.data, stationSettings.defaultPassMark]);

  const resultRows = resultsState.data?.results ?? [];
  const scoredAnalytics = resultsAnalytics;

  return (
    <div className="cbt-workspace flex h-full min-h-0 min-w-0 flex-col gap-2 overflow-hidden bg-[#F7F8FC] p-0 text-slate-800">
      <style>{`
        .cbt-workspace { height: 100%; min-height: 0; }
        .cbt-workspace > main { min-height: 0; flex: 1 1 0%; }
        .cbt-workspace > main > div { min-height: 0; }
        .cbt-workspace input:not([type="checkbox"]):not([type="radio"]),
        .cbt-workspace select,
        .cbt-workspace textarea {
          width: 100%;
          max-width: 100%;
          min-height: 44px;
          border: 1px solid #dbe2ee;
          border-radius: 10px;
          background: #fff;
          padding: 10px 12px;
          color: #17233f;
          font-size: 13px;
          line-height: 1.45;
          outline: none;
          transition: border-color .16s ease, box-shadow .16s ease;
        }
        .cbt-workspace input:not([type="checkbox"]):not([type="radio"]):focus,
        .cbt-workspace select:focus,
        .cbt-workspace textarea:focus {
          border-color: #111A43;
          box-shadow: 0 0 0 3px rgba(17,26,67,.09);
        }
        .cbt-workspace input.pl-10 { padding-left: 2.5rem !important; }
        .cbt-workspace input.pl-11 { padding-left: 2.75rem !important; }
        .cbt-workspace input.pl-8 { padding-left: 2rem !important; }
        .cbt-workspace textarea { min-height: 104px; resize: vertical; }
        .cbt-workspace button { transition: background-color .16s ease, border-color .16s ease, box-shadow .16s ease, transform .16s ease; }
        .cbt-workspace article { min-width: 0; }
        .cbt-workspace table { border-collapse: separate; border-spacing: 0; }
        .cbt-workspace table th { position: sticky; top: 0; z-index: 2; background: #f5f7fb; }
        .cbt-workspace > main > div:not(.flex) { overflow-y: auto; overscroll-behavior: contain; }
        @media (max-width: 767px) {
          .cbt-workspace { gap: 7px; }
          .cbt-workspace > header { padding: 10px 12px; gap: 8px; border-radius: 0 0 12px 12px; }
          .cbt-workspace > header h1 { font-size: 17px; line-height: 1.2; }
          .cbt-workspace > header p { font-size: 10px; line-height: 1.4; }
          .cbt-workspace > nav { gap: 3px; padding: 4px; border-radius: 9px; }
          .cbt-workspace > nav button { min-height: 34px; padding: 6px 9px; font-size: 10px; }
          .cbt-workspace > main { border-radius: 12px 12px 0 0; border-bottom: 0; }
          .cbt-workspace article { border-radius: 12px; }
          .cbt-workspace input:not([type="checkbox"]):not([type="radio"]),
          .cbt-workspace select { min-height: 44px; padding: 10px 12px; font-size: 13px; }
          .cbt-workspace textarea { min-height: 112px; }
        }
        @media (min-width: 768px) and (max-width: 1023px) {
          .cbt-workspace { gap: 8px; }
          .cbt-workspace > main { border-radius: 12px 12px 0 0; }
        }
        @media (max-height: 720px) {
          .cbt-workspace > header { padding-top: 8px; padding-bottom: 8px; }
          .cbt-workspace > main { min-height: 0; }
        }
      `}</style>
      <style>{`
        @media (max-width: 767px) {
          .cbt-workspace { gap: 8px; }
          .cbt-workspace > header { padding: 10px; gap: 8px; border-radius: 10px; }
          .cbt-workspace > header h1 { font-size: 17px; line-height: 1.2; }
          .cbt-workspace > header p { font-size: 10px; line-height: 1.35; }
          .cbt-workspace > header > div:last-child { gap: 6px; }
          .cbt-workspace > header > div:last-child button { min-height: 34px; padding: 6px 7px; font-size: 10px; line-height: 1.2; }
          .cbt-workspace > section { gap: 6px; }
          .cbt-workspace > section > div { min-width: 0; padding: 8px; gap: 7px; border-radius: 9px; }
          .cbt-workspace > section > div > div:first-child { width: 30px; height: 30px; border-radius: 7px; }
          .cbt-workspace > section > div > div:first-child svg { width: 15px; height: 15px; }
          .cbt-workspace > section > div p:first-child { font-size: 9px; line-height: 1.2; }
          .cbt-workspace > section > div p:nth-child(2) { font-size: 15px; line-height: 1.2; }
          .cbt-workspace > nav { gap: 3px; padding: 4px; border-radius: 9px; }
          .cbt-workspace > nav button { min-height: 34px; padding: 6px 9px; font-size: 10px; }
          .cbt-workspace > main { border-radius: 10px; }
          .cbt-workspace article { border-radius: 9px; }
          .cbt-workspace input, .cbt-workspace select, .cbt-workspace textarea { max-width: 100%; }
        }
        @media (min-width: 768px) and (max-width: 1023px) {
          .cbt-workspace { gap: 8px; }
          .cbt-workspace > header { padding: 10px 12px; }
          .cbt-workspace > header h1 { font-size: 20px; }
          .cbt-workspace > header > div:last-child { gap: 6px; }
          .cbt-workspace > header > div:last-child button { min-height: 34px; padding: 6px 9px; font-size: 10px; }
          .cbt-workspace > section > div { padding: 9px; gap: 7px; }
          .cbt-workspace > section > div > div:first-child { width: 32px; height: 32px; }
          .cbt-workspace > nav { gap: 3px; }
          .cbt-workspace > nav button { padding: 6px 8px; font-size: 10px; }
        }
      `}</style>
      {/* Top Bar Header */}
      <header className="flex shrink-0 flex-col items-stretch gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-extrabold leading-tight text-[#111A43] sm:truncate sm:text-2xl">CBT &amp; Examinations</h1>
          </div>
          <p className="max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-[11px]">
            Assessment engine, verified question repository, candidate sessions &amp; academic analytics
          </p>
        </div>

        {(activeSection === 'Question Bank' || activeSection === 'Examinations') && (
        <div className="hidden w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:justify-end">
          <button
            onClick={() => { setProviderTargetSubject(selectedSubjectFilter === 'all' ? '' : selectedSubjectFilter); setIsProviderImportOpen(true); }}
            className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold text-[#111A43] transition hover:bg-slate-50 sm:px-3 sm:text-xs"
          >
            <BookOpen size={14} />
            <span>Provider Library</span>
          </button>

          <button
            onClick={() => { setPdfSubjectId(selectedSubjectFilter === 'all' ? '' : selectedSubjectFilter); setPdfCandidates([]); setIsPdfExtractOpen(true); }}
            className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-[#C62839]/20 bg-[#C62839]/5 px-2 py-2 text-[11px] font-bold text-[#C62839] transition hover:bg-[#C62839]/10 sm:px-3 sm:text-xs"
          >
            <FileQuestion size={14} />
            <span>Extract from PDF</span>
          </button>

          <button
            onClick={() => setIsBulkImportOpen(true)}
            className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 sm:px-3 sm:text-xs"
          >
            <ClipboardList size={14} />
            <span>Bulk Import</span>
          </button>

          <button
            onClick={() => { setEditingQuestion(null); setQuestionForm({ subjectId: '', prompt: '', optionA: '', optionB: '', optionC: '', optionD: '', correctOption: 'A', explanation: '', solutionSteps: '', topic: '', subtopic: '', difficulty: 'medium', examType: '', examYear: '', questionType: 'single_choice', sourceName: '', sourceReference: '', sourceLicense: '' }); setIsCreatingQuestion(true); }}
            className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold text-[#111A43] transition hover:bg-slate-50 sm:px-3 sm:text-xs"
          >
            <Plus size={14} />
            <span>Add Question</span>
          </button>

          <button onClick={()=>{void fetchExternalPapers();setIsExternalExamOpen(true);}} className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#111A43]/20 bg-white px-2 py-2 text-[11px] font-bold text-[#111A43] sm:px-3.5 sm:text-xs"><FileQuestion size={14}/><span>External Paper Exam</span></button>
          <button
            onClick={() => {
              setExamForm({
                title: '',
                subjectId: subjectsState.data[0]?.id || '',
                durationMinutes: stationSettings.defaultDurationMinutes || 60,
                questionIds: [],
                shuffleQuestions: false,
                shuffleOptions: false,
                hideScoreUntilClosed: false
              });
              setIsCreatingExam(true);
            }}
            className="inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg bg-[#C62839] px-2 py-2 text-[11px] font-bold text-white shadow-xs transition hover:bg-[#a82230] sm:px-3.5 sm:text-xs"
          >
            <Plus size={14} />
            <span>Create Examination</span>
          </button>
        </div>
        )}
      </header>

      {activeSection === 'Overview' && (
      <section className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#111A43]">
            <ClipboardList size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-slate-500">Total Assessments</p>
            <p className="text-lg font-extrabold text-[#111A43]">
              {examsState.loading ? '—' : examsState.error ? 'Error' : examsState.data.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <CheckCircle2 size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-slate-500">Active / Published</p>
            <p className="text-lg font-extrabold text-emerald-700">
              {examsState.loading
                ? '—'
                : examsState.error
                ? 'Error'
                : examsState.data.filter(e => e.status === 'published').length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-[#C62839]">
            <FileQuestion size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-slate-500">Total Questions</p>
            <p className="text-lg font-extrabold text-[#111A43]">
              {questionsState.loading ? '—' : questionsState.error ? 'Error' : questionsState.data.length}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
            <BookOpen size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-slate-500">Subject Coverage</p>
            <p className="text-lg font-extrabold text-[#111A43]">
              {subjectsState.loading ? '—' : subjectsState.error ? 'Error' : subjectsState.data.length}
            </p>
          </div>
        </div>

        <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs lg:flex">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
            <Radio size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-medium text-slate-500">Live Desk</p>
            <p className="text-xs font-bold text-slate-700">
              {examsState.loading
                ? '—'
                : `${examsState.data.filter(e => e.status === 'published').length} Active Exam(s)`}
            </p>
          </div>
        </div>
      </section>
      )}

      {(activeSection === 'Question Bank' || activeSection === 'Examinations') && (
      <div className="grid grid-cols-2 gap-2 sm:hidden">
        <button type="button" onClick={() => setIsMobileFiltersOpen(true)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-[#111A43] shadow-sm"><SlidersHorizontal size={15}/> Filters {(searchQuery || selectedSubjectFilter !== 'all' || statusFilter !== 'all') && <span className="size-2 rounded-full bg-[#C62839]"/>}</button>
        <button type="button" onClick={() => setIsMobileActionsOpen(true)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#111A43] px-4 py-2.5 text-xs font-bold text-white shadow-sm"><Plus size={15}/> Actions</button>
      </div>
      )}

      {/* 6 Sections + Desk Tab Navigation */}
      <nav aria-label="CBT workspace sections" className="hidden min-w-0 shrink-0 snap-x gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-2xs [scrollbar-width:thin] sm:flex sm:flex-wrap lg:flex-nowrap">
        {(
          [
            'Overview',
            'Question Bank',
            'Examinations',
            'Candidates',
            'Results & Analytics',
            'CBT Settings',
            'Live Monitoring Desk'
          ] as SectionTab[]
        ).map(tab => (
          <button
            key={tab}
            onClick={() => {
              setActiveSection(tab);
              setCurrentPage(1);
            }}
            className={`flex min-h-10 shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-semibold leading-tight transition sm:min-h-9 sm:px-3 sm:py-1.5 sm:text-xs ${
              activeSection === tab
                ? 'bg-[#111A43] text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span className="sm:hidden">{tab === 'Question Bank' ? 'Questions' : tab === 'Examinations' ? 'Exams' : tab === 'Results & Analytics' ? 'Results' : tab === 'Live Monitoring Desk' ? 'Live Desk' : tab}</span>
            <span className="hidden sm:inline">{tab}</span>
          </button>
        ))}
      </nav>

      <div className="sm:hidden">
        <button type="button" aria-haspopup="dialog" aria-expanded={isMobileSectionPickerOpen} onClick={() => setIsMobileSectionPickerOpen(true)} className="flex min-h-[58px] w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left shadow-2xs transition active:scale-[0.99]">
          {(() => {
            const selected = mobileSectionItems.find(item => item.tab === activeSection) || mobileSectionItems[0];
            const Icon = selected.icon;
            return <>
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#111A43] text-white shadow-sm"><Icon size={19} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-bold uppercase tracking-[0.13em] text-slate-400">Current workspace</span>
                <span className="mt-0.5 block truncate text-sm font-extrabold text-[#111A43]">{selected.label}</span>
              </span>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-50 text-slate-500"><ChevronRight size={17} className="rotate-90" /></span>
            </>;
          })()}
        </button>
      </div>

      {isMobileSectionPickerOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:hidden" onClick={() => setIsMobileSectionPickerOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="cbt-section-picker-title" className="w-full max-h-[82dvh] overflow-hidden rounded-t-[22px] bg-white shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-slate-200" />
            <header className="flex items-center justify-between border-b border-slate-100 px-4 pb-3 pt-4">
              <div>
                <h2 id="cbt-section-picker-title" className="text-base font-extrabold text-[#111A43]">Go to section</h2>
                <p className="mt-1 text-[11px] text-slate-500">Choose an area of the CBT workspace</p>
              </div>
              <button type="button" aria-label="Close section selector" onClick={() => setIsMobileSectionPickerOpen(false)} className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"><X size={17} /></button>
            </header>
            <div className="max-h-[calc(82dvh-90px)] space-y-1 overflow-y-auto overscroll-contain p-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {mobileSectionItems.map(item => {
                const Icon = item.icon;
                const selected = activeSection === item.tab;
                return (
                  <button key={item.tab} type="button" aria-current={selected ? 'page' : undefined} onClick={() => { setActiveSection(item.tab); setCurrentPage(1); setIsMobileSectionPickerOpen(false); }} className={selected ? "flex min-h-[66px] w-full items-center gap-3 rounded-xl bg-[#111A43] px-3 py-2.5 text-left text-white transition" : "flex min-h-[66px] w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-slate-700 transition hover:bg-slate-50 active:bg-slate-100"}>
                    <span className={selected ? "flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 text-white" : "flex size-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[#111A43]"}><Icon size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-bold">{item.label}</span>
                      <span className={selected ? "mt-0.5 block text-[10px] leading-4 text-white/70" : "mt-0.5 block text-[10px] leading-4 text-slate-500"}>{item.description}</span>
                    </span>
                    {selected && <CheckCircle2 size={17} className="shrink-0 text-white" />}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* Main Content Area */}
      <main className={`flex min-h-0 flex-1 flex-col rounded-xl border border-slate-200 bg-white shadow-xs ${activeSection === 'Examinations' ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden'}`}>
        {/* SECTION 1: OVERVIEW */}
        {activeSection === 'Overview' && (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 pb-5 space-y-4 sm:p-4">
            <div className="space-y-4">
              {/* Assessment entry card — open the full assessment workspace */}
              <div className="min-w-0">
                <button type="button" onClick={() => { setActiveSection('Examinations'); setCurrentPage(1); }} className="group w-full rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-2xs transition hover:border-[#111A43]/30 hover:shadow-sm sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#111A43]/5 text-[#111A43]"><ClipboardList size={21}/></span>
                      <div className="min-w-0">
                        <h2 className="text-sm font-extrabold text-[#111A43] sm:text-base">Assessments &amp; Examinations</h2>
                        <p className="mt-1 text-[11px] leading-5 text-slate-500 sm:text-xs">Open the assessment workspace to manage schedules, eligibility, candidates, attempts and results.</p>
                      </div>
                    </div>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-50 text-slate-500 transition group-hover:bg-[#111A43] group-hover:text-white"><ChevronRight size={17}/></span>
                  </div>
                  {examsState.loading ? (
                    <div className="mt-4 h-10 animate-pulse rounded-lg bg-slate-100"/>
                  ) : (
                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
                      <div className="min-w-0"><p className="text-[10px] text-slate-500">All exams</p><p className="mt-1 text-xl font-extrabold tabular-nums text-[#111A43]">{examsState.error ? '—' : examsState.data.length}</p></div>
                      <div className="min-w-0"><p className="text-[10px] text-slate-500">Published</p><p className="mt-1 text-xl font-extrabold tabular-nums text-emerald-700">{examsState.error ? '—' : examsState.data.filter(exam => exam.status === 'published').length}</p></div>
                      <div className="min-w-0"><p className="text-[10px] text-slate-500">Drafts</p><p className="mt-1 text-xl font-extrabold tabular-nums text-amber-700">{examsState.error ? '—' : examsState.data.filter(exam => exam.status === 'draft').length}</p></div>
                    </div>
                  )}
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-slate-400">{examsState.error ? 'Assessment data unavailable' : 'Schedules, assessment records and controls'}</span>
                    <span className="text-xs font-bold text-[#C62839]">Open assessment data <span aria-hidden="true">→</span></span>
                  </div>
                </button>
              </div>

              {/* Right Column: Integrity Architecture */}
              <div className="space-y-3">
                <h2 className="text-sm font-bold text-[#111A43]">CBT Operational Integrity</h2>
                <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex items-start gap-2.5 text-xs text-slate-600">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800">Strict Single-Attempt Isolation</p>
                      <p className="text-[11px] text-slate-500">
                        PostgreSQL unique constraint on <code>(assessment_id, student_account_id)</code> prevents duplicate starts.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 text-xs text-slate-600">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-slate-800">Server-Authoritative Clock</p>
                      <p className="text-[11px] text-slate-500">
                        Timers expire on the server based on <code>expires_at</code>. Submissions after deadline plus grace period are rejected.
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200">
                    <button
                      onClick={() => setActiveSection('Live Monitoring Desk')}
                      className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#111A43] py-2 text-xs font-bold text-white hover:bg-[#1a265c] transition"
                    >
                      <Radio size={14} className="text-red-400" />
                      <span>Open Live Monitoring Desk</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 2: QUESTION BANK */}
        {activeSection === 'Question Bank' && (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {/* Filter Bar */}
            <div className="shrink-0 border-b border-slate-200 bg-[#F8F9FC] p-3 sm:p-4">
              <div className="hidden min-w-0 grid-cols-1 items-end gap-3 sm:grid xl:grid-cols-[minmax(240px,1.4fr)_minmax(180px,0.8fr)_minmax(170px,0.7fr)_auto]">
                <div className="min-w-0">
                  <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Find a question</label>
                <div className="relative flex-1">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search by question text..."
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-11 pr-3 text-sm text-slate-800 shadow-2xs outline-none transition placeholder:text-slate-400 focus:border-[#111A43] focus:ring-4 focus:ring-[#111A43]/5"
                  />
                </div>
                </div>

                <label className="block min-w-0">
                  <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Subject</span>
                  <select
                  value={selectedSubjectFilter}
                  onChange={e => {
                    setSelectedSubjectFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 sm:min-h-0 sm:w-auto sm:px-2 sm:py-1.5"
                >
                  <option value="all">All Subjects</option>
                  {subjectsState.data.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  </select>
                </label>

                <label className="block min-w-0">
                  <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Review status</span>
                  <select
                  value={statusFilter}
                  onChange={e => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 sm:min-h-0 sm:w-auto sm:px-2 sm:py-1.5"
                >
                  <option value="all">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="ready">Ready to publish</option>
                  <option value="needs_review">Needs review</option>
                  </select>
                </label>

              <div className="flex w-full items-center justify-end gap-2 xl:w-auto">
                <button
                  onClick={() => setIsCreatingQuestion(true)}
                  className="flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg bg-[#111A43] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#1b2760] sm:flex-none sm:min-h-0 sm:py-1.5"
                >
                  <Plus size={14} />
                  <span>New Question</span>
                </button>
              </div>
              </div>
            </div>
            {/* Mobile question review cards */}
            <div className="min-h-0 flex-1 grid content-start gap-3 overflow-y-auto overscroll-contain p-3 sm:hidden">
              {questionsState.loading ? (
                [1, 2, 3].map(item => <div key={item} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4"><div className="h-3 w-1/3 rounded bg-slate-200" /><div className="mt-3 h-4 w-full rounded bg-slate-100" /><div className="mt-2 h-4 w-2/3 rounded bg-slate-100" /></div>)
              ) : !paginatedQuestions.length ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">{questionsState.error ? 'Unable to load question bank.' : 'No questions match the selected criteria.'}</div>
              ) : paginatedQuestions.map(q => {
                const sub = subjectsState.data.find(s => s.id === q.subject_id);
                const review = getQuestionReview(q);
                return (
                  <article key={q.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700">{sub?.name || 'General'}</span>
                      <div className="flex flex-wrap gap-1.5">
                        <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${q.status === 'published' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{q.status}</span>
                        <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${review.ready ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{review.ready ? 'Ready' : 'Needs review'}</span>
                      </div>
                    </div>
                    <p className="mt-3 whitespace-pre-wrap break-words text-sm font-semibold leading-6 text-[#111A43]">{q.prompt}</p>
                    {q.options && <div className="mt-3 grid gap-1.5">
                      {(['A', 'B', 'C', 'D'] as const).filter(key => q.options?.[key]).map(key => (
                        <div key={key} className={`flex min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${q.correct_option === key ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-100 bg-slate-50 text-slate-700'}`}>
                          <span className="shrink-0 font-bold">{key}.</span><span className="min-w-0 break-words">{q.options?.[key]}</span>{q.correct_option === key && <span className="ml-auto shrink-0 text-[10px] font-bold">Correct</span>}
                        </div>
                      ))}
                    </div>}
                    {q.explanation && <div className="mt-3 rounded-lg bg-blue-50/70 p-2.5"><p className="text-[10px] font-bold uppercase tracking-wide text-blue-700">Explanation</p><p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-slate-700">{q.explanation}</p></div>}
                    {q.solution_steps && <details className="mt-2 rounded-lg border border-slate-200 p-2.5"><summary className="cursor-pointer text-xs font-semibold text-[#111A43]">View worked solution</summary><p className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-slate-700">{q.solution_steps}</p></details>}
                    {!review.ready && <p className="mt-2 break-words text-[11px] text-rose-700">{review.issues.join(' · ')}</p>}
                    <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3">
                      <button type="button" disabled={savingAction} onClick={() => { setEditingQuestion(q); setQuestionForm({ subjectId: q.subject_id, prompt: q.prompt, optionA: q.options?.A || '', optionB: q.options?.B || '', optionC: q.options?.C || '', optionD: q.options?.D || '', correctOption: q.correct_option || 'A', explanation: q.explanation || '', solutionSteps: q.solution_steps || '', topic: q.topic || '', subtopic: q.subtopic || '', difficulty: q.difficulty || 'medium', examType: q.exam_type || '', examYear: q.exam_year ? String(q.exam_year) : '', questionType: q.question_type || 'single_choice', sourceName: q.source_name || '', sourceReference: q.source_reference || '', sourceLicense: q.source_license || '' }); setIsCreatingQuestion(true); }} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#111A43] disabled:opacity-50">Edit question</button>
                      <button type="button" onClick={() => void handleViewQuestionHistory(q)} className="min-h-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">History</button>
                      <button type="button" disabled={savingAction} onClick={() => handleToggleQuestionStatus(q)} className="col-span-2 min-h-10 rounded-lg bg-[#111A43] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{q.status === 'published' ? 'Move to Draft' : 'Approve & Publish'}</button>
                    </div>
                    {q.source_name && <p className="mt-2 break-words text-[10px] text-slate-500">Source: {q.source_name}{q.source_reference ? ` · ${q.source_reference}` : ''}</p>}
                  </article>
                );
              })}
            </div>
            {/* Desktop question table */}
            <div className="hidden min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-auto sm:block">
              <table className="min-w-[620px] w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                  <tr>
                    <th className="py-2.5 px-3">Subject</th>
                    <th className="py-2.5 px-3">Question Prompt</th>
                    <th className="py-2.5 px-3">Correct Key</th>
                    <th className="py-2.5 px-3">Approval Status</th>
                    <th className="py-2.5 px-3">Source</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {questionsState.loading ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        Loading questions from question repository...
                      </td>
                    </tr>
                  ) : !paginatedQuestions.length ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        {questionsState.error ? 'Unable to load question bank.' : 'No questions match the selected criteria.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedQuestions.map(q => {
                      const sub = subjectsState.data.find(s => s.id === q.subject_id);
                      return (
                        <tr key={q.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-2.5 px-3 font-semibold text-slate-700 whitespace-nowrap">
                            {sub?.name || 'General'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-800">
                            <p className="line-clamp-2 max-w-xl font-medium">{q.prompt}</p>
                            {q.explanation && (
                              <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                                Explanation: {q.explanation}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#111A43]">{q.correct_option || '—'}</td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                q.status === 'published'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {q.status}
                            </span>
                            <p className={`mt-1 text-[10px] font-semibold ${getQuestionReview(q).ready ? 'text-emerald-700' : 'text-amber-700'}`}>
                              {getQuestionReview(q).ready ? 'Ready to publish' : 'Needs review'}
                            </p>
                            {!getQuestionReview(q).ready && <p className="mt-0.5 max-w-[180px] text-[9px] leading-3 text-slate-400" title={getQuestionReview(q).issues.join('; ')}>{getQuestionReview(q).issues[0]}</p>}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-slate-600">
                            {q.source_name ? <div className="max-w-[190px]"><p className="truncate font-semibold text-slate-700" title={q.source_name}>{q.source_name}</p>{q.source_reference && <p className="truncate text-slate-400" title={q.source_reference}>{q.source_reference}</p>}{q.source_license && <span className="mt-1 inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500" title={q.source_license}>Permission noted</span>}</div> : <span className="text-slate-400">Not recorded</span>}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                            <button
                              disabled={savingAction}
                              onClick={() => {
                                setEditingQuestion(q);
                                setQuestionForm({
                                  subjectId: q.subject_id,
                                  prompt: q.prompt,
                                  optionA: q.options?.A || '',
                                  optionB: q.options?.B || '',
                                  optionC: q.options?.C || '',
                                  optionD: q.options?.D || '',
                                  correctOption: q.correct_option || 'A',
                                  explanation: q.explanation || '', solutionSteps: q.solution_steps || '', topic: q.topic || '', subtopic: q.subtopic || '',
                                  difficulty: q.difficulty || 'medium', examType: q.exam_type || '', examYear: q.exam_year ? String(q.exam_year) : '', questionType: q.question_type || 'single_choice', sourceName: q.source_name || '', sourceReference: q.source_reference || '', sourceLicense: q.source_license || ''
                                });
                                setIsCreatingQuestion(true);
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111A43] hover:bg-slate-50 transition disabled:opacity-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleViewQuestionHistory(q)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition"
                            >
                              History
                            </button>
                            <button
                              disabled={savingAction}
                              onClick={() => handleToggleQuestionStatus(q)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
                            >
                              {q.status === 'published' ? 'Move to Draft' : 'Approve & Publish'}
                            </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white p-2.5 text-xs text-slate-500">
              <span>
                {filteredQuestions.length} questions · Page {currentPage} of {totalPages}
              </span>
              <div className="flex gap-1.5">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage(v => Math.max(1, v - 1))}
                  className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage(v => Math.min(totalPages, v + 1))}
                  className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </footer>
          </div>
        )}

        {/* SECTION 3: EXAMINATIONS */}
        {activeSection === 'Examinations' && (
          <div className="flex min-w-0 flex-col overflow-visible">
            {/* Filter Bar */}
            <div className="shrink-0 border-b border-slate-200 bg-[#F8F9FC] p-3 sm:p-4">
              <div className="hidden min-w-0 grid-cols-2 items-end gap-4 sm:grid xl:grid-cols-[minmax(260px,1.5fr)_minmax(190px,.85fr)_minmax(180px,.8fr)_auto]">
                <div className="min-w-0">
                  <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Find an examination</label>
                  <div className="relative">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => {
                      setSearchQuery(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder="Search by examination title..."
                    className="min-h-11 w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-11 pr-3 text-sm text-slate-800 shadow-2xs outline-none transition placeholder:text-slate-400 focus:border-[#111A43] focus:ring-4 focus:ring-[#111A43]/5"
                  />
                  </div>
                </div>

                <label className="block min-w-0">
                  <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Subject</span>
                  <select
                  value={selectedSubjectFilter}
                  onChange={e => {
                    setSelectedSubjectFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 sm:min-h-0 sm:w-auto sm:px-2 sm:py-1.5"
                >
                  <option value="all">All Subjects</option>
                  {subjectsState.data.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                  </select>
                </label>

                <label className="block min-w-0">
                  <span className="mb-1.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Publication status</span>
                  <select
                  value={statusFilter}
                  onChange={e => {
                    setStatusFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 sm:min-h-0 sm:w-auto sm:px-2 sm:py-1.5"
                >
                  <option value="all">All Statuses</option>
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="closed">Closed</option>
                  </select>
                </label>

              <div className="col-span-2 flex w-full items-center justify-end gap-2 xl:col-span-1 xl:w-auto">
                <button
                  onClick={() => setIsCreatingExam(true)}
                  className="flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg bg-[#C62839] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#a82230] sm:flex-none sm:min-h-0 sm:py-1.5"
                >
                  <Plus size={14} />
                  <span>New Examination</span>
                </button>
              </div>
              </div>
            </div>
            {/* Mobile examination cards */}
            <div className="grid max-h-[60dvh] content-start gap-4 overflow-y-auto overscroll-contain px-4 py-4 pb-4 sm:hidden">
              {examsState.loading ? (
                [1, 2, 3].map(item => <div key={item} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4"><div className="h-4 w-2/3 rounded bg-slate-200" /><div className="mt-3 h-3 w-1/3 rounded bg-slate-100" /><div className="mt-4 h-9 rounded bg-slate-100" /></div>)
              ) : !paginatedExams.length ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">{examsState.error ? 'Unable to load examinations.' : 'No examinations found.'}</div>
              ) : paginatedExams.map(exam => {
                const sub = subjectsState.data.find(s => s.id === exam.subject_id);
                return <article key={exam.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0"><h3 className="break-words text-base font-bold leading-6 text-[#111A43]">{exam.title}</h3><p className="mt-1.5 text-sm leading-5 text-slate-500">{sub?.name || 'General'} · {exam.duration_minutes} minutes</p></div>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold uppercase ${exam.status === 'published' ? 'bg-emerald-50 text-emerald-700' : exam.status === 'draft' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{exam.status}</span>
                  </div>
                  <div className="mt-4 rounded-lg bg-slate-50 px-3.5 py-3 text-sm leading-5 text-slate-600">{exam.restricted ? <span className="inline-flex items-center gap-1 font-semibold text-amber-700"><Users size={12}/> Restricted candidate roster</span> : 'Open to enrolled students'}</div>
                  <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4">
                    {exam.status === 'draft' && <>
                      <button onClick={() => { setCorrectionPolicyExam(exam); setCorrectionMode(exam.correction_release_mode || 'after_close'); setCorrectionReleaseAt(exam.corrections_release_at ? exam.corrections_release_at.slice(0, 16) : ''); }} className="min-h-11 rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-semibold text-[#111A43]">Corrections</button>
                      <button onClick={() => { setIsSchedulingExam(exam); setScheduleForm({ opensAt: exam.opens_at ? exam.opens_at.slice(0, 16) : '', closesAt: exam.closes_at ? exam.closes_at.slice(0, 16) : '' }); }} className="min-h-10 rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-700">Schedule</button>
                      <button onClick={() => handleOpenEligibility(exam)} className="min-h-10 rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-700">Eligibility</button>
                      <button disabled={savingAction} onClick={() => handleChangeExamStatus(exam, 'published')} className="min-h-11 rounded-lg bg-emerald-600 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-50">Publish</button>
                    </>}
                    {exam.status === 'closed' && <button disabled={savingAction} onClick={()=>void handlePublishResults(exam,!exam.results_published_at)} className={'col-span-2 min-h-10 rounded-lg px-2 py-2 text-xs font-bold text-white disabled:opacity-50 '+(exam.results_published_at?'bg-slate-600':'bg-[#111A43]')}>{exam.results_published_at?'Hide published results':'Publish results to candidates'}</button>}
                    {exam.status === 'closed' && exam.correction_release_mode === 'manual' && !exam.corrections_released_at && <button disabled={savingAction} onClick={() => handleReleaseCorrections(exam)} className="col-span-2 min-h-11 rounded-lg bg-[#C62839] px-3 py-2.5 text-sm font-bold text-white disabled:opacity-50">Release corrections</button>}
                    {exam.status === 'published' && <>
                      <button onClick={() => setIsNotifyingGuardians(exam)} className="min-h-10 rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-blue-700"><Send size={12} className="mr-1 inline"/>Notify guardians</button>
                      <button disabled={savingAction} onClick={() => handleChangeExamStatus(exam, 'closed')} className="min-h-11 rounded-lg bg-slate-700 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-50">Close exam</button>
                    </>}
                    <button onClick={() => { setSelectedExamForResults(exam.id); setActiveSection('Results & Analytics'); }} className="col-span-2 min-h-10 rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold text-slate-700">View results & analytics</button>
                  </div>
                </article>;
              })}
            </div>
            {/* Desktop examinations table */}
            <div className="hidden max-h-[60dvh] min-w-0 overflow-x-auto overflow-y-auto overscroll-contain sm:block">
              <table className="min-w-[1000px] w-full text-left text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                  <tr>
                    <th className="py-3 px-4">Examination</th>
                    <th className="py-2.5 px-3">Subject</th>
                    <th className="py-2.5 px-3">Duration</th>
                    <th className="py-2.5 px-3">Audience / Rules</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {examsState.loading ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        Loading assessments...
                      </td>
                    </tr>
                  ) : !paginatedExams.length ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        {examsState.error ? 'Unable to load examinations.' : 'No examinations found.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedExams.map(exam => {
                      const sub = subjectsState.data.find(s => s.id === exam.subject_id);
                      return (
                        <tr key={exam.id} className="hover:bg-slate-50/80 transition">
                          <td className="py-2.5 px-3 font-semibold text-[#111A43]">{exam.title}</td>
                          <td className="py-2.5 px-3 text-slate-600">{sub?.name || 'General'}</td>
                          <td className="py-2.5 px-3 text-slate-600">{exam.duration_minutes} mins</td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {exam.restricted ? (
                              <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                                <Users size={12} /> Restricted Roster
                              </span>
                            ) : (
                              <span className="text-slate-500">Open to enrolled students</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                exam.status === 'published'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : exam.status === 'draft'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {exam.status}
                            </span>
                          </td>
                          <td className="min-w-[420px] py-3 px-4 text-right align-top">
                            <div className="ml-auto flex max-w-[440px] flex-wrap items-center justify-end gap-2">
                              {exam.status === 'draft' && (
                                <>
                                  <button
                                    onClick={() => {
                                      setCorrectionPolicyExam(exam);
                                      setCorrectionMode(exam.correction_release_mode || 'after_close');
                                      setCorrectionReleaseAt(exam.corrections_release_at ? exam.corrections_release_at.slice(0, 16) : '');
                                    }}
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-[#111A43] hover:bg-slate-50"
                                  >
                                    Corrections
                                  </button>
                                  <button
                                    onClick={() => {
                                      setIsSchedulingExam(exam);
                                      setScheduleForm({
                                        opensAt: exam.opens_at ? exam.opens_at.slice(0, 16) : '',
                                        closesAt: exam.closes_at ? exam.closes_at.slice(0, 16) : ''
                                      });
                                    }}
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Schedule
                                  </button>
                                  <button
                                    onClick={() => handleOpenEligibility(exam)}
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Eligibility
                                  </button>
                                  <button
                                    disabled={savingAction}
                                    onClick={() => handleChangeExamStatus(exam, 'published')}
                                    className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                                  >
                                    Publish
                                  </button>
                                </>
                              )}

                              {exam.status === 'closed' && <button disabled={savingAction} onClick={()=>void handlePublishResults(exam,!exam.results_published_at)} className={'rounded px-2 py-1 text-[11px] font-bold text-white disabled:opacity-50 '+(exam.results_published_at?'bg-slate-600':'bg-[#111A43]')}>{exam.results_published_at?'Hide results':'Publish results'}</button>}
                              {exam.status === 'closed' && exam.correction_release_mode === 'manual' && !exam.corrections_released_at && (
                                <button disabled={savingAction} onClick={() => handleReleaseCorrections(exam)} className="rounded bg-[#C62839] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#a82230] disabled:opacity-50">Release corrections</button>
                              )}

                              {exam.status === 'published' && (
                                <>
                                  <button
                                    onClick={() => setIsNotifyingGuardians(exam)}
                                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 flex items-center gap-1"
                                  >
                                    <Send size={11} />
                                    <span>Notify</span>
                                  </button>
                                  <button
                                    disabled={savingAction}
                                    onClick={() => handleChangeExamStatus(exam, 'closed')}
                                    className="rounded bg-slate-700 px-2 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                                  >
                                    Close
                                  </button>
                                </>
                              )}

                              <button
                                onClick={() => {
                                  setSelectedExamForResults(exam.id);
                                  setActiveSection('Results & Analytics');
                                }}
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                Results
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
              <span>
                {filteredExams.length} examinations · Page {currentPage} of {totalPages}
              </span>
              <div className="flex gap-1.5">
                <button
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage(v => Math.max(1, v - 1))}
                  className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage(v => Math.min(totalPages, v + 1))}
                  className="rounded-md border border-slate-200 p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </footer>
          </div>
        )}

        {/* SECTION 4: CANDIDATES */}
        {activeSection === 'Candidates' && (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#F8F9FC] p-3 pb-4 sm:p-5">
            <div className="mx-auto w-full max-w-6xl space-y-5">
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
                <div className="border-b border-slate-100 bg-gradient-to-r from-[#111A43] to-[#202D63] px-4 py-4 text-white sm:px-5">
                  <div className="flex items-start gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/10"><Users size={20}/></span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-white/65">Candidate directory</p>
                      <h2 className="mt-1 text-base font-extrabold sm:text-lg">Find a verified student</h2>
                      <p className="mt-1 max-w-xl text-[11px] leading-5 text-white/75">Look up enrolled student accounts using a name. Search results confirm registry presence; examination access is managed separately in each examination's eligibility settings.</p>
                    </div>
                  </div>
                </div>
                <div className="p-3 sm:p-5">
                  <label className="mb-2 block text-[11px] font-bold text-slate-700" htmlFor="cbt-candidate-search">Search by student name</label>
                  <div className="relative max-w-2xl">
                    <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input id="cbt-candidate-search" type="text" value={studentSearchInput} onChange={e => setStudentSearchInput(e.target.value)} placeholder="Enter at least 2 characters…" className="min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-10 pr-3 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition focus:border-[#111A43] focus:bg-white focus:ring-4 focus:ring-[#111A43]/5"/>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[10px] text-slate-400">Searches the verified student registry</p>
                    {searchedStudents.length > 0 && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">{searchedStudents.length} matching candidate{searchedStudents.length === 1 ? '' : 's'}</span>}
                  </div>
                </div>
              </section>

              {searchingStudents && <div className="rounded-xl border border-slate-200 bg-white px-4 py-5 text-center text-xs font-medium text-slate-500"><span className="mr-2 inline-block size-2 animate-pulse rounded-full bg-[#C62839]"/>Searching the verified registry…</div>}
              {studentSearchError && !searchingStudents && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">{studentSearchError}</div>}

              {searchedStudents.length > 0 && (
                <>
                <div className="mt-2 grid gap-2 sm:hidden" aria-label="Verified candidate search results">
                  {searchedStudents.map(std => (
                    <article key={std.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#111A43]/10 text-xs font-bold text-[#111A43]">{String(std.full_name || 'S').trim().charAt(0).toUpperCase()}</div>
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-[#111A43]">{std.full_name}</p>
                        <p className="mt-0.5 break-all font-mono text-[10px] text-slate-500">{std.id}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">Verified</span>
                    </article>
                  ))}
                </div>
                <div className="mt-2 hidden overflow-x-auto rounded-xl border border-slate-200 sm:block">
                  <table className="min-w-[620px] w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600">
                      <tr>
                        <th className="py-2 px-3">Student Name</th>
                        <th className="py-2 px-3">Student ID</th>
                        <th className="py-2 px-3 text-right">Verification Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {searchedStudents.map(std => (
                        <tr key={std.id} className="hover:bg-slate-50">
                          <td className="py-2 px-3 font-semibold text-[#111A43]">{std.full_name}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{std.id}</td>
                          <td className="py-2 px-3 text-right">
                            <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              Verified
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                </>
              )}

              {!searchingStudents && !studentSearchError && studentSearchInput.trim().length >= 2 && !searchedStudents.length && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center">
                  <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Search size={19}/></span>
                  <p className="mt-3 text-sm font-bold text-[#111A43]">No matching candidates</p>
                  <p className="mt-1 text-xs text-slate-500">No verified student was found for “{studentSearchInput}”. Try another name or spelling.</p>
                </div>
              )}
              {!studentSearchInput.trim() && !searchedStudents.length && !searchingStudents && (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white px-5 py-9 text-center">
                  <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-[#111A43]/5 text-[#111A43]"><Users size={19}/></span>
                  <p className="mt-3 text-sm font-bold text-[#111A43]">Candidate search is ready</p>
                  <p className="mt-1 text-xs text-slate-500">Enter a student's name above to view their verified registry record.</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* SECTION 5: RESULTS & ANALYTICS */}
        {activeSection === 'Results & Analytics' && (
          <div className="flex min-w-0 flex-1 flex-col overflow-visible lg:min-h-0 lg:overflow-hidden">
            {/* Exam Selector Bar */}
            <div className="flex shrink-0 flex-col items-stretch justify-between gap-3 border-b border-slate-200 bg-slate-50/50 p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <span className="text-xs font-semibold text-slate-600">Select Examination:</span>
                <select
                  value={selectedExamForResults}
                  onChange={e => setSelectedExamForResults(e.target.value)}
                  className="min-h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#111A43] sm:w-auto sm:py-1.5"
                >
                  {examsState.data.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.title} ({e.status})
                    </option>
                  ))}
                  {!examsState.data.length && <option value="">No examinations available</option>}
                </select>
              </div>
            </div>
{/* Analytics KPI Ribbon (Derived purely from authentic database records) */}
            {resultsAnalytics && (
              <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-slate-200 bg-slate-50/40 p-3 sm:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <p className="text-[10px] text-slate-500">Submitted Attempts</p>
                  <p className="text-base font-extrabold text-[#111A43]">{resultsAnalytics.totalSubmitted}</p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <p className="text-[10px] text-slate-500">Average Score</p>
                  <p className="text-base font-extrabold text-[#111A43]">
                    {resultsAnalytics.averageScore !== null ? resultsAnalytics.averageScore : '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <p className="text-[10px] text-slate-500">Score Range (Min - Max)</p>
                  <p className="text-base font-extrabold text-[#111A43]">
                    {resultsAnalytics.lowestScore !== null && resultsAnalytics.highestScore !== null
                      ? `${resultsAnalytics.lowestScore} – ${resultsAnalytics.highestScore}`
                      : '—'}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                  <p className="text-[10px] text-slate-500">
                    Pass Rate (≥ {stationSettings.defaultPassMark}%)
                  </p>
                  <p className="text-base font-extrabold text-emerald-700">
                    {resultsAnalytics.passRate !== null ? `${resultsAnalytics.passRate}%` : '—'}
                  </p>
                </div>
              </div>
            )}

            {/* Results visualisation — derived only from scored submissions */}
            {!resultsState.loading && resultRows.length > 0 && scoredAnalytics !== null && (scoredAnalytics.validScoredCount ?? 0) > 0 && (
              <div className="grid shrink-0 gap-3 border-b border-slate-200 bg-white p-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(220px,0.8fr)] sm:p-4">
                <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-extrabold text-[#111A43] sm:text-sm">Score distribution</h3>
                      <p className="mt-0.5 text-[10px] text-slate-500">Share of scored submissions by percentage band</p>
                    </div>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-600">{scoredAnalytics.validScoredCount} scored</span>
                  </div>
                  {(() => {
                    const bands = [
                      { label: '0–39%', min: 0, max: 40 },
                      { label: '40–49%', min: 40, max: 50 },
                      { label: '50–59%', min: 50, max: 60 },
                      { label: '60–69%', min: 60, max: 70 },
                      { label: '70–100%', min: 70, max: 101 }
                    ];
                    const scored = resultRows.filter((row: ResultRecord) => row.score !== null && row.total_questions !== null && row.total_questions > 0);
                    const counts = bands.map(band => scored.filter((row: ResultRecord) => {
                      const pct = ((row.score as number) / (row.total_questions as number)) * 100;
                      return pct >= band.min && pct < band.max;
                    }).length);
                    const peak = Math.max(1, ...counts);
                    return <div className="mt-4 grid grid-cols-5 items-end gap-2">
                      {bands.map((band, index) => (
                        <div key={band.label} className="flex min-w-0 flex-col items-center gap-2">
                          <span className="text-[10px] font-bold tabular-nums text-slate-600">{counts[index]}</span>
                          <div className="flex h-24 w-full items-end overflow-hidden rounded-md bg-slate-100 sm:h-28">
                            <div className="w-full rounded-t-md bg-[#111A43] transition-all" style={{ height: (counts[index] / peak * 100) + '%' }} />
                          </div>
                          <span className="whitespace-nowrap text-[9px] font-semibold text-slate-500 sm:text-[10px]">{band.label}</span>
                        </div>
                      ))}
                    </div>;
                  })()}
                </section>
                <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
                  <h3 className="text-xs font-extrabold text-[#111A43] sm:text-sm">Pass mark breakdown</h3>
                  <p className="mt-0.5 text-[10px] text-slate-500">Compared with the {stationSettings.defaultPassMark}% pass mark</p>
                  <div className="mt-5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-3xl font-extrabold tracking-tight text-emerald-700">{scoredAnalytics.passRate ?? 0}%</p>
                      <p className="mt-1 text-[10px] text-slate-500">Pass rate</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold tabular-nums text-[#111A43]">{scoredAnalytics.passCount} / {scoredAnalytics.validScoredCount}</p>
                      <p className="mt-1 text-[10px] text-slate-500">Candidates passed</p>
                    </div>
                  </div>
                  <div className="mt-4 h-3 overflow-hidden rounded-full bg-rose-100">
                    <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: (scoredAnalytics.passRate ?? 0) + '%' }} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] font-medium">
                    <span className="text-emerald-700">Passed: {scoredAnalytics.passCount}</span>
                    <span className="text-rose-700">Below mark: {scoredAnalytics.validScoredCount - scoredAnalytics.passCount}</span>
                  </div>
                </section>
              </div>
            )}

            {/* Results Table */}
            <div className="min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-auto">
              {resultsState.loading ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading assessment results...</div>
              ) : !resultsState.data?.results?.length ? (
                <div className="p-12 text-center text-slate-400">
                  <Award size={32} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-xs font-semibold text-slate-600">
                    {resultsState.error ? 'Results unavailable.' : 'No submitted attempts recorded yet.'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {resultsState.error
                      ? 'Check your staff permissions or retry loading the assessment results.'
                      : 'Results appear here once enrolled candidates begin and submit their CBT examination sessions.'}
                  </p>
                </div>
              ) : (
                <>
                <div className="grid gap-2 p-3 sm:hidden">
                  {resultsState.data.results.map((r, i) => {
                    const hasQuestions = r.total_questions !== null && r.total_questions > 0;
                    const pct = hasQuestions && r.score !== null ? Math.round((r.score / (r.total_questions as number)) * 100) : null;
                    const passed = pct !== null && pct >= stationSettings.defaultPassMark;
                    return (
                      <article key={i} className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="break-words text-sm font-bold text-[#111A43]">{r.student_name || 'Enrolled Candidate'}</p>
                            <p className="mt-0.5 break-all font-mono text-[10px] text-slate-400">{r.student_account_id}</p>
                          </div>
                          <span className={"shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold " + (pct === null ? "bg-slate-100 text-slate-500" : passed ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{pct === null ? 'No score' : pct + '%'}</span>
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className={"rounded-full px-2 py-1 text-[10px] font-bold " + (pct === null ? "bg-slate-100 text-slate-600" : passed ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{pct === null ? 'Not graded' : passed ? 'PASS' : 'BELOW PASS MARK'}</span>
                          <span className="text-[10px] font-semibold text-slate-500">Pass mark: {stationSettings.defaultPassMark}%</span>
                        </div>
                        {pct !== null && <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="Candidate percentage score" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, pct))}><div className={"h-full rounded-full " + (passed ? "bg-emerald-500" : "bg-rose-500")} style={{ width: Math.max(0, Math.min(100, pct)) + '%' }} /></div>}
                        <div className="mt-3 grid grid-cols-2 gap-2">
                          <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Score</p><p className="text-sm font-bold text-[#111A43]">{r.score ?? '—'} / {r.total_questions ?? '—'}</p></div>
                          <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Submitted</p><p className="break-words text-xs font-semibold text-slate-700">{r.submitted_at ? new Date(r.submitted_at).toLocaleString() : '—'}</p></div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto sm:block">
                <table className="min-w-[620px] w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Candidate</th>
                      <th className="py-2.5 px-3">Score</th>
                      <th className="py-2.5 px-3">Total Questions</th>
                      <th className="py-2.5 px-3">Percentage</th>
                      <th className="py-2.5 px-3">Submission Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {resultsState.data.results.map((r, i) => {
                      const hasQuestions = r.total_questions !== null && r.total_questions > 0;
                      const pct = hasQuestions && r.score !== null ? Math.round((r.score / (r.total_questions as number)) * 100) : null;
                      return (
                        <tr key={i} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-[#111A43]">{r.student_name || 'Enrolled Candidate'}</p>
                            <p className="font-mono text-[10px] text-slate-400">{r.student_account_id}</p>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-[#111A43]">{r.score ?? '—'}</td>
                          <td className="py-2.5 px-3 text-slate-600">{r.total_questions ?? '—'}</td>
                          <td className="py-2.5 px-3">
                            {pct !== null ? (
                              <span
                                className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  pct >= stationSettings.defaultPassMark
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {pct}%
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">
                            {r.submitted_at ? new Date(r.submitted_at).toLocaleString() : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* SECTION 6: CBT SETTINGS */}
        {activeSection === 'CBT Settings' && (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#F8F9FC] p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">
            <div className="mx-auto w-full max-w-6xl space-y-5 sm:space-y-6">
              <div>
                <h2 className="text-base font-bold text-[#111A43]">CBT Settings</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Set your usual exam defaults and see how examination rules and student monitoring work.
                </p>
              </div>

              {/* Rules applied to every examination */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Lock size={16} className="text-[#111A43]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#111A43]">
                    Rules that protect every examination
                  </h3>
                </div>
                <p className="text-[11px] text-slate-500">
                  These rules are handled automatically by the system. You do not need to turn them on here.
                </p>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                    <p className="font-semibold text-slate-800">One attempt per student</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Each student can take a particular examination only once.
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                    <p className="font-semibold text-slate-800">Exam time limit</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      The countdown is controlled by the system. An attempt ends when its allowed time runs out.
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                    <p className="font-semibold text-slate-800">Opening and closing time</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Students can only start an examination during the dates and times set for it.
                    </p>
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                    <p className="font-semibold text-slate-800">Who can take an exam</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      You can limit an examination to selected students when setting its access list.
                    </p>
                  </div>
                </div>
              </div>

              {/* Defaults saved in this browser */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Settings size={16} className="text-[#C62839]" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#C62839]">
                    Your usual exam defaults
                  </h3>
                </div>
                <p className="text-[11px] text-slate-500">
                  These are starting values for you on this browser. They help when creating a new exam; they do not change exams that have already been created or published.
                </p>

                <form onSubmit={handleSaveStationSettings} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block space-y-1 font-semibold text-slate-700">
                      <span>Pass mark (%)</span>
                      <input
                        type="number"
                        min={10}
                        max={100}
                        value={stationSettings.defaultPassMark}
                        onChange={e =>
                          setStationSettings(v => ({ ...v, defaultPassMark: Number(e.target.value) }))
                        }
                        className="min-h-12 w-full rounded-lg border border-slate-200 bg-white p-3 text-base font-medium focus:border-[#111A43] focus:outline-hidden"
                      />
                      <span className="text-[10px] font-normal text-slate-400">
                        Used when showing pass rates in examination results.
                      </span>
                    </label>

                    <label className="block space-y-1 font-semibold text-slate-700">
                      <span>Usual exam duration (minutes)</span>
                      <input
                        type="number"
                        min={10}
                        max={240}
                        value={stationSettings.defaultDurationMinutes}
                        onChange={e =>
                          setStationSettings(v => ({ ...v, defaultDurationMinutes: Number(e.target.value) }))
                        }
                        className="w-full rounded-lg border border-slate-200 p-2 focus:border-[#111A43] focus:outline-hidden"
                      />
                      <span className="text-[10px] font-normal text-slate-400">
                        This time is filled in automatically when you create a new exam. You can change it for each exam.
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="min-h-12 w-full rounded-lg bg-[#111A43] px-4 py-3 font-bold text-white hover:bg-[#1c2965] transition sm:w-auto"
                  >
                    Save my defaults
                  </button>
                </form>
              </div>

              {/* Student exam experience and monitoring */}
              <div className="min-w-0 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-2 sm:p-4">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-700" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                    What happens during an exam
                  </h3>
                </div>
                <p className="text-[11px] text-emerald-800">
                  These features are already connected to the student examination page.
                </p>
                <ul className="list-disc pl-5 text-xs text-emerald-900 space-y-1">
                  <li><strong>Question order:</strong> Questions can appear in a different order for each student. The order stays the same for that student if they refresh the page.</li>
                  <li><strong>Answer order:</strong> Answer choices can be mixed for each student, while answers are still marked correctly.</li>
                  <li><strong>When scores appear:</strong> You can keep scores hidden until the examination closes.</li>
                  <li><strong>Student activity:</strong> The monitoring page records whether a student is still active, their current question and when they switch away from the exam screen. A screen-switch alert is only a warning; it does not by itself prove cheating.</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 7: LIVE MONITORING DESK */}
        {activeSection === 'Live Monitoring Desk' && (
          <div className="flex min-w-0 flex-1 flex-col overflow-visible lg:min-h-0 lg:overflow-hidden">
            {/* Monitoring Header & Controls */}
            <div className="flex shrink-0 flex-col items-stretch justify-between gap-3 border-b border-slate-200 bg-slate-50/50 p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <span className="text-xs font-semibold text-slate-700">Active Examination:</span>
                <select
                  value={monitoringExamId}
                  onChange={e => setMonitoringExamId(e.target.value)}
                  className="min-h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#111A43] sm:w-auto sm:py-1.5"
                >
                  {examsState.data.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.title} ({e.status})
                    </option>
                  ))}
                  {!examsState.data.length && <option value="">No examinations created</option>}
                </select>

              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <span className={`h-2 w-2 rounded-full ${activeSessionCount > 0 ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'}`} />
                <span className="text-xs font-medium text-slate-600">
                  {activeSessionCount} active · {attemptsState.data.length} total attempts
                </span>
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-2 border-b border-slate-200 bg-[#F8F9FC] p-3 sm:grid-cols-4">
              <div className="rounded-xl border border-blue-100 bg-white p-3">
                <div className="flex items-center gap-2 text-blue-700"><span className="size-2 rounded-full bg-blue-500 animate-pulse"/><span className="text-[10px] font-bold uppercase tracking-wide">In progress</span></div>
                <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111A43]">{activeSessionCount}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">Active candidate sessions</p>
              </div>
              <div className="rounded-xl border border-emerald-100 bg-white p-3">
                <div className="flex items-center gap-2 text-emerald-700"><CheckCircle2 size={13}/><span className="text-[10px] font-bold uppercase tracking-wide">Submitted</span></div>
                <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111A43]">{attemptsState.data.filter(attempt => attempt.status === 'submitted' || attempt.status === 'expired').length}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">Completed or auto-finalised</p>
              </div>
              <div className="rounded-xl border border-rose-100 bg-white p-3">
                <div className="flex items-center gap-2 text-rose-700"><Clock size={13}/><span className="text-[10px] font-bold uppercase tracking-wide">Time expired</span></div>
                <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111A43]">{attemptsState.data.filter(attempt => attempt.status === 'time-expired').length}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">Expired without submission</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-center gap-2 text-slate-600"><Radio size={13}/><span className="text-[10px] font-bold uppercase tracking-wide">All attempts</span></div>
                <p className="mt-2 text-2xl font-extrabold tabular-nums text-[#111A43]">{attemptsState.data.length}</p>
                <p className="mt-0.5 text-[10px] text-slate-400">Recorded for this examination</p>
              </div>
            </div>

            {selectedMonitoringAttemptId && (
              <section className="shrink-0 border-b border-slate-200 bg-white p-3 sm:p-4" aria-live="polite">
                <div className="flex items-center justify-between gap-3">
                  <div><h3 className="text-sm font-bold text-[#111A43]">Candidate activity history</h3><p className="text-xs text-slate-500">Recent saved events for the selected attempt.</p></div>
                  <button type="button" onClick={()=>{setSelectedMonitoringAttemptId('');setMonitoringEvents([]);}} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">Close</button>
                </div>
                {monitoringEventsLoading ? <p className="py-4 text-xs text-slate-500">Loading activity…</p> : !monitoringEvents.length ? <p className="py-4 text-xs text-slate-500">No activity events have been recorded for this attempt.</p> : (
                  <ol className="mt-3 max-h-56 space-y-2 overflow-y-auto">
                    {monitoringEvents.map(event=><li key={event.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
                      <div><p className="text-xs font-semibold text-slate-800">{event.event_type.replaceAll('_',' ')}</p>
                        {event.event_data && Object.keys(event.event_data).length>0 && <p className="mt-0.5 text-[11px] text-slate-500">{Object.entries(event.event_data).map(([key,value])=>key+': '+String(value)).join(' · ')}</p>}
                      </div><time className="text-[11px] text-slate-500">{new Date(event.occurred_at).toLocaleString()}</time>
                    </li>)}
                  </ol>
                )}
              </section>
            )}

            {liveMediaAttemptId && (
              <section className="shrink-0 border-b border-slate-200 bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><h3 className="text-sm font-bold text-[#111A43]">Live candidate media</h3><p className="text-xs text-slate-500">Candidate-approved camera and screen stream · {liveMediaState}</p></div>
                  <button type="button" onClick={()=>void stopLiveMedia(true)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">End viewing</button>
                </div>
                <video ref={liveMediaVideoRef} autoPlay playsInline className="mt-3 aspect-video max-h-[360px] w-full rounded-xl bg-slate-950 object-contain"/>
                <p className="mt-2 text-[11px] text-slate-500">The candidate can stop sharing at any time. Streams are not recorded.</p>
              </section>
            )}
            {/* Attempts Live Table */}
            <div className="min-h-0 min-w-0 flex-1 overflow-x-auto overflow-y-auto">
              {attemptsState.loading ? (
                <div className="p-8 text-center text-xs text-slate-400">Loading session attempts...</div>
              ) : !attemptsState.data.length ? (
                <div className="p-12 text-center text-slate-400">
                  <Radio size={32} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-xs font-semibold text-slate-600">
                    {attemptsState.error ? 'Session data unavailable.' : 'No active or recorded attempts found for this examination.'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {attemptsState.error
                      ? 'Please check your staff permissions or retry loading candidate sessions.'
                      : 'When enrolled candidates click "Start Assessment" in their portal, their attempts will appear here.'}
                  </p>
                </div>
              ) : (
                <>
                <div className="grid gap-2 p-3 sm:hidden">
                  {attemptsState.data.map(attempt => {
                    const autoFinalized = attempt.status === 'expired';
                    const submitted = attempt.status === 'submitted' || autoFinalized;
                    const expired = attempt.status === 'time-expired';
                    const status = autoFinalized ? 'Expired (Auto-Finalized)' : submitted ? 'Submitted' : expired ? 'Time Expired (Unsubmitted)' : 'In Progress';
                    const statusClass = autoFinalized ? 'bg-slate-100 text-slate-700' : submitted ? 'bg-emerald-50 text-emerald-700' : expired ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700';
                    return <article key={attempt.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs">
                      <div className="flex min-w-0 items-start justify-between gap-2">
                        <div className="min-w-0"><p className="break-words text-sm font-bold text-[#111A43]">{attempt.student_name || 'Enrolled Candidate'}</p><p className="mt-0.5 break-all font-mono text-[10px] text-slate-400">{attempt.student_account_id}</p></div>
                        <span className={"shrink-0 rounded-full px-2 py-1 text-[10px] font-bold " + statusClass}>{status}</span>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Session started</p><p className="text-xs font-semibold text-slate-700">{attempt.started_at ? new Date(attempt.started_at).toLocaleTimeString() : '—'}</p></div>
                        <div className="rounded-lg bg-slate-50 p-2"><p className="text-[10px] text-slate-500">Timer expiry</p><p className="text-xs font-semibold text-slate-700">{attempt.expires_at ? new Date(attempt.expires_at).toLocaleTimeString() : '—'}</p></div>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-slate-100 pt-2 text-xs">
                        <div><p className="text-slate-500">Connection</p><strong className={attempt.connection_state==='Connected'?'text-emerald-700':attempt.connection_state==='No recent signal'?'text-amber-700':'text-slate-700'}>{attempt.connection_state||'Not recorded'}</strong></div>
                        <div><p className="text-slate-500">Last answer save</p><strong className="text-slate-700">{attempt.last_saved_at?new Date(attempt.last_saved_at).toLocaleTimeString():'Not recorded'}</strong></div>
                        <div><p className="text-slate-500">Time remaining</p><strong className="text-slate-700">{attempt.status==='in-progress'?Math.floor((attempt.remaining_seconds||0)/60)+'m '+((attempt.remaining_seconds||0)%60)+'s':'—'}</strong></div>
                        <div><p className="text-slate-500">Last heartbeat</p><strong className="text-slate-700">{attempt.last_heartbeat_at?new Date(attempt.last_heartbeat_at).toLocaleTimeString():'Not received'}</strong></div>
                        <div><p className="text-slate-500">Focus losses</p><strong className="text-slate-700">{attempt.tab_focus_lost_count??'Not recorded'}</strong></div>
                        <div><p className="text-slate-500">Camera</p><strong>{attempt.camera_status||'Not requested'}</strong></div>
                        <div><p className="text-slate-500">Screen sharing</p><strong>{attempt.screen_share_status||'Not requested'}</strong></div>
                        <div className="col-span-2"><p className="text-slate-500">Last question viewed</p><strong className="text-slate-700">{attempt.current_question_index===null||attempt.current_question_index===undefined?'Not recorded':'Question '+(attempt.current_question_index+1)}</strong></div>
                        <button type="button" onClick={()=>void loadMonitoringEvents(attempt.id)} className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-semibold text-[#111A43] hover:bg-slate-50">View candidate activity</button>
                        {attempt.status==='in-progress'&&<button type="button" onClick={()=>void startLiveMedia(attempt)} className="col-span-2 rounded-lg bg-[#111A43] px-3 py-2 text-left text-xs font-semibold text-white">View consented live camera / screen</button>}
                        <div className="col-span-2"><p className="text-slate-500">Recorded score</p><strong className="text-[#111A43]">{submitted && attempt.score !== null && attempt.total_questions !== null ? String(attempt.score) + ' / ' + String(attempt.total_questions) : '—'}</strong></div>
                      </div>
                    </article>;
                  })}
                </div>
                <div className="hidden overflow-x-auto sm:block">
                <table className="min-w-[620px] w-full text-left text-xs">
                  <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-600 uppercase">
                    <tr>
                      <th className="py-2.5 px-3">Candidate</th>
                      <th className="py-2.5 px-3">Session Start</th>
                      <th className="py-2.5 px-3">Timer Expiry</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Connection</th>
                      <th className="py-2.5 px-3">Last answer save</th>
                      <th className="py-2.5 px-3">Time left</th>
                      <th className="py-2.5 px-3">Last heartbeat</th>
                      <th className="py-2.5 px-3 text-right">Focus losses</th>
                      <th className="py-2.5 px-3">Camera</th>
                      <th className="py-2.5 px-3">Screen share</th>
                      <th className="py-2.5 px-3">Question viewed</th>
                      <th className="py-2.5 px-3 text-right">Score</th>
                      <th className="py-2.5 px-3">Activity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {attemptsState.data.map(attempt => {
                      const isOverdueFinalized = attempt.status === 'expired';
                      const isSubmitted = attempt.status === 'submitted' || isOverdueFinalized;
                      const isExpired = attempt.status === 'time-expired';

                      return (
                        <tr key={attempt.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-[#111A43]">
                              {attempt.student_name || 'Enrolled Candidate'}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400">{attempt.student_account_id}</p>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {attempt.started_at ? new Date(attempt.started_at).toLocaleTimeString() : '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">
                            {attempt.expires_at ? new Date(attempt.expires_at).toLocaleTimeString() : '—'}
                          </td>
                          <td className="py-2.5 px-3">
                            {isOverdueFinalized ? (
                              <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                Expired (Auto-Finalized)
                              </span>
                            ) : isSubmitted ? (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                Submitted
                              </span>
                            ) : isExpired ? (
                              <span className="inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                Time Expired (Unsubmitted)
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-blue-600 animate-ping" />
                                In Progress
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3"><span className={attempt.connection_state==='Connected'?'font-semibold text-emerald-700':attempt.connection_state==='No recent signal'?'font-semibold text-amber-700':'text-slate-600'}>{attempt.connection_state||'—'}</span></td>
                          <td className="py-2.5 px-3 text-slate-600">{attempt.last_saved_at?new Date(attempt.last_saved_at).toLocaleTimeString():'—'}</td>
                          <td className="py-2.5 px-3 tabular-nums text-slate-600">{attempt.status==='in-progress'?Math.floor((attempt.remaining_seconds||0)/60)+'m '+((attempt.remaining_seconds||0)%60)+'s':'—'}</td>
                          <td className="py-2.5 px-3 text-slate-600">{attempt.last_heartbeat_at?new Date(attempt.last_heartbeat_at).toLocaleTimeString():'Not received'}</td>
                          <td className="py-2.5 px-3 text-right text-slate-600">{attempt.tab_focus_lost_count??'—'}</td>
                          <td className="py-2.5 px-3 text-slate-600">{attempt.camera_status||'Not requested'}</td>
                          <td className="py-2.5 px-3 text-slate-600">{attempt.screen_share_status||'Not requested'}</td>
                          <td className="py-2.5 px-3 text-slate-600">{attempt.current_question_index===null||attempt.current_question_index===undefined?'—':attempt.current_question_index+1}</td>
                          <td className="py-2.5 px-3"><div className="flex flex-col items-start gap-1"><button type="button" onClick={()=>void loadMonitoringEvents(attempt.id)} className="font-semibold text-[#111A43] underline underline-offset-2">View activity</button>{attempt.status==='in-progress'&&<button type="button" onClick={()=>void startLiveMedia(attempt)} className="font-semibold text-[#111A43] underline underline-offset-2">View live media</button>}</div></td>
                          <td className="py-2.5 px-3 text-right font-bold text-[#111A43]">
                            {isSubmitted && attempt.score !== null && attempt.total_questions !== null
                              ? `${attempt.score} / ${attempt.total_questions}`
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                </div>
                </>
              )}
            </div>
          
          </div>
        )}
      {activeSection === 'Examinations' && (
        <section className="mx-2 mt-2 mb-3 min-w-0 shrink-0 overflow-visible rounded-xl border border-slate-200 bg-white p-4 sm:mx-3 sm:p-5">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <h3 className="break-words text-base font-bold leading-6 text-[#111A43]">External question paper versions</h3>
              <p className="mt-1 max-w-2xl break-words text-sm leading-6 text-slate-600">Review, validate and publish provider-fetched examination papers. Each saved version is listed separately below.</p>
            </div>
            <button type="button" onClick={() => void fetchExternalPapers()} disabled={externalPapersLoading} className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#111A43] hover:bg-slate-50 disabled:opacity-50">{externalPapersLoading ? 'Refreshing…' : 'Refresh versions'}</button>
          </div>
          <div className="mt-4 grid min-w-0 gap-3">
            {externalPapersLoading ? (
              <p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">Loading paper versions…</p>
            ) : externalPapers.length === 0 ? (
              <p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">No external question papers have been prepared yet. Prepared papers will appear here with their version, exam type, question count and review actions.</p>
            ) : externalPapers.map(p => (
              <article key={p.id} className="grid min-w-0 gap-4 rounded-xl border border-slate-200 p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                <div className="min-w-0 space-y-2">
                  <h4 className="break-words text-base font-semibold leading-6 text-[#111A43]">Version {p.version} <span className="text-slate-400">·</span> {String(p.exam_type || 'Examination').replace(/_/g, ' ').toUpperCase()}</h4>
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5 text-xs">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{p.question_count} questions</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 capitalize text-slate-600">{p.status}</span>
                    <time className="max-w-full break-words self-center text-slate-500">{p.created_at ? new Date(p.created_at).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }) : 'Date unavailable'}</time>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap gap-2 md:justify-end">
                  {p.status === 'draft' && <button type="button" disabled={savingAction} onClick={() => void validateExternalPaper(p.id)} className="min-h-9 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-[#111A43] disabled:opacity-50">Validate paper</button>}
                  {p.status === 'validated' && <button type="button" disabled={savingAction} onClick={() => void publishExternalPaper(p.assessment_id)} className="min-h-9 rounded-lg bg-[#111A43] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Publish examination</button>}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      </main>

      {isMobileFiltersOpen && (activeSection === 'Question Bank' || activeSection === 'Examinations') && (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:hidden" onClick={() => setIsMobileFiltersOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="cbt-mobile-filters-title" className="w-full max-h-[82dvh] overflow-y-auto rounded-t-[22px] bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-slate-200"/>
            <header className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3"><div><h2 id="cbt-mobile-filters-title" className="text-base font-extrabold text-[#111A43]">Filter {activeSection === 'Question Bank' ? 'questions' : 'examinations'}</h2><p className="mt-1 text-[11px] text-slate-500">Narrow the list using the options below.</p></div><button type="button" onClick={() => setIsMobileFiltersOpen(false)} aria-label="Close filters" className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"><X size={17}/></button></header>
            <div className="space-y-4">
              <label className="block"><span className="mb-1.5 block text-xs font-bold text-slate-700">Search</span><div className="relative"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input type="search" value={searchQuery} onChange={event => {setSearchQuery(event.target.value);setCurrentPage(1);}} placeholder={activeSection === 'Question Bank' ? 'Search question text, topic or source' : 'Search examination title'} className="min-h-12 w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#111A43] focus:outline-none focus:ring-4 focus:ring-[#111A43]/5"/></div></label>
              <label className="block"><span className="mb-1.5 block text-xs font-bold text-slate-700">Subject</span><select value={selectedSubjectFilter} onChange={event => {setSelectedSubjectFilter(event.target.value);setCurrentPage(1);}} className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"><option value="all">All subjects</option>{subjectsState.data.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
              <label className="block"><span className="mb-1.5 block text-xs font-bold text-slate-700">{activeSection === 'Question Bank' ? 'Review status' : 'Publication status'}</span><select value={statusFilter} onChange={event => {setStatusFilter(event.target.value);setCurrentPage(1);}} className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800"><option value="all">All statuses</option>{activeSection === 'Question Bank' ? <><option value="published">Published</option><option value="draft">Draft</option><option value="ready">Ready to publish</option><option value="needs_review">Needs review</option></> : <><option value="published">Published</option><option value="draft">Draft</option><option value="closed">Closed</option></>}</select></label>
            </div>
            <div className="mt-5 flex gap-2 border-t border-slate-100 pt-4"><button type="button" onClick={() => {setSearchQuery('');setSelectedSubjectFilter('all');setStatusFilter('all');setCurrentPage(1);}} className="min-h-11 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-700">Clear filters</button><button type="button" onClick={() => setIsMobileFiltersOpen(false)} className="min-h-11 flex-1 rounded-xl bg-[#111A43] px-3 text-sm font-bold text-white">Show results</button></div>
          </section>
        </div>
      )}
      {/* Mobile quick actions */}
      {isMobileActionsOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/55 p-0 sm:hidden" onClick={() => setIsMobileActionsOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="cbt-mobile-actions-title" className="w-full max-h-[80dvh] overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div><h2 id="cbt-mobile-actions-title" className="text-base font-bold text-[#111A43]">CBT Actions</h2><p className="mt-0.5 text-[11px] text-slate-500">Choose what you want to do.</p></div>
              <button type="button" onClick={() => setIsMobileActionsOpen(false)} aria-label="Close actions" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X size={19}/></button>
            </div>
            <div className="grid grid-cols-1 gap-2">
              <button type="button" onClick={() => { setProviderTargetSubject(selectedSubjectFilter === 'all' ? '' : selectedSubjectFilter); setIsProviderImportOpen(true); setIsMobileActionsOpen(false); }} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-left text-sm font-semibold text-[#111A43]"><BookOpen size={17}/>Provider Library</button>
              <button type="button" onClick={() => { setPdfSubjectId(selectedSubjectFilter === 'all' ? '' : selectedSubjectFilter); setPdfCandidates([]); setIsPdfExtractOpen(true); setIsMobileActionsOpen(false); }} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-left text-sm font-semibold text-[#C62839]"><FileQuestion size={17}/>Extract from PDF</button>
              <button type="button" onClick={() => { setIsBulkImportOpen(true); setIsMobileActionsOpen(false); }} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-left text-sm font-semibold text-slate-700"><ClipboardList size={17}/>Bulk Import</button>
              <button type="button" onClick={() => { setEditingQuestion(null); setQuestionForm({ subjectId: '', prompt: '', optionA: '', optionB: '', optionC: '', optionD: '', correctOption: 'A', explanation: '', solutionSteps: '', topic: '', subtopic: '', difficulty: 'medium', examType: '', examYear: '', questionType: 'single_choice', sourceName: '', sourceReference: '', sourceLicense: '' }); setIsCreatingQuestion(true); setIsMobileActionsOpen(false); }} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-200 px-3 text-left text-sm font-semibold text-[#111A43]"><Plus size={17}/>Add Question</button>
              <button type="button" onClick={() => { setExamForm({ title: '', subjectId: subjectsState.data[0]?.id || '', durationMinutes: stationSettings.defaultDurationMinutes || 60, questionIds: [], shuffleQuestions: false, shuffleOptions: false, hideScoreUntilClosed: false }); setIsCreatingExam(true); setIsMobileActionsOpen(false); }} className="flex min-h-11 items-center gap-3 rounded-lg bg-[#C62839] px-3 text-left text-sm font-bold text-white"><Plus size={17}/>Create Examination</button>
            </div>
          </section>
        </div>
      )}

      {/* MODAL 1: CREATE QUESTION */}
      {isCreatingQuestion && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <form
            onSubmit={handleCreateQuestion}
            className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-base font-bold text-[#111A43]">{editingQuestion ? 'Edit Question' : 'Add Question to Bank'}</h2>
              <button
                type="button"
                onClick={() => { setIsCreatingQuestion(false); setEditingQuestion(null); }}
                aria-label="Close schedule dialog"
                className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X size={18} />
              </button>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Subject
              <select
                required
                value={questionForm.subjectId}
                onChange={e => setQuestionForm(v => ({ ...v, subjectId: e.target.value }))}
                className="mt-1 min-h-12 w-full rounded-lg border border-slate-200 p-3 text-base"
              >
                <option value="">Select subject</option>
                {subjectsState.data.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Question Prompt
              <textarea
                required
                rows={3}
                minLength={10}
                value={questionForm.prompt}
                onChange={e => setQuestionForm(v => ({ ...v, prompt: e.target.value }))}
                placeholder="Enter question text..."
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
              />
            </label>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(['A', 'B', 'C', 'D'] as const).map(opt => (
                <label key={opt} className="block text-xs font-semibold text-slate-700">
                  Option {opt}
                  <input
                    required
                    value={(questionForm as any)['option' + opt]}
                    onChange={e => setQuestionForm(v => ({ ...v, ['option' + opt]: e.target.value }))}
                    placeholder={`Option ${opt} text`}
                    className="mt-1 w-full rounded-lg border border-slate-200 p-1.5 text-xs"
                  />
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Correct Option
                <select
                  value={questionForm.correctOption}
                  onChange={e =>
                    setQuestionForm(v => ({ ...v, correctOption: e.target.value as 'A' | 'B' | 'C' | 'D' }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-bold"
                >
                  <option value="A">Option A</option>
                  <option value="B">Option B</option>
                  <option value="C">Option C</option>
                  <option value="D">Option D</option>
                </select>
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Explanation (Optional)
                <input
                  value={questionForm.explanation}
                  onChange={e => setQuestionForm(v => ({ ...v, explanation: e.target.value }))}
                  placeholder="Rationale for correct answer"
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
                />
              </label>
            </div>


            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">Topic
                <input value={questionForm.topic} onChange={e => setQuestionForm(v => ({ ...v, topic: e.target.value }))} placeholder="e.g. Algebra" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-slate-700">Subtopic
                <input value={questionForm.subtopic} onChange={e => setQuestionForm(v => ({ ...v, subtopic: e.target.value }))} placeholder="e.g. Linear equations" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" />
              </label>
              <label className="block text-xs font-semibold text-slate-700">Question type
                <select value="single_choice" disabled className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
                  <option value="single_choice">Single-answer MCQ</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">Difficulty
                <select value={questionForm.difficulty} onChange={e => setQuestionForm(v => ({ ...v, difficulty: e.target.value as 'easy' | 'medium' | 'hard' }))} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                  <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">Exam type
                <select value={questionForm.examType} onChange={e => setQuestionForm(v => ({ ...v, examType: e.target.value }))} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                  <option value="">Not specified</option><option value="JAMB">JAMB / UTME</option><option value="WAEC">WAEC</option><option value="NECO">NECO</option><option value="IJMB">IJMB</option><option value="POST-UTME">Post-UTME</option>
                </select>
              </label>
              <label className="block text-xs font-semibold text-slate-700">Exam year
                <input type="number" min="1950" max="2100" value={questionForm.examYear} onChange={e => setQuestionForm(v => ({ ...v, examYear: e.target.value }))} placeholder="e.g. 2024" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" />
              </label>
            </div>
            <label className="block text-xs font-semibold text-slate-700">Worked solution steps
              <textarea rows={4} value={questionForm.solutionSteps} onChange={e => setQuestionForm(v => ({ ...v, solutionSteps: e.target.value }))} placeholder="Show the full method, calculations and reasoning step by step..." className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" />
            </label>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <h3 className="text-xs font-bold text-[#111A43]">Source &amp; provenance</h3>
              <p className="mt-0.5 text-[10px] text-slate-500">Keep the original source traceable when reviewing or correcting this question.</p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-700">Source / publisher
                  <input maxLength={200} value={questionForm.sourceName} onChange={e => setQuestionForm(v => ({ ...v, sourceName: e.target.value }))} placeholder="e.g. Original school paper" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-normal"/>
                </label>
                <label className="block text-xs font-semibold text-slate-700">Paper reference / pages
                  <input maxLength={500} value={questionForm.sourceReference} onChange={e => setQuestionForm(v => ({ ...v, sourceReference: e.target.value }))} placeholder="e.g. 2024 Physics, question 12, page 4" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-normal"/>
                </label>
                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">Permission / licence note
                  <input maxLength={160} value={questionForm.sourceLicense} onChange={e => setQuestionForm(v => ({ ...v, sourceLicense: e.target.value }))} placeholder="e.g. Original material / permission granted / licence reference" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-normal"/>
                </label>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={savingAction}
                className="w-full rounded-lg bg-[#C62839] p-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#ad2332] disabled:opacity-50"
              >
                {savingAction ? 'Saving...' : 'Save Question to Bank'}
              </button>
            </div>
          </form>
        </div>
      )}


      {isBulkImportOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <form onSubmit={handleBulkQuestionImport} className="max-h-[92dvh] w-full max-w-3xl space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <h2 className="text-base font-bold text-[#111A43]">Import Questions in Bulk</h2>
                <p className="mt-1 text-[11px] text-slate-500">Paste CSV content. Imported questions remain drafts until reviewed and published.</p>
              </div>
              <button type="button" onClick={() => setIsBulkImportOpen(false)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 text-[11px] text-slate-600">
              Required headers: <b>prompt, optionA, optionB, optionC, optionD, correctOption</b>. Optional: subjectId, explanation, questionType, topic, subtopic, difficulty, examType, examYear, solutionSteps, sourceName, sourceReference, sourceLicense. If subjectId is omitted, select a subject filter before importing.
            </div>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs text-slate-600 hover:border-[#111A43]">
              <span><strong className="block text-[#111A43]">Choose a CSV file</strong><span className="text-[10px] text-slate-500">Upload a prepared question spreadsheet exported as .csv, or paste below.</span></span>
              <span className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold">Browse file</span>
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async e => { const file=e.target.files?.[0]; if(!file)return; if(file.size>2*1024*1024){notify('CSV file must be 2 MB or smaller.','error');e.target.value='';return;} try { const content=await file.text(); parseQuestionCsv(content); setBulkCsv(content); notify(file.name+' loaded and validated.','success'); } catch(err:any) { notify(err.message||'Could not read CSV file.','error'); } e.target.value=''; }} />
            </label>
            <textarea required rows={12} value={bulkCsv} onChange={e => setBulkCsv(e.target.value)} placeholder={`prompt,optionA,optionB,optionC,optionD,correctOption,explanation,topic,difficulty,examType,examYear,solutionSteps\n"Find x if 2x + 4 = 10","2","3","4","5","B","Subtract 4, then divide by 2","Linear equations","easy","JAMB",2024,"2x=6; x=3"`} className="w-full rounded-lg border border-slate-200 p-3 font-mono text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setIsBulkImportOpen(false)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button>
              <button type="submit" disabled={savingAction || !bulkCsv.trim()} className="rounded-lg bg-[#C62839] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingAction ? 'Importing...' : 'Validate & Import'}</button>
            </div>
          </form>
        </div>
      )}


      {isPdfExtractOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <div className="max-h-[94dvh] w-full max-w-5xl space-y-4 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-5">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-bold text-[#111A43]">Extract questions from a document</h2>
                <p className="mt-1 text-xs text-slate-500">PDFs and DOCX files are supported. Extraction creates editable candidates only; nothing enters the bank until you review and import it.</p>
              </div>
              <button type="button" onClick={() => setIsPdfExtractOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button>
            </div>
            <form onSubmit={extractPdfQuestions} className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                PDF or Word question paper (DOCX, max 12 MB)
                <input type="file" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e => setPdfFile(e.target.files?.[0] || null)} className="mt-1 block w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-normal"/>
                {pdfFile && <span className="mt-1 block text-[10px] text-slate-500">{pdfFile.name} · {(pdfFile.size / 1024 / 1024).toFixed(2)} MB</span>}
              </label>
              <label className="text-xs font-semibold text-slate-700">
                Destination subject
                <select value={pdfSubjectId || (selectedSubjectFilter !== 'all' ? selectedSubjectFilter : '')} onChange={e => setPdfSubjectId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs">
                  <option value="">Choose subject</option>
                  {subjectsState.data.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Exam type
                  <select value={pdfExamType} onChange={e => setPdfExamType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs">
                    {['JAMB','WAEC','NECO','IJMB','Post-UTME','Other'].map(x => <option key={x}>{x}</option>)}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Year (optional)
                  <input type="number" min="1950" max="2100" value={pdfExamYear} onChange={e => setPdfExamYear(e.target.value)} placeholder="e.g. 2024" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs"/>
                </label>
              </div>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                Source reference (optional: paper code, publisher, page range)
                <input value={pdfSourceReference} onChange={e => setPdfSourceReference(e.target.value)} maxLength={500} placeholder="e.g. 2024 JAMB Physics, pages 3–8" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-normal"/>
              </label>
              <label className="text-xs font-semibold text-slate-700 sm:col-span-2">
                Source permission / licence note
                <input value={pdfSourceLicense} onChange={e => setPdfSourceLicense(e.target.value)} maxLength={160} placeholder="e.g. Original material / permission granted / licence reference" className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-normal"/>
              </label>
              <div className="flex items-end sm:col-span-2 lg:col-span-4">
                <button type="submit" disabled={pdfExtracting || !pdfFile} className="rounded-lg bg-[#111A43] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">
                  {pdfExtracting ? 'Extracting document…' : 'Extract question candidates'}
                </button>
              </div>
            </form>
            {pdfCandidates.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><h3 className="text-sm font-bold text-[#111A43]">Review extracted questions ({pdfCandidates.length})</h3><p className="text-[11px] text-slate-500">Check every prompt, option, answer and diagram against the original paper. Clear each review note only after resolving it. Unconfirmed answers cannot be imported.</p></div>
                  <button type="button" onClick={importReviewedPdfQuestions} disabled={savingAction || pdfCandidates.some(q => !['A','B','C','D'].includes(q.correctOption) || String(q.reviewNotes || '').trim())} className="rounded-lg bg-[#C62839] px-4 py-2 text-xs font-bold text-white disabled:opacity-40">{savingAction ? 'Importing…' : 'Import reviewed drafts'}</button>
                </div>
                {pdfCandidates.map((q, index) => (
                  <section key={index} className="space-y-2 rounded-xl border border-slate-200 p-3">
                    <div className="flex items-start justify-between gap-2"><div><span className="text-xs font-bold text-[#111A43]">Question {index + 1}</span><span className="ml-2 text-[10px] text-amber-700">{q.reviewNotes ? 'Needs attention: ' + q.reviewNotes : 'Verify against source'}</span></div><button type="button" onClick={() => setPdfCandidates(current => current.filter((_, i) => i !== index))} className="shrink-0 text-[10px] font-semibold text-rose-600 hover:underline">Remove</button></div>
                    <textarea value={q.prompt} onChange={e => updatePdfCandidate(index, 'prompt', e.target.value)} rows={3} className="w-full rounded-lg border border-slate-200 p-2 text-xs" aria-label={'Question '+(index+1)+' prompt'}/>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(['A','B','C','D'] as const).map(letter => <label key={letter} className="text-[10px] font-semibold text-slate-600">{letter}<input value={q.options[letter]} onChange={e => updatePdfCandidate(index, 'options', {...q.options,[letter]:e.target.value})} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>)}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <label className="text-[10px] font-semibold text-slate-600">Correct answer<select value={q.correctOption || ''} onChange={e => updatePdfCandidate(index,'correctOption',e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"><option value="">Needs verification</option>{['A','B','C','D'].map(x=><option key={x}>{x}</option>)}</select></label>
                      <label className="text-[10px] font-semibold text-slate-600">Topic<input value={q.topic || ''} onChange={e=>updatePdfCandidate(index,'topic',e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>
                      <label className="text-[10px] font-semibold text-slate-600">Subtopic<input value={q.subtopic || ''} onChange={e=>updatePdfCandidate(index,'subtopic',e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>
                      <label className="text-[10px] font-semibold text-slate-600">Difficulty<select value={q.difficulty || 'medium'} onChange={e=>updatePdfCandidate(index,'difficulty',e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label>
                      <label className="text-[10px] font-semibold text-slate-600">Exam type<input value={q.examType || pdfExamType} onChange={e=>updatePdfCandidate(index,'examType',e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>
                      <label className="text-[10px] font-semibold text-slate-600">Exam year<input type="number" min="1950" max="2100" value={q.examYear || pdfExamYear || ''} onChange={e=>updatePdfCandidate(index,'examYear',e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>
                    </div>
                    {q.diagramDescription && <label className="block text-[10px] font-semibold text-slate-600">Diagram / figure description<textarea value={q.diagramDescription} onChange={e=>updatePdfCandidate(index,'diagramDescription',e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>}
                    <label className="block text-[10px] font-semibold text-slate-600">Explanation<textarea value={q.explanation || ''} onChange={e=>updatePdfCandidate(index,'explanation',e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>
                    <label className="block text-[10px] font-semibold text-slate-600">Worked solution<textarea value={q.solutionSteps || ''} onChange={e=>updatePdfCandidate(index,'solutionSteps',e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs font-normal"/></label>
                    <label className="block text-[10px] font-semibold text-slate-600">Review notes (clear only after checking the source)<textarea value={q.reviewNotes || ''} onChange={e=>updatePdfCandidate(index,'reviewNotes',e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs font-normal"/></label>
                  </section>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {isProviderImportOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <div className="max-h-[94dvh] w-full max-w-5xl space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-[#111A43]">External Past-Question Providers</h2>
                <p className="mt-1 text-[11px] text-slate-500">Preview provider content, select questions and import them into the UPEC bank as drafts.</p>
              </div>
              <button type="button" onClick={() => setIsProviderImportOpen(false)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>
            <form onSubmit={fetchProviderPreview} className="grid grid-cols-2 gap-2 md:grid-cols-5">
              <label className="text-[11px] font-semibold text-slate-600">Provider
                <select value={providerName} onChange={e => setProviderName(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                  <option value="auto">Automatic fallback</option><option value="aloc">ALOC Station</option><option value="sdashapi">SdashAPI</option>
                </select>
              </label>
              <label className="text-[11px] font-semibold text-slate-600">Exam
                <select value={providerExam} onChange={e => setProviderExam(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                  <option value="utme">JAMB / UTME</option><option value="waec">WAEC</option><option value="neco">NECO</option><option value="post-utme">Post-UTME</option>
                </select>
              </label>
              <label className="text-[11px] font-semibold text-slate-600">Provider subject slug
                <input required value={providerSubject} onChange={e => setProviderSubject(e.target.value)} placeholder="mathematics" className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" />
              </label>
              <label className="text-[11px] font-semibold text-slate-600">Year
                <input required type="number" min="1990" max="2030" value={providerYear} onChange={e => setProviderYear(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs" />
              </label>
              <button disabled={providerLoading} className="self-end rounded-lg bg-[#111A43] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{providerLoading ? 'Loading...' : 'Fetch Questions'}</button>
            </form>
            <label className="block max-w-sm text-[11px] font-semibold text-slate-600">Save under UPEC subject
              <select required value={providerTargetSubject} onChange={e => setProviderTargetSubject(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs">
                <option value="">Choose destination subject</option>
                {subjectsState.data.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
              </select>
            </label>
            {providerPreview.length > 0 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700">{providerSelected.length} of {providerPreview.length} selected</span>
                  <button type="button" onClick={() => setProviderSelected(providerSelected.length === providerPreview.length ? [] : providerPreview.map((_: any, i: number) => i))} className="font-semibold text-[#111A43]">{providerSelected.length === providerPreview.length ? 'Clear selection' : 'Select all'}</button>
                </div>
                <div className="max-h-[42dvh] space-y-2 overflow-y-auto">
                  {providerPreview.map((q: any, index: number) => (
                    <label key={q.providerId + '-' + index} className="flex gap-3 rounded-xl border border-slate-200 p-3 text-xs">
                      <input type="checkbox" checked={providerSelected.includes(index)} onChange={e => setProviderSelected(old => e.target.checked ? [...old, index] : old.filter(x => x !== index))} className="mt-1" />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold text-slate-800">{index + 1}. {q.prompt}</span>
                        <span className="mt-2 grid grid-cols-1 gap-1 text-slate-600 sm:grid-cols-2">
                          {(['A','B','C','D'] as const).map(key => <span key={key}>{key}. {q.options?.[key]}</span>)}
                        </span>
                        <span className="mt-2 block text-[11px] text-emerald-700">Answer: {q.correctOption} · {q.sourceProvider} · {q.examYear || providerYear}</span>
                        {q.explanation && <span className="mt-1 block text-[11px] text-slate-500">Explanation: {q.explanation}</span>}
                      </span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end">
                  <button type="button" disabled={providerLoading || !providerSelected.length} onClick={importProviderSelection} className="rounded-lg bg-[#C62839] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50">Import selected as drafts ({providerSelected.length})</button>
                </div>
              </div>
            ) : <p className="rounded-lg bg-slate-50 p-4 text-xs text-slate-500">No preview loaded. Fetch questions to review available content.</p>}
            <p className="text-[10px] leading-relaxed text-slate-400">Provider credentials remain on the API server. Review provider terms and content rights before publishing or retaining imported material.</p>
          </div>
        </div>
      )}

      {isExternalExamOpen&&<div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
       <form onSubmit={createExternalExam} className="max-h-[94dvh] w-full max-w-2xl space-y-4 overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-6">
        <header className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-[#111A43]">Prepare external-provider examination</h2><p className="mt-1 text-xs text-slate-500">Questions are fetched and frozen into a versioned paper before publication.</p></div><button type="button" onClick={()=>setIsExternalExamOpen(false)} className="flex size-10 items-center justify-center rounded-lg hover:bg-slate-100"><X size={18}/></button></header>
        <label className="block text-xs font-semibold text-slate-700">Examination title<input required minLength={5} maxLength={160} value={externalExamForm.title} onChange={e=>setExternalExamForm(v=>({...v,title:e.target.value}))} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"/></label>
        <div className="grid gap-3 sm:grid-cols-2">
         <label className="block text-xs font-semibold text-slate-700">Examination type<select value={externalExamForm.examType} onChange={e=>setExternalExamForm(v=>({...v,examType:e.target.value}))} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"><option value="utme">JAMB UTME</option><option value="waec">WAEC</option><option value="neco">NECO</option><option value="post-utme">Post-UTME</option></select></label>
         <label className="block text-xs font-semibold text-slate-700">Total duration (minutes)<input type="number" min={5} max={480} value={externalExamForm.durationMinutes} onChange={e=>setExternalExamForm(v=>({...v,durationMinutes:Number(e.target.value)}))} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"/></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-slate-700">Opens at (optional)<input type="datetime-local" value={externalExamForm.opensAt} onChange={e=>setExternalExamForm(v=>({...v,opensAt:e.target.value}))} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"/></label><label className="block text-xs font-semibold text-slate-700">Closes at (optional)<input type="datetime-local" min={externalExamForm.opensAt||undefined} value={externalExamForm.closesAt} onChange={e=>setExternalExamForm(v=>({...v,closesAt:e.target.value}))} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"/></label></div>
        <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold text-[#111A43]">Subjects and question sources</h3><button type="button" disabled={externalExamForm.subjects.length>=10} onClick={()=>setExternalExamForm(v=>({...v,subjects:[...v.subjects,{subjectId:'',subject:'mathematics',year:2025,questionCount:40}]}))} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-40">Add subject</button></div>
         {externalExamForm.subjects.map((subject,index)=><div key={index} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-700">Academic subject<select required value={subject.subjectId} onChange={e=>setExternalExamForm(v=>({...v,subjects:v.subjects.map((s,i)=>i===index?{...s,subjectId:e.target.value}:s)}))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5"><option value="">Select subject</option>{subjectsState.data.filter(s=>s.id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-700">Provider subject<select value={subject.subject} onChange={e=>setExternalExamForm(v=>({...v,subjects:v.subjects.map((s,i)=>i===index?{...s,subject:e.target.value}:s)}))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5">{['english','mathematics','physics','chemistry','biology','government','economics','literature-in-english','commerce','accounting','geography','history','crs','irs','agricultural-science'].map(s=><option key={s} value={s}>{s.replaceAll('-',' ').replace(/^./,x=>x.toUpperCase())}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-700">Question year<input type="number" min={1990} max={2030} value={subject.year} onChange={e=>setExternalExamForm(v=>({...v,subjects:v.subjects.map((s,i)=>i===index?{...s,year:Number(e.target.value)}:s)}))} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/></label>
          <label className="text-xs font-semibold text-slate-700">Question count<input type="number" min={1} max={100} value={subject.questionCount} onChange={e=>setExternalExamForm(v=>({...v,subjects:v.subjects.map((s,i)=>i===index?{...s,questionCount:Number(e.target.value)}:s)}))} className="mt-1 w-full rounded-lg border border-slate-300 p-2.5"/></label>
          {externalExamForm.subjects.length>1&&<button type="button" onClick={()=>setExternalExamForm(v=>({...v,subjects:v.subjects.filter((_,i)=>i!==index)}))} className="justify-self-start text-xs font-semibold text-red-700">Remove subject</button>}
         </div>)}
        </div>
        <label className="block text-xs font-semibold text-slate-700">Interruption grace (seconds)<input type="number" min={0} max={1800} value={externalExamForm.interruptionGraceSeconds} onChange={e=>setExternalExamForm(v=>({...v,interruptionGraceSeconds:Number(e.target.value)}))} className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"/><span className="mt-1 block font-normal text-slate-500">A confirmed network reconnection can restore missed time, capped by this allowance. Changing tabs alone does not earn extra time.</span></label>
        <div className="grid gap-2 sm:grid-cols-2"><label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-xs"><input type="checkbox" checked={externalExamForm.shuffleQuestions} onChange={e=>setExternalExamForm(v=>({...v,shuffleQuestions:e.target.checked}))}/>Shuffle questions per candidate</label><label className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-xs"><input type="checkbox" checked={externalExamForm.shuffleOptions} onChange={e=>setExternalExamForm(v=>({...v,shuffleOptions:e.target.checked}))}/>Shuffle answer options</label></div>
        <p className="rounded-xl bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">Before publication, the institution must verify the providers' permissions for caching, displaying and using their content in formal examinations.</p>
        <button type="submit" disabled={savingAction||!subjectsState.data.length} className="w-full rounded-xl bg-[#C62839] p-3 text-sm font-bold text-white disabled:opacity-50">{savingAction?'Fetching and preparing paper…':'Fetch questions and save examination draft'}</button>
       </form>
      </div>}
      {/* MODAL 2: CREATE EXAMINATION */}
      {isCreatingExam && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <form
            onSubmit={handleCreateExam}
            className="max-h-[92dvh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 className="text-base font-bold text-[#111A43]">Create Examination</h2>
              <button
                type="button"
                onClick={() => setIsCreatingExam(false)}
                aria-label="Close candidate eligibility dialog"
                className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <X size={18} />
              </button>
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Examination Title
              <input
                required
                minLength={5}
                maxLength={160}
                value={examForm.title}
                onChange={e => setExamForm(v => ({ ...v, title: e.target.value }))}
                placeholder="e.g. 2026 IJMB Mathematics Mock Exam"
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
              />
            </label>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-slate-700">
                Subject
                <select
                  required
                  disabled={subjectsState.loading || subjectsState.data.length === 0}
                  value={examForm.subjectId}
                  onChange={e => setExamForm(v => ({ ...v, subjectId: e.target.value, questionIds: [] }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs disabled:cursor-not-allowed disabled:bg-slate-50"
                >
                  <option value="">{subjectsState.loading ? 'Loading subjects…' : subjectsState.data.length ? 'Select subject' : 'No academic subjects available'}</option>
                  {subjectsState.data.map(s => {
                    const count = questionCountsBySubject.get(s.id) || { total: 0, drafts: 0, approved: 0 };
                    return (
                      <option key={s.id} value={s.id}>
                        {s.name}{s.programme_name ? ' — ' + s.programme_name : ''} ({count.total} saved)
                      </option>
                    );
                  })}
                </select>
                {subjectsState.error && <span className="mt-1 flex items-center justify-between gap-2 text-[11px] font-normal text-rose-700"><span>{subjectsState.error}</span><button type="button" onClick={() => void fetchCatalogue()} className="shrink-0 font-bold underline">Retry</button></span>}
                {!subjectsState.loading && !subjectsState.error && !subjectsState.data.length && <span className="mt-1 block text-[11px] font-normal text-amber-700">The academic subject catalogue has no active entries yet. Add subjects under Academic Setup, then refresh this list.</span>}
              </label>

              <label className="block text-xs font-semibold text-slate-700">
                Duration (Minutes)
                <input
                  type="number"
                  min={5}
                  max={240}
                  required
                  value={examForm.durationMinutes}
                  onChange={e => setExamForm(v => ({ ...v, durationMinutes: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
                />
              </label>
            </div>

            <fieldset className="rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-xs font-semibold text-slate-700">Examination controls</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex items-start gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={examForm.shuffleQuestions} onChange={e=>setExamForm(v=>({...v,shuffleQuestions:e.target.checked}))} className="mt-0.5 rounded border-slate-300 text-[#111A43]"/>
                  <span><strong className="block">Shuffle question order</strong><span className="text-slate-500">Each candidate receives a stable question order for their attempt.</span></span>
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={examForm.shuffleOptions} onChange={e=>setExamForm(v=>({...v,shuffleOptions:e.target.checked}))} className="mt-0.5 rounded border-slate-300 text-[#111A43]"/>
                  <span><strong className="block">Shuffle answer options</strong><span className="text-slate-500">Answer choices are rearranged per candidate and graded against the original key.</span></span>
                </label>
                <label className="flex items-start gap-2 text-xs text-slate-700 sm:col-span-2">
                  <input type="checkbox" checked={examForm.hideScoreUntilClosed} onChange={e=>setExamForm(v=>({...v,hideScoreUntilClosed:e.target.checked}))} className="mt-0.5 rounded border-slate-300 text-[#111A43]"/>
                  <span><strong className="block">Withhold scores until examination closes</strong><span className="text-slate-500">Candidates see a pending-release message until the closing time or manual closure.</span></span>
                </label>
              </div>
            </fieldset>

            <fieldset className="rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-xs font-semibold text-slate-700">
                Select Saved Questions ({examForm.questionIds.length} selected)
              </legend>
              <div className="mt-1 max-h-48 space-y-2 overflow-y-auto">
                {availablePublishedQuestions.map(q => (
                  <label key={q.id} className="flex items-start gap-2 text-xs text-slate-700 hover:bg-slate-50 p-1 rounded">
                    <input
                      type="checkbox"
                      checked={examForm.questionIds.includes(q.id)}
                      onChange={e =>
                        setExamForm(v => ({
                          ...v,
                          questionIds: e.target.checked
                            ? [...v.questionIds, q.id]
                            : v.questionIds.filter(id => id !== q.id)
                        }))
                      }
                      className="mt-0.5 rounded border-slate-300 text-[#111A43]"
                    />
                    <span className="min-w-0 flex-1"><span className="line-clamp-2">{q.prompt}</span><span className={'mt-1 inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold '+(q.status==='published'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-800')}>{q.status==='published'?'Approved':'Draft · requires review'}</span></span>
                  </label>
                ))}
                {!examForm.subjectId && (
                  <p className="text-xs text-slate-400">Select a subject first to view its saved questions.</p>
                )}
                {examForm.subjectId && !availablePublishedQuestions.length && (
                  <p className="text-xs text-amber-700">
                    No saved questions exist for this subject yet. Create questions in the Question Bank and save them as drafts; you do not need to publish them first.
                  </p>
                )}
                {examForm.subjectId && !availablePublishedQuestions.length && matchingSubjectsWithQuestions.length > 0 && (
                  <p className="rounded-lg bg-blue-50 p-2 text-[11px] leading-relaxed text-blue-900">
                    Questions with the same subject name are saved under {matchingSubjectsWithQuestions.map(subject => {
                      const count = questionCountsBySubject.get(subject.id);
                      return subject.name + (subject.programme_name ? ' — ' + subject.programme_name : '') + ' (' + count?.total + ')';
                    }).join(', ')}. Select the matching programme above, or create questions for this one.
                  </p>
                )}
                {availablePublishedQuestions.some(q=>q.status==='draft') && (
                  <p className="rounded-lg bg-amber-50 p-2 text-[11px] leading-relaxed text-amber-900">
                    Saved draft questions can be included now. The examination stays private as a draft; every selected question must be approved before the examination can be published.
                  </p>
                )}
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={savingAction || !examForm.questionIds.length}
              className="w-full rounded-lg bg-[#C62839] p-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#ad2332] disabled:opacity-50"
            >
              {savingAction ? 'Creating...' : 'Create Assessment as Draft'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL 3: SCHEDULE EXAMINATION */}
      {isSchedulingExam && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <form role="dialog" aria-modal="true" aria-labelledby="schedule-exam-title" onSubmit={handleSaveSchedule} className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 id="schedule-exam-title" className="text-base font-bold text-[#111A43]">Schedule Examination</h2>
              <button
                type="button"
                onClick={() => setIsSchedulingExam(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-slate-500 font-medium">Exam: {isSchedulingExam.title}</p>

            <label className="block text-xs font-semibold text-slate-700">
              Opening Time (Start)
              <input
                type="datetime-local"
                max={scheduleForm.closesAt || undefined}
                value={scheduleForm.opensAt}
                onChange={e => setScheduleForm(v => ({ ...v, opensAt: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
              />
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Closing Time (Deadline)
              <input
                type="datetime-local"
                min={scheduleForm.opensAt || undefined}
                value={scheduleForm.closesAt}
                onChange={e => setScheduleForm(v => ({ ...v, closesAt: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-200 p-2 text-xs"
              />
            </label>

            <button
              type="submit"
              disabled={savingAction}
              className="w-full rounded-lg bg-[#111A43] p-2.5 text-xs font-bold text-white hover:bg-[#1a265b] disabled:opacity-50"
            >
              {savingAction ? 'Saving...' : 'Save Schedule'}
            </button>
          </form>
        </div>
      )}

      {/* MODAL 4: ELIGIBILITY MANAGEMENT */}
      {isEligibilityModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <div role="dialog" aria-modal="true" aria-labelledby="candidate-eligibility-title" className="max-h-[92dvh] w-full max-w-lg space-y-4 overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 id="candidate-eligibility-title" className="text-base font-bold text-[#111A43]">Candidate Eligibility</h2>
              <button
                type="button"
                onClick={() => setIsEligibilityModal(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-slate-500 font-medium">Exam: {isEligibilityModal.title}</p>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={restrictedMode}
                onChange={e => setRestrictedMode(e.target.checked)}
                className="rounded border-slate-300 text-[#111A43]"
              />
              <span>Restricted Access (Only specified candidates may take this assessment)</span>
            </label>

            {restrictedMode && (
              <div className="space-y-2 border-t border-slate-100 pt-2">
                <p className="text-xs font-semibold text-slate-700">
                  Search &amp; Assign Candidates ({eligibleStudents.length} assigned)
                </p>

                <div className="relative">
                  <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearchInput}
                    onChange={e => setStudentSearchInput(e.target.value)}
                    placeholder="Search candidate name to add..."
                    className="w-full rounded-lg border border-slate-200 p-2 pl-8 text-xs"
                  />
                </div>

                {searchedStudents.length > 0 && (
                  <div className="max-h-[min(42dvh,18rem)] overflow-y-auto overscroll-contain rounded-lg border border-slate-200 divide-y divide-slate-100">
                    {searchedStudents.map(s => {
                      const isAdded = eligibleStudents.includes(s.id);
                      return (
                        <div key={s.id} className="flex min-w-0 items-center justify-between gap-3 p-3 text-xs">
                          <div>
                            <p className="font-semibold text-slate-800">{s.full_name}</p>
                            <p className="font-mono text-[10px] text-slate-400">{s.id}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (isAdded) {
                                setEligibleStudents(prev => prev.filter(id => id !== s.id));
                              } else {
                                setEligibleStudents(prev => [...prev, s.id]);
                              }
                            }}
                            className={`min-h-10 min-w-16 rounded-lg px-3 py-2 text-[11px] font-bold ${
                              isAdded ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-[#111A43] text-white'
                            }`}
                          >
                            {isAdded ? 'Remove' : 'Add'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={savingAction}
              onClick={handleSaveEligibility}
              className="w-full rounded-lg bg-[#111A43] p-2.5 text-xs font-bold text-white hover:bg-[#1a265b] disabled:opacity-50"
            >
              {savingAction ? 'Saving...' : 'Save Candidate Eligibility'}
            </button>
          </div>
        </div>
      )}

      {correctionPolicyExam && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <form role="dialog" aria-modal="true" aria-labelledby="correction-policy-title" onSubmit={e => { e.preventDefault(); void handleSaveCorrectionPolicy(); }} className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 id="correction-policy-title" className="text-base font-bold text-[#111A43]">Correction release policy</h2>
              <button type="button" onClick={() => setCorrectionPolicyExam(null)} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>
            <p className="text-xs text-slate-500">{correctionPolicyExam.title}</p>
            <label className="block text-xs font-semibold text-slate-700">When should candidates see corrections?
              <select value={correctionMode} onChange={e => setCorrectionMode(e.target.value as any)} className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm">
                <option value="after_close">Automatically after the examination closes</option>
                <option value="scheduled">At a scheduled date and time after closing</option>
                <option value="manual">Only when an administrator releases them</option>
              </select>
            </label>
            {correctionMode === 'scheduled' && <label className="block text-xs font-semibold text-slate-700">Correction release date and time
              <input required type="datetime-local" value={correctionReleaseAt} onChange={e => setCorrectionReleaseAt(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 p-2.5 text-sm" />
            </label>}
            <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">Correct answers and explanations stay hidden during the examination. Even after the closing time, release waits until no candidate has an active attempt.</p>
            <button type="submit" disabled={savingAction || (correctionMode === 'scheduled' && !correctionReleaseAt)} className="w-full rounded-lg bg-[#111A43] p-2.5 text-sm font-bold text-white disabled:opacity-50">{savingAction ? 'Saving…' : 'Save correction policy'}</button>
          </form>
        </div>
      )}

      {questionHistoryTarget && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3" onClick={() => setQuestionHistoryTarget(null)}>
          <section role="dialog" aria-modal="true" aria-label="Question change history" className="max-h-[90dvh] w-full max-w-2xl overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl" onClick={event => event.stopPropagation()}>
            <header className="flex items-center justify-between gap-3 border-b border-slate-100 p-4">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#111A43]">Question history</h2>
                <p className="mt-1 truncate text-xs text-slate-500">{questionHistoryTarget.prompt}</p>
              </div>
              <button type="button" onClick={() => setQuestionHistoryTarget(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600">Close</button>
            </header>
            <div className="max-h-[70dvh] space-y-3 overflow-y-auto p-3 sm:p-4">
              {questionHistoryLoading ? <p className="py-8 text-center text-sm text-slate-500">Loading audit history…</p>
                : questionHistoryError ? <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{questionHistoryError}</p>
                : questionHistory.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">No recorded changes yet. New edits and review actions will appear here.</p>
                : questionHistory.map((entry, index) => (
                  <article key={entry.id || index} className="rounded-xl border border-slate-200 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-[#111A43]/5 px-2 py-1 text-[10px] font-bold uppercase text-[#111A43]">{String(entry.action || 'updated').replace('_', ' ')}</span>
                        <span className="text-[10px] font-semibold text-slate-600">{entry.actor_name || 'Staff account'}</span>
                        <span className="text-[9px] text-slate-400">{entry.actor_role || 'Staff'}</span>
                      </div>
                      <time className="text-[10px] text-slate-400">{entry.created_at ? new Date(entry.created_at).toLocaleString() : 'Time unavailable'}</time>
                    </div>
                    <div className="mt-3 space-y-2">
                      {getAuditChanges(entry).length ? getAuditChanges(entry).map(change => (
                        <div key={change.key} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                          <p className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">{change.label}</p>
                          <div className="grid gap-2 sm:grid-cols-2">
                            <div className="min-w-0 rounded-md bg-rose-50/80 p-2">
                              <p className="text-[9px] font-bold uppercase text-rose-700">Before</p>
                              <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-700">{change.before}</pre>
                            </div>
                            <div className="min-w-0 rounded-md bg-emerald-50/80 p-2">
                              <p className="text-[9px] font-bold uppercase text-emerald-700">After</p>
                              <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-700">{change.after}</pre>
                            </div>
                          </div>
                        </div>
                      )) : <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">This activity has no field-level snapshot. New edits will show their individual changes here.</p>}
                    </div>
                    {entry.after_data?.prompt && entry.after_data?.options && ['A','B','C','D'].every(key => typeof entry.after_data.options[key] === 'string') && ['A','B','C','D'].includes(entry.after_data.correct_option) && entry.action !== 'restored' && (
                      <div className="mt-3 flex justify-end">
                        <button type="button" disabled={questionHistoryLoading} onClick={() => void handleRestoreQuestionVersion(entry)} className="rounded-lg border border-[#111A43]/20 px-3 py-1.5 text-[11px] font-semibold text-[#111A43] hover:bg-[#111A43]/5 disabled:opacity-50">
                          Restore this version
                        </button>
                      </div>
                    )}
                  </article>
                ))}
            </div>
          </section>
        </div>
      )}

      {/* MODAL 5: NOTIFY GUARDIANS */}
      {isNotifyingGuardians && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-3">
          <div role="dialog" aria-modal="true" aria-labelledby="guardian-notification-title" className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto overscroll-contain rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl sm:p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h2 id="guardian-notification-title" className="text-base font-bold text-[#111A43]">Notify Guardians &amp; Candidates</h2>
              <button
                type="button"
                onClick={() => setIsNotifyingGuardians(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-slate-500 font-medium">Exam: {isNotifyingGuardians.title}</p>

            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-slate-700">Notification Mode</label>
              <select
                value={notificationMode}
                onChange={e => setNotificationMode(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs"
              >
                <option value="schedule">Schedule Notification (Upcoming Exam Timing)</option>
                <option value="attendance">Attendance Notification (Session Started/Submitted)</option>
                <option value="performance">Performance Notification (Final Recorded Scores)</option>
              </select>
            </div>

            <p className="text-[11px] text-slate-400">
              Emails will be queued to the institutional outbox (<code>upec_email_outbox</code>) and in-app alerts posted to candidate portals. Background worker delivers queued outbox emails.
            </p>

            <button
              type="button"
              disabled={sendingNotification}
              onClick={handleSendGuardianNotification}
              className="w-full rounded-lg bg-[#C62839] p-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#ad2332] disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <Send size={13} />
              <span>{sendingNotification ? 'Queuing Notifications...' : 'Queue Notification Broadcast'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}