
import {preparePracticePaper} from './practicePaper.js';
import {shuffledPracticePool,shufflePracticeOptions} from './practiceSelection.js';
import {getStudentToken} from '../context/AuthContext';
import {upecAuthApi} from '../lib/upecAuthApi';
import React, { useState, useEffect, useRef } from 'react';
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  Flag,
  RotateCcw,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  Award,
  History,
  Play,
  X,
  Keyboard,
  Info,
  Check,
  Zap,
  TrendingUp,
  Sliders,
  HelpCircle,
  Monitor,
} from 'lucide-react';
import { CBT_QUESTION_BANK, CbtQuestion } from './cbtQuestionBank';
import { useAuth } from '../context/AuthContext';

export interface ExamAttemptRecord {
  id: string;
  examType: string;
  mode: string;
  subjects: string[];
  score: number;
  totalScore: number;
  percentage: number;
  date: string;
  subjectBreakdown: Record<string, { correct: number; total: number }>;
}

export default function CbtExamWizard() {
  const { currentUser } = useAuth();
  const ownerId=currentUser?.id;
  const previousOwnerIdRef = useRef(ownerId);
  const activeExamOwnerRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (previousOwnerIdRef.current !== ownerId) {
      // An examination belongs to the signed-in student; never carry its answers
      // into a different account. The previous student's saved practice remains intact.
      previousOwnerIdRef.current = ownerId;
      deadlineRef.current = null;
      activeExamOwnerRef.current = undefined;
      submittingRef.current = false;
      setStage('setup');
      setExamQuestions([]);
      setAnswers({});
      setFlagged([]);
      setCurrentQuestionIndex(0);
      setLatestAttempt(null);
    }
  }, [ownerId]);

  // Wizard Stage: 'setup' | 'exam' | 'results'
  const [stage, setStage] = useState<'setup' | 'exam' | 'results'>('setup');

  // Setup options
  const [examType, setExamType] = useState('JAMB (UTME)');
  const [practiceMode, setPracticeMode] = useState<'timed' | 'untimed'>('timed');
  const [practiceQuestionCount, setPracticeQuestionCount] = useState(5);
  const [practiceDifficulty, setPracticeDifficulty] = useState<'mixed' | 'easy' | 'medium' | 'hard'>('mixed');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    'Use of English',
    'Biology',
    'Chemistry',
    'Physics',
  ]);
  const [questionSource,setQuestionSource]=useState<'sample'|'aloc'>('sample');
  const [historicalYear,setHistoricalYear]=useState(2026);
  const [historicalYears,setHistoricalYears]=useState<number[]>([]);
  const [historicalYearsLoading,setHistoricalYearsLoading]=useState(false);
  const [historicalLength,setHistoricalLength]=useState<'drill'|'full'>('drill');
  const [providerLoading,setProviderLoading]=useState(false);
  const [providerError,setProviderError]=useState('');
  const [durationMinutes, setDurationMinutes] = useState(8); // 8 minutes = 8 questions per subject
  const difficultyFilteredBank = CBT_QUESTION_BANK.filter(q => practiceDifficulty === 'mixed' || q.difficulty === practiceDifficulty);
  const availablePerSelectedSubject = selectedSubjects.map(subject => questionSource === 'sample' ? difficultyFilteredBank.filter(q => q.subject === subject).length : Infinity);
  const maxQuestionsPerSubject = Math.min(...availablePerSelectedSubject, 50);
  const timedQuestionsPerSubject = Math.max(1, Math.floor(durationMinutes));
  const requestedQuestionsPerSubject = practiceMode === 'timed' ? timedQuestionsPerSubject : practiceQuestionCount;
  useEffect(() => {
    if (questionSource !== 'sample' || !Number.isFinite(maxQuestionsPerSubject) || maxQuestionsPerSubject < 1) return;
    const validDurations = [2,3,5,8,10,15,20,30].filter(minutes => Math.floor(minutes) <= maxQuestionsPerSubject);
    setDurationMinutes(previous => validDurations.includes(previous) ? previous : (validDurations[validDurations.length - 1] || 2));
    setPracticeQuestionCount(previous => Math.min(previous, maxQuestionsPerSubject));
  }, [questionSource, maxQuestionsPerSubject]);

  useEffect(() => {
    if (questionSource !== 'aloc' || (examType !== 'JAMB (UTME)' && examType !== 'Post-UTME Drills') || !selectedSubjects.length) return;
    let active = true;
    const token = getStudentToken();
    if (!token) {
      setHistoricalYears([]);
      setProviderError('Please sign in again to access past questions.');
      return;
    }
    const aliases: Record<string, string> = {
      'Use of English': 'english',
      'Agricultural Science': 'agricultural-science',
      'Literature in English': 'literature-in-english',
      'Christian Religious Studies': 'crs',
      'Islamic Religious Studies': 'irs',
    };
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\\/$/, '');
    setHistoricalYearsLoading(true);
    setHistoricalYears([]);
    Promise.allSettled(selectedSubjects.map(async subject => {
      const code = aliases[subject] || subject.toLowerCase().replace(/\s+/g, '-');
      const response = await fetch(base + '/api/student/practice/utme/subjects/' + encodeURIComponent(code) + '/years', {
        headers: { Authorization: 'Bearer ' + token },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to load available question years.');
      return (Array.isArray(data.years) ? data.years : [])
        .map((row: any) => typeof row === 'number' || typeof row === 'string' ? Number(row) : Number(row?.year))
        .filter((value: number) => Number.isInteger(value) && value >= 1990 && value <= 2026);
    })).then(results => {
      if (!active) return;
      const available = new Set<number>();
      let successfulCatalogues = 0;
      results.forEach(result => {
        if (result.status !== 'fulfilled') return;
        successfulCatalogues++;
        result.value.forEach(year => available.add(year));
      });
      // A combined JAMB paper needs the selected year to exist for every
      // selected subject. A union can advertise a year that one subject cannot serve.
      const perSubjectYears = results
        .filter((result): result is PromiseFulfilledResult<number[]> => result.status === 'fulfilled')
        .map(result => new Set(result.value));
      const commonYears = perSubjectYears.length === selectedSubjects.length
        ? [...perSubjectYears[0]].filter(year => perSubjectYears.every(years => years.has(year)))
        : [];
      const sortedYears = commonYears.sort((a, b) => b - a);
      setHistoricalYears(sortedYears);
      setHistoricalYear(previous => sortedYears.includes(previous) ? previous : sortedYears.includes(2026) ? 2026 : sortedYears[0] || 0);
      if (!sortedYears.length) {
        setProviderError(successfulCatalogues
          ? 'No historical JAMB years were returned for the selected subjects.'
          : 'Unable to check historical years from the configured providers. Please try again.');
      } else if (successfulCatalogues < selectedSubjects.length) {
        setProviderError('Some subject year lists could not be checked. The listed years are available in at least one selected subject; each subject will be checked when you start practice.');
      } else {
        setProviderError('');
      }
    }).catch(error => {
      if (active) {
        setHistoricalYears([]);
        setProviderError(error instanceof Error ? error.message : 'Unable to load available question years.');
      }
    }).finally(() => {
      if (active) setHistoricalYearsLoading(false);
    });
    return () => { active = false; };
  }, [questionSource, examType, selectedSubjects.join('|')]);


  // Examination state
  const [examQuestions, setExamQuestions] = useState<CbtQuestion[]>([]);
  const [activeSubject, setActiveSubject] = useState<string>('Use of English');
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  const [timeRemaining, setTimeRemaining] = useState<number>(durationMinutes * 60);
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [showPaletteDrawer, setShowPaletteDrawer] = useState(false);
  const [keyboardHelpOpen, setKeyboardHelpOpen] = useState(false);
  const [calculatorOpen, setCalculatorOpen] = useState(false);
  const examScreenRef = useRef<HTMLDivElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [fullscreenError, setFullscreenError] = useState('');
  const stopCamera = () => {
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    cameraStreamRef.current = null;
    setCameraEnabled(false);
  };
  const enableCamera = async () => {
    try {
      setCameraError('');
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable. Use HTTPS and a supported browser.');
      const stream = await navigator.mediaDevices.getUserMedia({video: true, audio: false});
      cameraStreamRef.current = stream;
      if (cameraVideoRef.current) cameraVideoRef.current.srcObject = stream;
      setCameraEnabled(true);
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : 'Camera permission was not granted.');
    }
  };
  useEffect(() => {
    if (cameraVideoRef.current && cameraStreamRef.current) cameraVideoRef.current.srcObject = cameraStreamRef.current;
  }, [cameraEnabled, stage]);
  useEffect(() => () => {
    cameraStreamRef.current?.getTracks().forEach(track => track.stop());
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);
  const enterExamFullscreen = async () => {
    try {
      setFullscreenError('');
      await examScreenRef.current?.requestFullscreen();
    } catch {
      setFullscreenError('Your browser blocked fullscreen. You can continue in the expanded exam view.');
    }
  };
  const [calcA, setCalcA] = useState('');
  const [calcB, setCalcB] = useState('');
  const [calcOperation, setCalcOperation] = useState('+');

  // Results & History
  const [latestAttempt, setLatestAttempt] = useState<ExamAttemptRecord | null>(null);
  // Browser-local practice history belongs to the signed-in account, not the device.
  const historyKey = ownerId ? 'upec_cbt_attempt_history_' + ownerId : null;
  const [attemptHistory, setAttemptHistory] = useState<ExamAttemptRecord[]>([]);
  useEffect(() => {
    setHistoryLoadedFor(null);
    if (!historyKey) { setAttemptHistory([]); return; }
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(historyKey) || '[]');
      // Ignore corrupt or obsolete browser records rather than crashing results rendering.
      const safe = Array.isArray(parsed) ? parsed.filter((record): record is ExamAttemptRecord =>
        record !== null && typeof record === 'object' &&
        typeof record.id === 'string' && typeof record.examType === 'string' &&
        typeof record.mode === 'string' && Array.isArray(record.subjects) &&
        record.subjects.every((subject: unknown) => typeof subject === 'string') &&
        typeof record.score === 'number' && Number.isFinite(record.score) &&
        typeof record.totalScore === 'number' && Number.isFinite(record.totalScore) &&
        typeof record.percentage === 'number' && Number.isFinite(record.percentage) &&
        typeof record.date === 'string' &&
        record.subjectBreakdown !== null && typeof record.subjectBreakdown === 'object'
      ).slice(0, 15) : [];
      setAttemptHistory(safe);
      setHistoryLoadedFor(historyKey);
    } catch { setAttemptHistory([]); setHistoryLoadedFor(historyKey); }
  }, [historyKey]);

  const [historyLoadedFor, setHistoryLoadedFor] = useState<string | null>(null);
  useEffect(() => {
    // Never persist an earlier account's in-memory results into a new account's key.
    if (!historyKey || historyLoadedFor !== historyKey) return;
    try { localStorage.setItem(historyKey, JSON.stringify(attemptHistory)); }
    catch { /* Browser storage may be disabled or full. */ }
  }, [historyKey, historyLoadedFor, attemptHistory]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const deadlineRef = useRef<number | null>(null);
  const submittingRef = useRef(false);
  const submitLatestRef = useRef<()=>void>(()=>{});

  const availableSubjectsList = [
    'Use of English', 'Mathematics', 'Biology', 'Chemistry', 'Physics',
    'Geography', 'Government', 'Economics', 'Agricultural Science',
    'Commerce', 'Accounting', 'Literature in English', 'Christian Religious Studies',
    'Islamic Religious Studies', 'History', 'Further Mathematics', 'French',
    'Arabic', 'Hausa', 'Igbo', 'Yoruba', 'Music', 'Fine Arts', 'Home Economics',
    'Physical and Health Education',
  ];
  const subjectsWithQuestions = new Set(difficultyFilteredBank.map(question => question.subject));
  const unavailableSubjects = selectedSubjects.filter(subject => !subjectsWithQuestions.has(subject));
  const isUtme = examType === 'JAMB (UTME)' || examType === 'Post-UTME Drills';
  const requiredSubjectCount = isUtme ? 4 : 1;
  const countAvailable = questionSource !== 'sample' || (maxQuestionsPerSubject >= 1 && requestedQuestionsPerSubject <= maxQuestionsPerSubject);
  const canStartExam = selectedSubjects.length === requiredSubjectCount && (questionSource==='aloc' ? historicalYears.includes(historicalYear) && !historicalYearsLoading : unavailableSubjects.length===0 && countAvailable) && !providerLoading;

  // Filter current subject's questions
  const currentSubjectQuestions = examQuestions.filter(
    (q) => q.subject === activeSubject
  );
  const activeQuestion = currentSubjectQuestions[currentQuestionIndex];

  // Subject questions count & answered count
  const totalQuestionsCount = examQuestions.length;
  const totalAnsweredCount = Object.keys(answers).length;
  const topicBreakdown=examQuestions.reduce<Record<string,{subject:string;topic:string;total:number;answered:number;correct:number}>>((acc,q)=>{
    const key=q.subject+'::'+(q.topic||'General');
    const item=acc[key]??{subject:q.subject,topic:q.topic||'General',total:0,answered:0,correct:0};
    item.total++;if(answers[q.id]!==undefined)item.answered++;if(answers[q.id]===q.answer)item.correct++;
    acc[key]=item;return acc;
  },{});
  const revisionTopics=Object.values(topicBreakdown).sort((a,b)=>(a.correct/a.total)-(b.correct/b.total));


  // Toggle subject selection during setup
  const toggleSubject = (sub: string) => {
    if (isUtme && sub === 'Use of English') return;
    if (selectedSubjects.includes(sub)) {
      if (selectedSubjects.length > (isUtme ? 2 : 1)) setSelectedSubjects(selectedSubjects.filter((s) => s !== sub));
    } else if (selectedSubjects.length < requiredSubjectCount) {
      setSelectedSubjects([...selectedSubjects, sub]);
    }
  };

  // Start Exam Handler
  const handleStartExam = async () => {
    if (!canStartExam) return;
    if(questionSource==='aloc'&&(!Number.isInteger(historicalYear)||!historicalYears.includes(historicalYear))){setProviderError('Choose an available examination year.');return;}
    setProviderError('');
    let questions:CbtQuestion[]=[];
    if(questionSource==='aloc'){
      setProviderLoading(true);
      try{
        const token=getStudentToken();if(!token)throw Error('Please sign in again.');
        const aliases:Record<string,string>={'Use of English':'english','Agricultural Science':'agricultural-science','Literature in English':'literature-in-english','Christian Religious Studies':'crs','Islamic Religious Studies':'irs'};
        const requested=await Promise.all(selectedSubjects.map(async subject=>{
          const code=aliases[subject]||subject.toLowerCase().replaceAll(' ','-');
          const collected:any[]=[];let cursor:string|undefined=undefined;
          const targetForSubject = historicalLength==='full' ? (subject==='Use of English'?60:40) : requestedQuestionsPerSubject;
          for(let page=0;page<(historicalLength==='full'?8:Math.ceil(targetForSubject/15)+1);page++){
            const result=await upecAuthApi.utmePracticeQuestions(token,code,historicalYear,cursor,30);
            collected.push(...(Array.isArray(result.questions)?result.questions:[]));
            const next=result.pagination?.nextCursor;
            if(collected.length>=targetForSubject)break;
            if(!next||typeof next!=='string'||next===cursor)break;
            cursor=next;
          }
          const items=collected.map((raw:any)=>{
            const options=['a','b','c','d'].map(k=>raw.options?.[k]??raw.options?.[k.toUpperCase()]);
            const answer='abcd'.indexOf(String(raw.correctAnswer||'').toLowerCase());
            if(!raw.id||!String(raw.text||raw.questionHtml||'').trim()||options.some(v=>typeof v!=='string'||!v.trim())||answer<0)return null;
            const explanation=String(raw.explanation||raw.explanationHtml||raw.solution||raw.solutionText||raw.solution_text||raw.solutionExplanation||raw.answerExplanation||raw.answer_explanation||raw.rationale||raw.workedSolution||raw.worked_solution||'').trim();
            const rawDifficulty=String(raw.difficulty||raw.metadata?.difficulty||'').toLowerCase();
            const difficulty=['easy','medium','hard'].includes(rawDifficulty)?rawDifficulty as 'easy'|'medium'|'hard':undefined;
            const rawSteps=raw.solutionSteps||raw.solution_steps;
            const solutionSteps=Array.isArray(rawSteps)?rawSteps.map((step:any)=>String(step).trim()).filter(Boolean):typeof rawSteps==='string'?rawSteps.split(/\\r?\\n/).map((step:string)=>step.trim()).filter(Boolean):[];
            return {id:String(raw.id),subject,topic:'Historical UTME '+historicalYear,prompt:String(raw.text||raw.questionHtml),options:options as string[],answer,explanation,difficulty, ...(solutionSteps.length?{solutionSteps}: {})} as CbtQuestion;
          }).filter((q:CbtQuestion|null):q is CbtQuestion=>q!==null);
          const distinct=[...new Map(items.map(q=>[q.id,q])).values()].filter(q=>practiceDifficulty==='mixed'||q.difficulty===practiceDifficulty);
          const withoutSolutions=distinct.filter(q=>!q.explanation?.trim()&&!q.solutionSteps?.length);
          if(withoutSolutions.length)throw Error(subject+' has '+withoutSolutions.length+' question(s) without an educator/provider-supplied solution. These cannot be included in a correction-ready paper yet.');
          const required=targetForSubject;
          if(distinct.length<required)throw Error(subject+' returned '+distinct.length+' valid distinct questions; '+required+' required for '+(historicalLength==='full'?'a full mock':'a drill')+'. Try a different historical year.');
          return shuffledPracticePool(distinct,required);
        }));
        if(historicalLength==='full'){
          const paper=preparePracticePaper(requested,40);
          if(!paper.isFullUtme)throw Error('Full UTME mock cannot start: all 180 questions must be present (60 English and 40 each for three subjects).');
          questions=paper.questions;
        } else {
          questions=requested.flat();
        }
      }catch(error){setProviderError(error instanceof Error?error.message:'Unable to load historical questions.');return;}
      finally{setProviderLoading(false);}
    }else{
      const shortages:string[]=[];
      questions=selectedSubjects.flatMap(subject=>{
        const pool=difficultyFilteredBank.filter(q=>q.subject===subject);
        if(pool.length<requestedQuestionsPerSubject)shortages.push(subject+' ('+pool.length+' available)');
        return shuffledPracticePool(pool,Math.min(requestedQuestionsPerSubject,pool.length));
      });
      if(shortages.length){setProviderError('Not enough questions at the selected difficulty for: '+shortages.join(', ')+'. Choose a smaller count, another difficulty, or the historical question source.');return;}
    }
    if(!questions.length){setProviderError('No practice questions are available.');return;}
    if(questionSource==='aloc'&&historicalLength!=='full'&&questions.length<requestedQuestionsPerSubject*selectedSubjects.length){setProviderError('The selected year does not have enough valid questions for the requested count. Try another year or a smaller question count.');return;}
    setExamQuestions(questions.map(q=>shufflePracticeOptions(q)));
    setActiveSubject(selectedSubjects[0]||'Use of English');
    setCurrentQuestionIndex(0);setAnswers({});setFlagged([]);
    const totalSecs=questionSource==='aloc'&&historicalLength==='full'?120*60:durationMinutes*60;
    deadlineRef.current=practiceMode==='untimed'&&!(questionSource==='aloc'&&historicalLength==='full')?null:Date.now()+totalSecs*1000;
    activeExamOwnerRef.current=ownerId;
    submittingRef.current=false;
    setTimeRemaining(totalSecs);setStage('exam');window.scrollTo({top:0,behavior:'smooth'});
  };

  // Keep the current submission function available to the interval after answer changes.
  useEffect(()=>{submitLatestRef.current=handleForceSubmit;});
  // Deadline-based timer also counts time while the browser tab is inactive.
  useEffect(() => {
    if(stage!=='exam'||deadlineRef.current===null)return;
    const tick=()=>{
      const remaining=Math.max(0,Math.ceil((deadlineRef.current!-Date.now())/1000));
      setTimeRemaining(remaining);
      if(remaining===0&&!submittingRef.current){submitLatestRef.current();}
    };
    tick();
    timerRef.current=setInterval(tick,1000);
    // Background tabs may throttle intervals; refresh immediately on return.
    const onVisible=()=>{if(document.visibilityState==='visible')tick();};
    document.addEventListener('visibilitychange',onVisible);
    window.addEventListener('focus',tick);
    window.addEventListener('pageshow',tick);
    return()=>{
      if(timerRef.current){clearInterval(timerRef.current);timerRef.current=null;}
      document.removeEventListener('visibilitychange',onVisible);
      window.removeEventListener('focus',tick);
      window.removeEventListener('pageshow',tick);
    };
  },[stage]);
  // A page refresh can restore original sample practice, but licensed provider papers are not cached.
  // Warn before navigating away so students do not unintentionally lose those answers.
  // Provider question licensing has not been cleared for persistent client caching.
  useEffect(()=>{
    if(stage!=='exam')return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[stage]);

  // Keyboard Shortcuts (A, B, C, D, P, N, S, R, F)
  useEffect(() => {
    if (stage !== 'exam') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Shortcuts must not override browser commands or interactive controls.
      if (e.altKey || e.ctrlKey || e.metaKey || e.repeat || e.isComposing) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, button, a, [contenteditable="true"], [role="dialog"]')) return;

      if (isSubmitModalOpen) {
        const key = e.key.toUpperCase();
        if (key === 'R' || e.key === 'Escape') { e.preventDefault(); setIsSubmitModalOpen(false); }
        if (key === 'Y') { e.preventDefault(); handleForceSubmit(); }
        return;
      }
      if (calculatorOpen || keyboardHelpOpen || showPaletteDrawer) return;
      const key = e.key.toUpperCase();

      if (['A', 'B', 'C', 'D'].includes(key) && activeQuestion) {
        const optionIndex = key.charCodeAt(0) - 65; // A=0, B=1, C=2, D=3
        if (optionIndex < activeQuestion.options.length) {
          e.preventDefault();
          setAnswers((prev) => ({ ...prev, [activeQuestion.id]: optionIndex }));
        }
      } else if (key === 'P' || e.key === 'ArrowLeft') {
        e.preventDefault();
        // Previous
        if (currentQuestionIndex > 0) {
          setCurrentQuestionIndex((prev) => prev - 1);
        }
      } else if (key === 'N' || e.key === 'ArrowRight') {
        e.preventDefault();
        // Next
        if (currentQuestionIndex < currentSubjectQuestions.length - 1) {
          setCurrentQuestionIndex((prev) => prev + 1);
        }
      } else if (key === 'S') {
        // Submit
        setIsSubmitModalOpen(true);
      } else if (key === 'F' && activeQuestion) {
        // Flag
        toggleFlag(activeQuestion.id);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stage, activeQuestion, currentQuestionIndex, currentSubjectQuestions.length, isSubmitModalOpen, calculatorOpen, keyboardHelpOpen, showPaletteDrawer]);

  const toggleFlag = (id: string) => {
    setFlagged((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const clearResponse = (id: string) => {
    setAnswers((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const selectAnswer = (questionId: string, optionIndex: number) => {
    setAnswers((prev) => ({ ...prev, [questionId]: optionIndex }));
  };

  // Grade and Finalize Exam
  const handleForceSubmit = () => {
    if(submittingRef.current||!ownerId||activeExamOwnerRef.current!==ownerId)return;
    submittingRef.current=true;
    activeExamOwnerRef.current=undefined;
    deadlineRef.current=null;
    stopCamera();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    if (timerRef.current) clearInterval(timerRef.current);
    setIsSubmitModalOpen(false);

    // Calculate score
    let correctCount = 0;
    const breakdown: Record<string, { correct: number; total: number }> = {};

    examQuestions.forEach((q) => {
      if (!breakdown[q.subject]) {
        breakdown[q.subject] = { correct: 0, total: 0 };
      }
      breakdown[q.subject].total += 1;

      if (answers[q.id] === q.answer) {
        correctCount += 1;
        breakdown[q.subject].correct += 1;
      }
    });

    const percent = examQuestions.length > 0 ? Math.round((correctCount / examQuestions.length) * 100) : 0;
    const scaledScore = percent;

    const attempt: ExamAttemptRecord = {
      id: `ATT-${Date.now()}`,
      examType: questionSource==='aloc'?(historicalLength==='full'?'Full-length UTME-style historical mock (':'JAMB historical practice (')+historicalYear+', third-party)':examType+' · Original practice',
      mode: questionSource==='aloc'&&historicalLength==='full'?'Timed full mock':practiceMode === 'timed' ? 'Timed Exam' : 'Untimed Practice',
      subjects: selectedSubjects,
      score: scaledScore,
      totalScore: 100,
      percentage: percent,
      date: new Date().toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      subjectBreakdown: breakdown,
    };

    setLatestAttempt(attempt);
    // Keep React state updates pure; persistence happens in the account-specific effect.
    setAttemptHistory(previous => [attempt, ...previous].slice(0, 15));

    setStage('results');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Format Timer
  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // =========================================================================
  // VIEW 1: EXAM SETUP WIZARD
  // =========================================================================
  if (stage === 'setup') {
    return (
      <div className="space-y-6 font-sans">
        {/* Banner */}
        <div className="bg-[#08163b] rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-lg border border-[#0f2150]">
          <div className="relative z-10 max-w-2xl">
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-white/90 block mb-1">
              COMPUTER-BASED TEST (CBT) SIMULATOR
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-black text-white leading-tight">
              Examination Practice Centre
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
              Choose an examination and practise one subject at a time, or use the four-subject UTME format for JAMB. Questions currently available in this centre are original practice questions; they are not presented as official examination papers.
            </p>
          </div>
          <div className="absolute right-0 top-0 bottom-0 w-80 bg-gradient-to-l from-[#c62839]/20 to-transparent pointer-events-none" />
        </div>

        {/* Setup Configuration Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-white rounded-md border border-slate-200/90 p-6 sm:p-8 shadow-xs space-y-6">
            {/* 1. Exam Type */}
            <div>
              <label className="block text-xs font-bold text-[#0b1a42] uppercase tracking-wider mb-2">
                1. Examination Type
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  'JAMB (UTME)',
                  'Post-UTME Drills',
                  'WAEC O’Level',
                  'NECO SSCE',
                  'A’Level / IJMB',
                ].map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => { setExamType(type); setQuestionSource('sample'); setProviderError(''); setSelectedSubjects(type === 'JAMB (UTME)' || type === 'Post-UTME Drills' ? ['Use of English', ...selectedSubjects.filter(s => s !== 'Use of English').slice(0,3)] : [selectedSubjects.find(s => s !== 'Use of English') || 'Mathematics']); }}
                    className={`py-3 px-3 rounded-2xl text-xs font-bold border transition-all text-center cursor-pointer ${
                      examType === type
                        ? 'border-[#0b1a42] bg-[#0b1a42] text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Practice Mode */}
            <div>
              <label className="block text-xs font-bold text-[#0b1a42] uppercase tracking-wider mb-2">
                2. Practice Mode
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    id: 'timed',
                    title: 'Timed Simulation',
                    desc: 'Countdown timer with automatic submission and scoring.',
                    icon: Clock,
                  },
                  {
                    id: 'untimed',
                    title: 'Study Revision',
                    desc: 'Untimed session for learning at your own pace.',
                    icon: BookOpen,
                  },
                ].map((m) => {
                  const Icon = m.icon;
                  const active = practiceMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPracticeMode(m.id as 'timed' | 'untimed')}
                      className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                        active
                          ? 'border-[#c62839] bg-red-50/50 shadow-sm'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <Icon size={16} className={active ? 'text-[#c62839]' : 'text-slate-500'} />
                        <h4 className="text-xs font-bold text-[#0b1a42]">{m.title}</h4>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-tight">{m.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Subject Combination Selection */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold text-[#0b1a42] uppercase tracking-wider">
                  3. {isUtme ? 'Select 4 Subjects (English is Compulsory)' : 'Select 1 Subject'}
                </label>
                <span className="text-[11px] font-semibold text-slate-500">
                  {selectedSubjects.length} of {requiredSubjectCount} selected
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {availableSubjectsList.map((subj) => {
                  const isSelected = selectedSubjects.includes(subj);
                  const isEnglish = isUtme && subj === 'Use of English';
                  const hasQuestions = subjectsWithQuestions.has(subj);

                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => toggleSubject(subj)}
                      disabled={isEnglish}
                      className={`py-3 px-3.5 rounded-2xl text-xs font-bold border transition-all flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-950 font-bold'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-left">{subj}{!hasQuestions && <span className="block text-[10px] font-normal text-amber-700">Questions coming soon</span>}</span>
                      {isSelected ? (
                        <Check size={14} className="text-emerald-600 shrink-0" />
                      ) : (
                        <span className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-xs leading-6 text-slate-500">{isUtme ? 'Choose your intended UTME combination. Use of English is compulsory.' : 'Choose one subject for focused revision. Only subjects with available original practice questions can be started.'}</p>
              {!canStartExam && <p role="status" className="mt-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">{selectedSubjects.length !== requiredSubjectCount ? (isUtme ? 'Select exactly four subjects, including Use of English.' : 'Select one subject to continue.') : 'Questions are not yet available for: ' + unavailableSubjects.join(', ') + '. Select an available subject.'}</p>}
            </div>


            <div className="rounded-xl border border-slate-200 bg-[#f7f8fc] p-4 space-y-3"><label className="block text-sm font-bold text-[#111A43]">Question source<select className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3" value={questionSource} onChange={e=>{setQuestionSource(e.target.value as 'sample'|'aloc');setProviderError('');}}><option value="sample">Original practice questions</option>{isUtme && <option value="aloc">JAMB past questions</option>}</select></label>{questionSource==='aloc'&&<><label className="block text-sm font-bold">Examination year<select className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3" value={historicalYear || ''} disabled={historicalYearsLoading || !historicalYears.length} onChange={e=>setHistoricalYear(Number(e.target.value))}><option value="">{historicalYearsLoading?'Loading available years…':'Select examination year'}</option>{historicalYears.map(year=><option key={year} value={year}>{year}</option>)}</select></label><label className="block text-sm font-bold">Practice length<select value={historicalLength} onChange={e=>setHistoricalLength(e.target.value as 'drill'|'full')} className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"><option value="drill">Practice drill</option><option value="full">Full UTME practice · 180 questions · 120 minutes</option></select></label><p className="text-xs text-slate-600">{historicalLength==='full'?'A full practice paper requires 60 English questions and 40 questions for each of the other three subjects.':'A shorter practice session using available past questions.'}</p></>}{providerError&&<p role="alert" className="text-sm text-red-700">{providerError}</p>}</div>
            {/* 4. Duration Setting for Timed Mode */}
            {practiceMode === 'timed' && !(questionSource==='aloc'&&historicalLength==='full') && (
              <div>
                <label className="block text-xs font-bold text-[#0b1a42] uppercase tracking-wider mb-2">
                  4. Session Time Duration
                </label>
                <div className="flex items-center gap-3">
                  {[2,3,5,8,10,15,20,30].filter(mins => questionSource==='aloc' || Math.floor(mins)<=maxQuestionsPerSubject).map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMinutes(mins)}
                      className={`py-2 px-4 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        durationMinutes === mins
                          ? 'bg-[#0b1a42] text-white border-[#0b1a42]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {mins} Minutes
                    </button>
                  ))}
                </div>
              </div>
            )}

            {practiceMode === 'timed' && !(questionSource==='aloc'&&historicalLength==='full') && (
              <p className="text-xs text-slate-600">The system calculates <strong>{timedQuestionsPerSubject} questions per subject</strong> at 1 question per minute. The question mix is selected by the system. {questionSource==='sample'?'Available at this difficulty: '+selectedSubjects.map(subject=>subject+': '+difficultyFilteredBank.filter(q=>q.subject===subject).length).join(' · '):'Historical question availability is checked when you start.'}</p>
            )}
            {practiceMode === 'untimed' && !(questionSource==='aloc'&&historicalLength==='full') && (
              <div>
                <label className="block text-xs font-bold text-[#0b1a42] uppercase tracking-wider mb-2">4. Questions per subject</label>
                <select value={practiceQuestionCount} onChange={e=>setPracticeQuestionCount(Number(e.target.value))} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-[#111A43]">
                  {[1,2,3,4,5,10,15,20,30,40,50].filter(count=>questionSource==='aloc'||count<=maxQuestionsPerSubject).map(count=><option key={count} value={count}>{count} questions</option>)}
                </select>
                <p className="mt-2 text-xs text-slate-600">No countdown or expiry. Work through your selected questions at your own pace. {questionSource==='sample'?'Available at this difficulty: '+selectedSubjects.map(subject=>subject+': '+difficultyFilteredBank.filter(q=>q.subject===subject).length).join(' · '):'Historical question availability is checked when you start.'}</p>
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-[#0b1a42] uppercase tracking-wider mb-2">5. Question Difficulty</label>
              <select value={practiceDifficulty} onChange={e=>setPracticeDifficulty(e.target.value as 'mixed'|'easy'|'medium'|'hard')} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm font-semibold text-[#111A43]">
                <option value="mixed">Mixed difficulty</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
              </select>
              <p className="mt-2 text-xs text-slate-600">Difficulty is applied to questions with an actual provider or question-bank rating. Mixed includes all rated and unrated questions.</p>
            </div>
            {/* Launch Button */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
              <div className="text-xs text-slate-500">
                <span>Candidate: </span>
                <strong className="text-[#0b1a42]">{currentUser?.fullName}</strong>
                <span className="mx-2">•</span>
                <span className="font-mono">{currentUser?.regNumber}</span>
              </div>

              <button
                type="button"
                onClick={()=>void handleStartExam()}
                disabled={!canStartExam}
                className="inline-flex items-center gap-2 px-8 py-3.5 rounded-2xl bg-[#c62839] hover:bg-[#b01f30] text-white text-xs sm:text-sm font-bold shadow-lg shadow-[#c62839]/20 transition-all hover:scale-[1.01] active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play size={15} />
                <span>Begin Examination Now</span>
              </button>
            </div>
          </div>

          {/* Instructions & JAMB Keyboard Shortcuts Guide */}
          <div className="lg:col-span-4 space-y-6">
            {/* Shortcuts guide */}
            <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <Keyboard size={18} className="text-[#c62839]" />
                <h3 className="font-serif text-sm font-bold text-[#0b1a42]">
                  JAMB Keyboard Shortcuts
                </h3>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Choose Option A, B, C, D</span>
                  <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Keys A, B, C, D
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Previous Question</span>
                  <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Key P or ←
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Next Question</span>
                  <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Key N or →
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Clear Answer / Reverse</span>
                  <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Key R
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-600">Flag for Review</span>
                  <span className="font-mono font-bold bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    Key F
                  </span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-slate-600">Submit Examination</span>
                  <span className="font-mono font-bold bg-red-50 text-[#c62839] px-2 py-0.5 rounded border border-red-200">
                    Key S
                  </span>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 italic">
                Keyboard shortcuts operate in real time just like the official national CBT test centres.
              </p>
            </div>

            {attemptHistory.length>=2&&<section className="rounded-2xl border border-slate-200 bg-white p-5" aria-label="CBT practice progress">
              <h3 className="text-sm font-extrabold text-[#111A43]">Practice Progress</h3>
              <p className="mt-1 text-xs text-slate-600">Recent browser-saved practice attempts only. Compare attempts of the same type; these are not official exam records.</p>
              <div className="mt-4 space-y-2">{attemptHistory.slice(0,8).reverse().map((att,index)=>(
                <div key={att.id} className="flex items-center gap-3">
                  <span className="w-12 shrink-0 text-xs text-slate-500">#{index+1}</span>
                  <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={att.examType+' score'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={att.percentage}><div className="h-full rounded-full bg-[#111A43]" style={{width:Math.max(0,Math.min(100,att.percentage))+'%'}}/></div>
                  <span className="w-11 text-right text-xs font-bold text-[#111A43]">{att.percentage}%</span>
                </div>
              ))}</div>
              <p className="mt-3 text-xs text-slate-600">Last attempt: {attemptHistory[0]?.percentage}% · Previous: {attemptHistory[1]?.percentage}% · Change: {attemptHistory[0]?.percentage-attemptHistory[1]?.percentage>0?'+':''}{attemptHistory[0]?.percentage-attemptHistory[1]?.percentage} points</p>
            </section>}
            {/* Recent Attempts History */}
            {attemptHistory.length > 0 && (
              <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <h3 className="font-serif text-sm font-bold text-[#0b1a42] flex items-center gap-1.5">
                    <History size={15} className="text-[#0b1a42]" />
                    <span>Previous Practice Scores</span>
                  </h3>
                  <span className="text-[10px] text-slate-400 font-bold">
                    {attemptHistory.length} saved
                  </span>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {attemptHistory.slice(0, 5).map((att) => (
                    <div
                      key={att.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs flex items-center justify-between"
                    >
                      <div>
                        <p className="font-bold text-[#0b1a42]">{att.score} / {att.totalScore}</p>
                        <p className="text-[10px] text-slate-400">{att.date}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          att.percentage >= 60
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {att.percentage}%
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: FULLSCREEN CBT EXAMINATION EXPERIENCE
  // =========================================================================
  if (stage === 'exam') {
    return (
      <div ref={examScreenRef} className="fixed inset-0 z-[100] overflow-y-auto bg-[#eef2f5] p-3 sm:p-5 space-y-4 font-sans select-none">
        {/* Top Examination Control Strip */}
        <header className="bg-[#147b37] text-white rounded-md p-3 sm:p-4 border border-[#0c6028] shadow-md flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30">
          {/* Candidate identity & Subject selector */}
          <div className="flex items-center gap-4">
            <div>
              <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#f0bb5b] block">
                CANDIDATE: {currentUser?.fullName} ({currentUser?.regNumber})
              </span>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                {selectedSubjects.map((sub) => {
                  const isActive = activeSubject === sub;
                  return (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => {
                        setActiveSubject(sub);
                        setCurrentQuestionIndex(0);
                      }}
                      className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#c62839] text-white shadow-sm'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white'
                      }`}
                    >
                      {sub}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Timer & Controls */}
          <div className="flex items-center gap-3">
            {(practiceMode !== 'untimed' || (questionSource==='aloc'&&historicalLength==='full')) && (
              <div
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-mono text-sm sm:text-base font-bold shadow-inner ${
                  timeRemaining <= 120
                    ? 'bg-red-600 text-white animate-pulse'
                    : timeRemaining <= 300
                    ? 'bg-amber-500 text-white'
                    : 'bg-white/10 text-white border border-white/20'
                }`}
              >
                <Clock size={16} />
                <span>{formatTime(timeRemaining)}</span>
              </div>
            )}

            <button type="button" onClick={() => setCalculatorOpen(true)} className="rounded bg-white/15 px-3 py-2 text-xs font-bold hover:bg-white/25" title="Open calculator">Calculator</button>
            <button type="button" onClick={enterExamFullscreen} className="rounded bg-white/15 px-3 py-2 text-xs font-bold hover:bg-white/25">Fullscreen</button>
            {/* Mobile Question Palette Toggle */}
            <button
              type="button"
              onClick={() => setShowPaletteDrawer(!showPaletteDrawer)}
              className="lg:hidden px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition-colors"
            >
              Palette ({totalAnsweredCount}/{totalQuestionsCount})
            </button>

            <button
              type="button"
              onClick={() => setKeyboardHelpOpen(true)}
              className="hidden sm:inline-flex p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition-colors cursor-pointer"
              title="Keyboard shortcuts"
            >
              <Keyboard size={16} />
            </button>

            {/* Final Submission Button */}
            <button
              type="button"
              onClick={() => setIsSubmitModalOpen(true)}
              className="px-4 py-2 rounded bg-red-700 hover:bg-red-800 text-xs font-bold text-white shadow-md transition-all cursor-pointer"
            >
              Submit Exam
            </button>
          </div>
        </header>

        <div className="flex flex-wrap items-center gap-3 rounded border border-slate-200 bg-white p-3 text-xs text-slate-700">
          <span className="font-bold">Practice exam · {currentUser?.fullName || 'Candidate'}</span>
          <span>Answered {totalAnsweredCount}/{totalQuestionsCount}</span>
          <span className="ml-auto font-semibold">{cameraEnabled ? 'Camera preview on · Not recording' : 'Camera off · Not recording'}</span>
          <button type="button" onClick={cameraEnabled ? stopCamera : enableCamera} className="rounded bg-slate-800 px-3 py-2 font-bold text-white">{cameraEnabled ? 'Turn off camera' : 'Enable camera preview'}</button>
          {cameraEnabled && <video ref={cameraVideoRef} autoPlay muted playsInline aria-label="Your camera preview" className="h-24 w-32 rounded bg-black object-cover"/>}
          {cameraError && <p role="alert" className="w-full text-red-700">{cameraError}</p>}
          {fullscreenError && <p role="status" className="w-full text-amber-700">{fullscreenError}</p>}
        </div>
        {/* Examination Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Main Question Panel (8 cols) */}
          <div className="lg:col-span-8 bg-white rounded-3xl border border-slate-200/90 p-5 sm:p-8 shadow-sm space-y-6">
            {activeQuestion ? (
              <>
                {/* Header: Question Number & Action Tools */}
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-[#0b1a42]">
                      Question {currentQuestionIndex + 1} of {currentSubjectQuestions.length}
                    </span>
                    <span className="text-xs text-slate-400 font-medium hidden sm:inline">
                      • {activeQuestion.topic}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => toggleFlag(activeQuestion.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                        flagged.includes(activeQuestion.id)
                          ? 'bg-amber-100 text-amber-900 border border-amber-300'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <Flag size={13} />
                      <span>{flagged.includes(activeQuestion.id) ? 'Flagged' : 'Flag'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => clearResponse(activeQuestion.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={12} />
                      <span>Clear</span>
                    </button>
                  </div>
                </div>

                {/* Comprehension Passage (if applicable) */}
                {activeQuestion.passage && (
                  <div className="p-4 rounded-2xl bg-amber-50/60 border border-amber-200 text-xs text-slate-700 leading-relaxed max-h-40 overflow-y-auto">
                    <p className="font-bold text-[#0b1a42] uppercase text-[10px] mb-1">
                      Read the passage below carefully:
                    </p>
                    <p>{activeQuestion.passage}</p>
                  </div>
                )}

                {/* Question Prompt */}
                <div className="py-2">
                  <h3 className="text-base sm:text-lg font-semibold text-[#08163b] leading-relaxed">
                    {activeQuestion.prompt}
                  </h3>
                </div>

                {/* Options (A, B, C, D) */}
                <div className="space-y-3 pt-2">
                  {activeQuestion.options.map((option, idx) => {
                    const letter = String.fromCharCode(65 + idx);
                    const isSelected = answers[activeQuestion.id] === idx;

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => selectAnswer(activeQuestion.id, idx)}
                        className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center gap-3.5 cursor-pointer min-h-[50px] ${
                          isSelected
                            ? 'border-[#0b1a42] bg-[#0b1a42] text-white shadow-md'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 text-slate-800'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 rounded-xl font-bold flex items-center justify-center shrink-0 text-xs ${
                            isSelected
                              ? 'bg-white text-[#0b1a42]'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {letter}
                        </span>
                        <span className="text-xs sm:text-sm font-medium leading-snug flex-1">
                          {option}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Question Navigation Controls (Previous / Next) */}
                <div className="pt-6 border-t border-slate-100 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={currentQuestionIndex === 0}
                    onClick={() => setCurrentQuestionIndex((prev) => prev - 1)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-[#0b1a42] hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ChevronLeft size={16} />
                    <span>Previous</span>
                  </button>

                  <span className="text-xs text-slate-400 font-medium hidden sm:inline">
                    Shortcut: Key P for Previous, N for Next
                  </span>

                  <button
                    type="button"
                    disabled={currentQuestionIndex === currentSubjectQuestions.length - 1}
                    onClick={() => setCurrentQuestionIndex((prev) => prev + 1)}
                    className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-[#0b1a42] hover:bg-[#152e69] text-white text-xs font-bold disabled:opacity-40 transition-colors shadow-sm cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              </>
            ) : (
              <div className="p-8 text-center text-slate-500">
                <p>No questions found for this subject.</p>
              </div>
            )}
          </div>

          {/* Desktop Right Question Palette (4 cols) */}
          <aside className="hidden lg:block lg:col-span-4 bg-white rounded-md border border-slate-200/90 p-6 shadow-xs space-y-5 sticky top-36">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h4 className="font-serif text-sm font-bold text-[#0b1a42]">
                {activeSubject} Palette
              </h4>
              <span className="text-[11px] font-bold text-slate-500">
                {currentSubjectQuestions.filter((q) => answers[q.id] !== undefined).length}/
                {currentSubjectQuestions.length} Answered
              </span>
            </div>

            {/* Legend */}
            <div className="grid grid-cols-2 gap-2 text-[10px] text-slate-600">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-emerald-500" />
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-red-500" />
                <span>Unanswered</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-amber-400" />
                <span>Flagged</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-md bg-[#1765ba]" />
                <span>Current</span>
              </div>
            </div>

            {/* Questions Numbers Grid */}
            <div className="grid grid-cols-5 gap-2 pt-2">
              {currentSubjectQuestions.map((q, idx) => {
                const isAnswered = answers[q.id] !== undefined;
                const isCurrent = idx === currentQuestionIndex;
                const isFlagged = flagged.includes(q.id);

                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentQuestionIndex(idx)}
                    className={`h-10 rounded-xl text-xs font-bold relative flex items-center justify-center transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-[#1765ba] text-white ring-2 ring-[#1765ba] ring-offset-2'
                        : isFlagged
                        ? 'bg-amber-100 text-amber-900 border border-amber-300'
                        : isAnswered
                        ? 'bg-emerald-500 text-white'
                        : 'bg-red-500 text-white hover:bg-red-600'
                    }`}
                  >
                    {idx + 1}
                    {isFlagged && !isCurrent && (
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Overall Examination Progress */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <div className="flex items-center justify-between font-bold text-[#0b1a42]">
                <span>Total Answered:</span>
                <span>
                  {totalAnsweredCount} / {totalQuestionsCount}
                </span>
              </div>
              <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full transition-all"
                  style={{
                    width: `${(totalAnsweredCount / (totalQuestionsCount || 1)) * 100}%`,
                  }}
                />
              </div>
            </div>
          </aside>
        </div>

        {calculatorOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Practice calculator">
            <div className="w-full max-w-sm rounded-xl bg-white p-5 shadow-2xl">
              <div className="mb-4 flex items-center justify-between"><h3 className="font-bold text-[#08163b]">Practice calculator</h3><button type="button" onClick={() => setCalculatorOpen(false)} aria-label="Close calculator"><X size={20}/></button></div>
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <input type="number" aria-label="First number" value={calcA} onChange={e => setCalcA(e.target.value)} className="min-w-0 rounded border p-2"/>
                <select aria-label="Operation" value={calcOperation} onChange={e => setCalcOperation(e.target.value)} className="rounded border p-2"><option>+</option><option>-</option><option>×</option><option>÷</option></select>
                <input type="number" aria-label="Second number" value={calcB} onChange={e => setCalcB(e.target.value)} className="min-w-0 rounded border p-2"/>
              </div>
              <p className="mt-4 rounded bg-slate-100 p-4 text-lg font-bold text-[#08163b]">Result: {calcA === '' || calcB === '' ? '—' : calcOperation === '÷' && Number(calcB) === 0 ? 'Undefined' : calcOperation === '+' ? Number(calcA) + Number(calcB) : calcOperation === '-' ? Number(calcA) - Number(calcB) : calcOperation === '×' ? Number(calcA) * Number(calcB) : Number(calcA) / Number(calcB)}</p>
              <p className="mt-2 text-xs text-slate-500">Basic practice calculator; not a reproduction of JAMB's calculator.</p>
            </div>
          </div>
        )}

        {/* Mobile Palette Drawer Overlay */}
        {showPaletteDrawer && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setShowPaletteDrawer(false)}
            />
            <div className="fixed bottom-0 inset-x-0 bg-white rounded-t-3xl p-6 shadow-2xl z-50 max-h-[70vh] overflow-y-auto space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h4 className="font-serif text-sm font-bold text-[#0b1a42]">
                  {activeSubject} Question Palette
                </h4>
                <button
                  type="button"
                  onClick={() => setShowPaletteDrawer(false)}
                  className="p-1 rounded-lg text-slate-500"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-5 gap-2.5">
                {currentSubjectQuestions.map((q, idx) => {
                  const isAnswered = answers[q.id] !== undefined;
                  const isCurrent = idx === currentQuestionIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setCurrentQuestionIndex(idx);
                        setShowPaletteDrawer(false);
                      }}
                      className={`h-12 rounded-xl text-xs font-bold flex items-center justify-center ${
                        isCurrent
                          ? 'bg-[#0b1a42] text-white'
                          : isAnswered
                          ? 'bg-emerald-500 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Keyboard Shortcuts Modal */}
        {keyboardHelpOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <div className="bg-white rounded-3xl p-6 max-w-sm w-full shadow-2xl space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h4 className="font-serif text-sm font-bold text-[#0b1a42]">
                  Keyboard Shortcuts
                </h4>
                <button
                  type="button"
                  onClick={() => setKeyboardHelpOpen(false)}
                  className="p-1 rounded-lg text-slate-500"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="space-y-2 text-xs">
                <p><strong>A, B, C, D:</strong> Select answer option</p>
                <p><strong>P or ←:</strong> Previous question</p>
                <p><strong>N or →:</strong> Next question</p>
                <p><strong>R:</strong> Return from submission confirmation</p><p><strong>Y:</strong> Confirm submission</p>
                <p><strong>F:</strong> Flag / Unflag question</p>
                <p><strong>S:</strong> Open submit modal</p>
              </div>
              <button
                type="button"
                onClick={() => setKeyboardHelpOpen(false)}
                className="w-full py-2.5 rounded-xl bg-[#0b1a42] text-white text-xs font-bold"
              >
                Close Guide
              </button>
            </div>
          </div>
        )}

        {/* Final Submission Confirmation Dialog */}
        {isSubmitModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 max-w-md w-full shadow-2xl space-y-5">
              <div className="text-center">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
                  <ShieldAlert size={26} />
                </div>
                <h3 className="font-serif text-xl font-bold text-[#0b1a42]">
                  Submit Examination?
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Once submitted, your responses will be evaluated and graded immediately.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Questions:</span>
                  <strong className="text-[#0b1a42]">{totalQuestionsCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Answered Questions:</span>
                  <strong className="text-emerald-700">{totalAnsweredCount}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Unanswered Questions:</span>
                  <strong className="text-[#c62839]">
                    {totalQuestionsCount - totalAnsweredCount}
                  </strong>
                </div>
                {totalQuestionsCount - totalAnsweredCount > 0 && (
                  <p className="text-[11px] text-amber-700 font-semibold pt-1 border-t border-slate-200">
                    Warning: You still have {totalQuestionsCount - totalAnsweredCount} unanswered questions!
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setIsSubmitModalOpen(false)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Return to Exam
                </button>
                <button
                  type="button"
                  onClick={handleForceSubmit}
                  className="flex-1 py-3 rounded-xl bg-[#c62839] hover:bg-[#b01f30] text-xs font-bold text-white shadow-md cursor-pointer"
                >
                  Confirm &amp; Grade
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 3: EXAMINATION PERFORMANCE REPORT & REVIEW
  // =========================================================================
  return (
    <div className="space-y-6 font-sans">
      {/* Score Summary Banner */}
      <div className="bg-[#08163b] rounded-3xl p-6 sm:p-8 text-white relative overflow-hidden shadow-lg border border-[#0f2150]">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#f0bb5b] block mb-1">
              PRACTICE CBT EVALUATION REPORT
            </span>
            <h1 className="font-serif text-2xl sm:text-3xl font-black text-white">
              Examination Performance Sheet
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Candidate: <strong>{currentUser?.fullName}</strong> ({currentUser?.regNumber}) • {latestAttempt?.mode}
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur rounded-2xl p-4 border border-white/20 text-center shrink-0">
            <span className="text-[10px] font-bold text-slate-300 uppercase block">
              Aggregate Score
            </span>
            <p className="font-serif text-3xl sm:text-4xl font-black text-[#f0bb5b] mt-0.5">
              {latestAttempt?.score} / {latestAttempt?.totalScore}
            </p>
            <span className="text-[10px] font-bold text-emerald-300">
              {latestAttempt?.percentage}% Overall Mastery
            </span>
          </div>
        </div>
      </div>

      {/* Revision priorities from the submitted practice paper. */}
      {revisionTopics.length>0&&<section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <h3 className="font-serif text-lg font-extrabold text-[#111A43]">Topic Performance & Revision Priorities</h3>
        <p className="mt-2 text-xs text-slate-600">Lowest-scoring topics appear first. Historical papers without topic metadata are grouped under their source year; this is a practice report, not an official result.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {revisionTopics.map(t=>{const pct=Math.round(t.correct/t.total*100);return <div key={t.subject+'::'+t.topic} className="rounded-xl border border-slate-200 bg-[#F7F8FC] p-4">
            <div className="flex items-center justify-between gap-3"><strong className="text-sm text-[#111A43]">{t.subject} · {t.topic}</strong><span className="text-sm font-bold">{pct}%</span></div>
            <p className="mt-1 text-xs text-slate-600">{t.correct}/{t.total} correct · {t.answered} attempted</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-[#C62839]" style={{width:pct+'%'}}/></div>
            <p className="mt-2 text-xs text-slate-600">{pct<60?'Priority: review this topic before your next attempt.':'Keep practising to maintain this result.'}</p>
          </div>})}
        </div>
      </section>}
      {/* Subject-by-Subject Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {latestAttempt &&
          Object.entries(latestAttempt.subjectBreakdown).map(([sub, data]) => {
            const pct = Math.round((data.correct / (data.total || 1)) * 100);
            return (
              <div
                key={sub}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-[#0b1a42] truncate max-w-[130px]">
                    {sub}
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      pct >= 60 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {pct}%
                  </span>
                </div>
                <p className="font-serif text-2xl font-black text-[#0b1a42]">
                  {data.correct} / {data.total}
                </p>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${pct >= 60 ? 'bg-emerald-500' : 'bg-[#c62839]'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
      </div>

      {/* Question-by-Question Solution Review */}
      <div className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-100 gap-3">
          <div>
            <h3 className="font-serif text-lg font-bold text-[#0b1a42]">
              Detailed Question Solutions &amp; Explanations
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Review correct answer rationales compiled by University Pathway educators.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setStage('setup')}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#c62839] hover:bg-[#b01f30] text-white text-xs font-bold shadow-md transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw size={14} />
            <span>Retake or Start New Session</span>
          </button>
        </div>

        <div className="space-y-4">
          {examQuestions.map((q, idx) => {
            const userAnswer = answers[q.id];
            const isCorrect = userAnswer === q.answer;
            const isAnswered = userAnswer !== undefined;

            return (
              <article
                key={q.id}
                className={`p-5 rounded-2xl border transition-all ${
                  isCorrect
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : 'border-red-200 bg-red-50/20'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {q.subject} • Question {idx + 1}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold flex items-center gap-1 ${
                      isCorrect
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {isCorrect ? (
                      <>
                        <Check size={11} /> Correct
                      </>
                    ) : (
                      <>
                        <X size={11} /> {isAnswered ? 'Incorrect' : 'Unanswered'}
                      </>
                    )}
                  </span>
                </div>

                <p className="text-xs sm:text-sm font-bold text-[#0b1a42] leading-relaxed">
                  {q.prompt}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3 text-xs">
                  <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                    <span className="text-[10px] text-slate-400 font-bold block">Your Answer:</span>
                    <strong className={isCorrect ? 'text-emerald-700' : 'text-red-700'}>
                      {isAnswered
                        ? `${String.fromCharCode(65 + userAnswer)}. ${q.options[userAnswer]}`
                        : 'No answer selected'}
                    </strong>
                  </div>

                  <div className="p-2.5 rounded-xl bg-white border border-emerald-300">
                    <span className="text-[10px] text-emerald-600 font-bold block">Correct Key:</span>
                    <strong className="text-emerald-800">
                      {String.fromCharCode(65 + q.answer)}. {q.options[q.answer]}
                    </strong>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-slate-200 bg-white/80 p-3 text-xs leading-relaxed text-slate-600">
                  <strong className="mb-1 block text-[11px] text-[#0b1a42]">Solution &amp; Explanation</strong>
                  {q.explanation?.trim()?<p className="whitespace-pre-wrap">{q.explanation}</p>:<p className="text-amber-700">A worked explanation has not been provided for this question yet. The correct answer is shown above; this item needs an educator-verified solution before it can be used as a fully explained revision question.</p>}
                  {q.solutionSteps?.length>0&&<ol className="mt-2 list-decimal space-y-1 pl-5">{q.solutionSteps.map((step:string,stepIndex:number)=><li key={stepIndex}>{step}</li>)}</ol>}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
