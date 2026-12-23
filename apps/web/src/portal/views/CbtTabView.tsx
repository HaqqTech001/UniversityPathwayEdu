import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Award,BookOpenCheck,CalendarClock,Pause,Play,ShieldCheck} from 'lucide-react';
import {getStudentToken} from '../../context/AuthContext';
import type {StudentUser} from '../../context/AuthContext';
import {upecAuthApi} from '../../lib/upecAuthApi';
import InstitutionalAssessments from '../InstitutionalAssessments';

type PracticeQuestion={id:string;subject:string;prompt:string;options:Record<string,string>;imageUrl?:string|null};
type PracticeSession={id:string;status:string;timed:boolean;deadlineAt:string|null;questionCount:number;currentQuestionIndex:number;answers:Record<string,string>;subjectProgress:Record<string,{total:number;answered:number;completed:boolean}>;questions:PracticeQuestion[];score?:{score:number;totalQuestions:number;correct:number;answered:number;subjects:Array<{subject:string;score:number;correct:number;total:number;answered:number}>};review?:Array<any>;lastSavedAt?:string};
type HistoryItem={id:string;mode:string;status:string;question_count:number;timed:boolean;score_summary:any;started_at:string;submitted_at:string|null};
const SUBJECTS=[['english','Use of English'],['mathematics','Mathematics'],['physics','Physics'],['chemistry','Chemistry'],['biology','Biology'],['government','Government'],['economics','Economics'],['literature-in-english','Literature in English'],['commerce','Commerce'],['accounting','Principles of Accounts'],['geography','Geography'],['history','History'],['crs','Christian Religious Studies'],['irs','Islamic Religious Studies'],['agricultural-science','Agricultural Science']] as const;
const fmt=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
const departmentSubjects:Record<string,string[]>={science:['mathematics','physics','chemistry','biology','agricultural-science','geography','economics'],arts:['government','literature-in-english','history','crs','irs','economics','geography'],commercial:['mathematics','economics','accounting','commerce','geography','government'],not_decided:SUBJECTS.map(([id])=>id)};
const normaliseDepartment=(value:unknown)=>{const key=String(value||'').toLowerCase().replace(/[^a-z]/g,'');if(key.includes('science'))return 'science';if(key.includes('art'))return 'arts';if(key.includes('commercial')||key.includes('commerce')||key.includes('socialscience'))return 'commercial';return 'not_decided';};
const defaultSubjects=(department:string,exam:string)=>{const available=departmentSubjects[department]||departmentSubjects.not_decided;if(exam==='utme')return ['english',...available.filter(subject=>subject!=='english').slice(0,3)];return [available.includes('mathematics')?'mathematics':available[0]||'english'];};
const formatQuestionText=(value:unknown)=>{
 const superscript:Record<string,string>={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','=':'⁼','(':'⁽',')':'⁾','n':'ⁿ','i':'ⁱ'};
 const subscript:Record<string,string>={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','+':'₊','-':'₋','=':'₌','(':'₍',')':'₎'};
 const map=(text:string,table:Record<string,string>)=>Array.from(text.replace(/<[^>]*>/g,'')).map(char=>table[char]||char).join('');
 return String(value??'')
  .replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi,(_,text)=>map(String(text),superscript))
  .replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi,(_,text)=>map(String(text),subscript))
  .replace(/<br\s*\/?\s*>/gi,'\n')
  .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi,'\n')
  .replace(/<[^>]*>/g,'')
  .replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/&times;/gi,'×').replace(/&divide;/gi,'÷').replace(/&minus;/gi,'−').replace(/&plusmn;/gi,'±').replace(/&pi;/gi,'π').replace(/&radic;/gi,'√')
  .replace(/&#(\d+);/g,(_,code)=>String.fromCodePoint(Number(code)))
  .replace(/&#x([\da-f]+);/gi,(_,code)=>String.fromCodePoint(parseInt(code,16)))
  .replace(/[ \t]+\n/g,'\n').trim();
};

export default function CbtTabView({currentUser,onNavigateTab:_onNavigateTab}: {currentUser:StudentUser;onNavigateTab:(tab:string)=>void}) {
 const [history,setHistory]=useState<HistoryItem[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const applicationForm=currentUser.application?.formData||{};
 const [department,setDepartment]=useState(()=>normaliseDepartment(applicationForm.utmeDepartment||applicationForm.ssceDepartment||applicationForm.ijmbDepartment));
 const [exam,setExam]=useState('utme');
 const [selectedSubjects,setSelectedSubjects]=useState<string[]>(()=>defaultSubjects(normaliseDepartment(applicationForm.utmeDepartment||applicationForm.ssceDepartment||applicationForm.ijmbDepartment),'utme'));
 const [year]=useState(2026);
 const [availableYears,setAvailableYears]=useState<number[]>([]);
 const [yearsLoading,setYearsLoading]=useState(false);
 const [yearsError,setYearsError]=useState('');
 useEffect(()=>{
  if(exam!=='utme'||!selectedSubjects.length){setAvailableYears([]);setYearsError('');setYearsLoading(false);return;}
  let active=true;
  const accessToken=getStudentToken();
  if(!accessToken){setAvailableYears([]);setYearsError('Please sign in again to load available JAMB question years.');return;}
  const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
  setYearsLoading(true);setYearsError('');setAvailableYears([]);
  Promise.all(selectedSubjects.map(async subject=>{
   const response=await fetch(base+'/api/student/practice/utme/subjects/'+encodeURIComponent(subject)+'/years',{headers:{Authorization:'Bearer '+accessToken}});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||'Unable to load available JAMB question years.');
   return (Array.isArray(data.years)?data.years:[]).map((row:any)=>Number(typeof row==='number'||typeof row==='string'?row:row?.year)).filter((value:number)=>Number.isInteger(value));
  })).then(lists=>{
   if(!active)return;
   const common=lists.length?lists[0].filter((candidate:number)=>lists.every((list:number[])=>list.includes(candidate))):[];
   const sorted=[...new Set(common)].sort((a,b)=>b-a);
   setAvailableYears(sorted);
   if(!sorted.includes(2026))setYearsError('2026 questions are not currently available for every selected subject. The practice year remains fixed at 2026; older papers will not be substituted.');
  }).catch(error=>{
   if(active){setAvailableYears([]);setYearsError(error instanceof Error?error.message:'Unable to load available JAMB question years.');}
  }).finally(()=>{if(active)setYearsLoading(false);});
  return()=>{active=false;};
 },[exam,selectedSubjects.join('|')]);
 const [mode,setMode]=useState<'practice'|'revision'>('practice');
 const [timed,setTimed]=useState(true);
 const [duration,setDuration]=useState(30);
 const [questionCount,setQuestionCount]=useState(20);
 const [creating,setCreating]=useState(false);
 const [session,setSession]=useState<PracticeSession|null>(null);
 const [activeIndex,setActiveIndex]=useState(0);
 const [saving,setSaving]=useState(false);
 const [saveState,setSaveState]=useState('Saved');
 const [remaining,setRemaining]=useState<number|null>(null);
 const [submitting,setSubmitting]=useState(false);
 const timerSubmitted=useRef(false);
 const [result,setResult]=useState<PracticeSession|null>(null);
 const saveQueue=useRef<Promise<void>>(Promise.resolve());
 const failedSaves=useRef(false);
 const retrySave=async(sessionId:string,payload:{questionId:string;answer:string|null;currentQuestionIndex:number})=>{
  let lastError:unknown;
  for(let attempt=0;attempt<3;attempt++){
   try{return await upecAuthApi.cbtSavePractice(token(),sessionId,payload);}
   catch(error){lastError=error;if(attempt<2)await new Promise(resolve=>window.setTimeout(resolve,500*(attempt+1)));}
  }
  throw lastError instanceof Error?lastError:new Error('Your answer could not be saved.');
 };
 const token=()=>{const value=getStudentToken();if(!value)throw new Error('Please sign in again.');return value;};
 const refreshHistory=useCallback(async()=>{const data=await upecAuthApi.cbtPracticeHistory(token());setHistory(data.sessions||[]);},[]);
 useEffect(()=>{let alive=true;setLoading(true);refreshHistory().catch(e=>{if(alive)setError(e.message||'Practice history is unavailable.');}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[refreshHistory]);
 useEffect(()=>{if(!session?.timed||!session.deadlineAt)return;const tick=()=>setRemaining(Math.max(0,Math.ceil((Date.parse(session.deadlineAt!)-Date.now())/1000)));tick();const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer);},[session?.id,session?.deadlineAt,session?.timed]);
 const requiredSubjectCount=exam==='utme'?4:exam==='waec'?8:exam==='neco'?8:1;
 const maxSubjectCount=exam==='waec'||exam==='neco'?9:requiredSubjectCount;
 const start=async()=>{
  if(selectedSubjects.length<requiredSubjectCount||selectedSubjects.length>maxSubjectCount||exam==='utme'&&!selectedSubjects.includes('english')||exam==='waec'&&(!selectedSubjects.includes('english')||!selectedSubjects.includes('mathematics'))){setError(exam==='utme'?'Choose Use of English and exactly three other subjects for JAMB.':exam==='waec'?'Choose 8 or 9 WAEC subjects, including compulsory English Language and General Mathematics.':exam==='neco'?'Choose 8 or 9 NECO subjects, following the approved compulsory and departmental requirements.':'Choose the subject combination configured for this Post-UTME.');return;}
  if(exam==='utme'&&!availableYears.includes(2026)){setError('The 2026 JAMB question set is not available for all four selected subjects yet.');return;}
  if(exam!=='utme'&&questionCount<1){setError('Choose at least one question.');return;}
  setCreating(true);setError('');
  try{const data=await upecAuthApi.cbtCreatePractice(token(),{subjects:selectedSubjects,exam,year,mode,timed:exam==='utme'?true:timed,durationMinutes:exam==='utme'?120:timed?duration:undefined,questionCount:exam==='utme'?180:timed?undefined:questionCount});setSession(data.session);setResult(null);setActiveIndex(0);setSaveState('Saved');}
  catch(e){setError(e instanceof Error?e.message:'Unable to start practice.');}
  finally{setCreating(false);}
 };
 const restore=async(id:string)=>{setError('');try{const data=await upecAuthApi.cbtGetPractice(token(),id);if(['submitted','expired'].includes(data.session.status)){setResult(data.session);setSession(null);}else{setSession(data.session);setActiveIndex(data.session.currentQuestionIndex||0);if(data.session.status==='paused'){const resumed=await upecAuthApi.cbtResumePractice(token(),id);setSession((current:PracticeSession|null)=>current?{...current,status:'active',deadlineAt:resumed.session.deadlineAt}:current);}}}catch(e){setError(e instanceof Error?e.message:'Unable to restore this session.');}};
 const persist=(questionId:string,answer:string|null,index:number)=>{if(!session)return Promise.resolve();const sessionId=session.id;const payload={questionId,answer,currentQuestionIndex:index};const operation=saveQueue.current.catch(()=>{}).then(async()=>{setSaving(true);setSaveState('Saving…');try{await retrySave(sessionId,payload);failedSaves.current=false;setSaveState('All changes saved');}catch(e){failedSaves.current=true;setSaveState('Not saved — reconnecting');setError(e instanceof Error?e.message:'Your answer could not be saved. Please retry before submitting.');throw e;}finally{setSaving(false);}});saveQueue.current=operation;operation.catch(()=>{});return operation;};
 const choose=(answer:string)=>{if(!session)return;const q=session.questions[activeIndex];const next={...session,answers:{...session.answers,[q.id]:answer}};setSession(next);void persist(q.id,answer,activeIndex);};
 const navigate=(index:number)=>{if(!session||index<0||index>=session.questions.length)return;setActiveIndex(index);const q=session.questions[index];void persist(q.id,session.answers[q.id]||null,index);};
 const pause=async()=>{if(!session)return;try{await saveQueue.current;if(failedSaves.current)throw new Error('Some answers are not saved yet. Reconnect and try again.');await upecAuthApi.cbtPausePractice(token(),session.id);setSession(null);await refreshHistory();}catch(e){setError(e instanceof Error?e.message:'Could not pause practice.');}};
 const submit=async()=>{if(!session||submitting)return;setSubmitting(true);setError('');try{await saveQueue.current;if(failedSaves.current)throw new Error('Some answers are not saved yet. Reconnect before submitting so your latest answers are not lost.');const data=await upecAuthApi.cbtSubmitPractice(token(),session.id);setResult(data.session);setSession(null);await refreshHistory();}catch(e){setError(e instanceof Error?e.message:'Could not submit practice.');}finally{setSubmitting(false);}};
 useEffect(()=>{if(session?.timed&&remaining===0&&!timerSubmitted.current){timerSubmitted.current=true;void submit();}if(!session)timerSubmitted.current=false;},[session?.id,remaining]);
 const activeQuestion=session?.questions[activeIndex];
 const answered=session?Object.keys(session.answers||{}).length:0;
 const percent=session?.questions.length?Math.round(answered/session.questions.length*100):0;
 if(result)return <div className="space-y-5">
  <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><Award size={24}/></span><div><h2 className="text-xl font-bold text-[#111A43]">Practice completed</h2><p className="text-sm text-slate-500">Your result is ready immediately.</p></div></div>
   <div className="mt-6 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Overall score</p><p className="mt-1 text-3xl font-black text-[#111A43]">{result.score?.score??0}%</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Correct answers</p><p className="mt-1 text-3xl font-black text-[#111A43]">{result.score?.correct??0}/{result.score?.totalQuestions??result.questionCount}</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Questions answered</p><p className="mt-1 text-3xl font-black text-[#111A43]">{result.score?.answered??0}</p></div></div>
   <h3 className="mt-7 font-bold text-[#111A43]">Subject performance</h3><div className="mt-3 grid gap-3 sm:grid-cols-2">{(result.score?.subjects||[]).map((s:any)=><div key={s.subject} className="rounded-xl border border-slate-200 p-4"><div className="flex justify-between gap-3"><span className="font-semibold capitalize">{s.subject.replaceAll('-',' ')}</span><strong>{s.score}%</strong></div><p className="mt-1 text-xs text-slate-500">{s.correct} correct out of {s.total}</p></div>)}</div></section>
   <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><h3 className="font-bold text-[#111A43]">Corrections and explanations</h3><div className="mt-4 space-y-4">{(result.review||[]).map((q:any,i:number)=><article key={q.id} className="rounded-xl border border-slate-200 p-4"><div className="flex items-start justify-between gap-3"><p className="font-semibold text-[#111A43]">{i+1}. {formatQuestionText(q.prompt)}</p><span className={q.isCorrect?'text-emerald-700':'text-red-700'}>{q.isCorrect?'Correct':'Incorrect'}</span></div><p className="mt-2 text-sm text-slate-600">Your answer: {q.chosenAnswer||'Not answered'} · Correct answer: {q.correctAnswer}</p>{q.explanation&&<p className="mt-2 text-sm text-slate-600">{formatQuestionText(q.explanation)}</p>}</article>)}</div><button onClick={()=>{setResult(null);void refreshHistory();}} className="mt-5 rounded-xl bg-[#111A43] px-5 py-3 text-sm font-bold text-white">Back to CBT</button></section>
 </div>;
 if(session&&activeQuestion)return <section className="space-y-4">
  <header className="rounded-2xl bg-[#111A43] p-4 text-white sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-300">Personal practice</p><h2 className="text-lg font-bold">{activeQuestion.subject.replaceAll('-',' ').replace(/^./,x=>x.toUpperCase())}</h2></div><div className="flex items-center gap-3"><span className="text-xs text-slate-200">{saveState}</span>{session.timed&&<span role="timer" className="rounded-lg bg-white/10 px-3 py-2 font-mono text-lg">{fmt(remaining??0)}</span>}<button onClick={()=>void pause()} className="inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm"><Pause size={16}/>Pause</button></div></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#D5A75B]" style={{width:percent+'%'}}/></div><div className="mt-2 flex justify-between text-xs text-slate-300"><span>{answered} of {session.questions.length} answered</span><span>Question {activeIndex+1} of {session.questions.length}</span></div></header>
  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]"><article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Question {activeIndex+1}</p><h3 className="mt-4 whitespace-pre-wrap text-base font-semibold leading-8 text-[#111A43] sm:text-lg">{formatQuestionText(activeQuestion.prompt)}</h3>{activeQuestion.imageUrl&&<img src={activeQuestion.imageUrl} alt="Question illustration" className="mt-4 max-h-72 max-w-full rounded-xl object-contain"/>}<div className="mt-6 grid gap-3">{Object.entries(activeQuestion.options).map(([key,value])=><button key={key} onClick={()=>choose(key)} className={'flex min-w-0 items-start gap-3 rounded-xl border p-4 text-left text-sm transition-colors '+(session.answers[activeQuestion.id]===key?'border-[#111A43] bg-[#111A43]/5 ring-1 ring-[#111A43]':'border-slate-200 hover:border-slate-400')}><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold">{key}</span><span className="min-w-0 break-words">{formatQuestionText(value)}</span></button>)}</div><div className="mt-7 flex flex-wrap items-center justify-between gap-3"><button disabled={activeIndex===0} onClick={()=>navigate(activeIndex-1)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold disabled:opacity-40">Previous</button><div className="flex flex-wrap gap-2"><button disabled={activeIndex===session.questions.length-1} onClick={()=>navigate(activeIndex+1)} className="rounded-xl bg-[#111A43] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">Next question</button><button disabled={submitting} onClick={()=>void submit()} className="rounded-xl bg-[#C62839] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Submit practice</button></div></div><p className="mt-3 text-xs text-slate-500" role="status">{saving?'Saving your answer…':saveState}</p></article>
  <aside className="rounded-2xl border border-slate-200 bg-white p-4"><h3 className="font-bold text-[#111A43]">Question navigator</h3><div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-4">{session.questions.map((q,i)=><button key={q.id} onClick={()=>navigate(i)} aria-label={'Go to question '+(i+1)} className={'aspect-square rounded-lg border text-xs font-bold '+(i===activeIndex?'border-[#111A43] bg-[#111A43] text-white':session.answers[q.id]?'border-emerald-300 bg-emerald-50 text-emerald-800':'border-slate-200 text-slate-600')}>{i+1}</button>)}</div><div className="mt-4 flex items-center gap-2 text-xs text-slate-500"><span className="h-2.5 w-2.5 rounded bg-emerald-200"/>Answered <span className="ml-2 h-2.5 w-2.5 rounded border border-slate-300"/>Not answered</div></aside></div>
 </section>;
 return <div className="space-y-5">
  <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7"><div><h1 className="text-xl font-black tracking-tight text-[#111A43] sm:text-2xl">CBT Practice &amp; Examinations</h1><p className="mt-1 text-sm text-slate-500">Practise at your pace or take an examination scheduled by the school.</p></div><div className="flex items-center gap-2 text-xs text-slate-500"><ShieldCheck size={17}/> Your progress is saved automatically</div></header>
  {error&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
  <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)]">
   <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><span className="rounded-xl bg-[#111A43]/5 p-3 text-[#111A43]"><BookOpenCheck size={22}/></span><div><h2 className="text-lg font-bold text-[#111A43]">Start personal practice</h2><p className="text-xs text-slate-500">Choose your subjects and session settings.</p></div></div>
    <div className="mt-5">
      <label className="block text-sm font-semibold text-[#111A43]">Department<select value={department} onChange={e=>{const next=e.target.value;setDepartment(next);setSelectedSubjects(defaultSubjects(next,exam));}} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"><option value="science">Science</option><option value="arts">Arts</option><option value="commercial">Commercial</option><option value="not_decided">Not decided</option></select></label>
      <div className="mb-2 mt-5 flex items-center justify-between gap-2"><p className="text-sm font-semibold text-[#111A43]">Subjects</p><span className="text-xs font-bold text-slate-500">{selectedSubjects.length}/{exam==='waec'||exam==='neco'?'8–9':requiredSubjectCount} selected</span></div>
      <p className="mb-3 text-xs text-slate-500">{exam==='utme'?'Select Use of English and three subjects from your department.':exam==='waec'?'Select 8 or 9 subjects. English Language and General Mathematics are compulsory; choose the remaining subjects for your department.':exam==='neco'?'Select 8 or 9 subjects, using the approved NECO compulsory, departmental and outside-field requirements.':'Choose the subjects required by the selected institution’s Post-UTME.'}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{SUBJECTS.filter(([id])=>id==='english'||id==='mathematics'||department==='not_decided'||(departmentSubjects[department]||[]).includes(id)).map(([id,label])=><label key={id} className={'flex min-w-0 items-center gap-2 rounded-lg border p-3 text-sm '+(selectedSubjects.includes(id)?'border-[#111A43] bg-[#f4f6fc]':'border-slate-200')}><input type={exam==='utme'||exam==='waec'||exam==='neco'?'checkbox':'radio'} name="practice-subject" checked={selectedSubjects.includes(id)} disabled={exam==='utme'&&id==='english'||exam==='waec'&&(id==='english'||id==='mathematics')} onChange={e=>{if(exam==='utme'||exam==='waec'||exam==='neco'){setSelectedSubjects(old=>e.target.checked?(old.length<maxSubjectCount?[...old,id]:old):old.filter(x=>x!==id));}else if(e.target.checked){setSelectedSubjects([id]);}}} className="h-4 w-4 accent-[#111A43]"/><span>{label}{(exam==='utme'||exam==='waec')&&id==='english'?' · Compulsory':''}{exam==='waec'&&id==='mathematics'?' · Compulsory':''}</span></label>)}</div>
     </div>
     <div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="text-sm font-semibold text-[#111A43]">Examination type<select value={exam} onChange={e=>{const next=e.target.value;setExam(next);setSelectedSubjects(defaultSubjects(department,next));}} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"><option value="utme">JAMB UTME</option><option value="waec">WAEC</option><option value="neco">NECO</option><option value="post-utme">Post-UTME</option></select></label><label className="text-sm font-semibold text-[#111A43]">Practice year<div className="mt-2 flex min-h-12 items-center rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm font-bold text-[#111A43]">2026</div></label></div>
    {exam==='utme'&&yearsError&&<p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{yearsError}</p>}
    <div className="mt-5"><p className="mb-2 text-sm font-semibold text-[#111A43]">Practice mode</p><div className="grid grid-cols-2 gap-2"><button onClick={()=>setMode('practice')} className={'rounded-xl border p-3 text-sm font-semibold '+(mode==='practice'?'border-[#111A43] bg-[#111A43]/5 text-[#111A43]':'border-slate-200')}>New questions</button><button onClick={()=>setMode('revision')} className={'rounded-xl border p-3 text-sm font-semibold '+(mode==='revision'?'border-[#111A43] bg-[#111A43]/5 text-[#111A43]':'border-slate-200')}>Revision mode</button></div></div>
    {exam==='utme'?<div className="mt-5 rounded-xl border border-[#d5a75b]/40 bg-[#fffaf0] p-4"><p className="text-sm font-extrabold text-[#111A43]">Full JAMB simulation</p><p className="mt-1 text-sm text-slate-700">180 questions · 120 minutes</p><p className="mt-1 text-xs text-slate-500">Use of English: 60 questions. Each of your other three subjects: 40 questions.</p></div>:<div className="mt-5"><p className="mb-2 text-sm font-semibold text-[#111A43]">Timing</p><div className="grid grid-cols-2 gap-2"><button onClick={()=>setTimed(true)} className={'rounded-xl border p-3 text-sm font-semibold '+(timed?'border-[#111A43] bg-[#111A43]/5':'border-slate-200')}>Timed</button><button onClick={()=>setTimed(false)} className={'rounded-xl border p-3 text-sm font-semibold '+(!timed?'border-[#111A43] bg-[#111A43]/5':'border-slate-200')}>Untimed</button></div>{timed?<label className="mt-3 block text-sm text-slate-600">Duration<select value={duration} onChange={e=>setDuration(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3"><option value={15}>15 minutes · 10 questions</option><option value={30}>30 minutes · 20 questions</option><option value={45}>45 minutes · 30 questions</option><option value={60}>60 minutes · 40 questions</option><option value={90}>90 minutes · 60 questions</option></select></label>:<label className="mt-3 block text-sm text-slate-600">Number of questions<input type="number" min="1" max="200" value={questionCount} onChange={e=>setQuestionCount(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 p-3"/></label>}</div>}
    <button disabled={creating||selectedSubjects.length<requiredSubjectCount||selectedSubjects.length>maxSubjectCount||(exam==='utme'&&(yearsLoading||!availableYears.includes(2026)))} onClick={()=>void start()} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C62839] px-5 py-3.5 text-sm font-bold text-white disabled:opacity-50"><Play size={17}/> {creating?'Preparing your questions…':'Start practice'}</button>
   </section>
   <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><span className="rounded-xl bg-[#D5A75B]/15 p-3 text-[#8A6429]"><CalendarClock size={22}/></span><div><h2 className="text-lg font-bold text-[#111A43]">Scheduled examinations</h2><p className="text-xs text-slate-500">Examinations assigned by the school.</p></div></div><div className="mt-4"><InstitutionalAssessments/></div></section>
  </div>
  <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-[#111A43]">Practice history</h2><p className="text-xs text-slate-500">Your saved personal practice sessions.</p></div></div>
   {loading?<p className="mt-4 text-sm text-slate-500">Loading your history…</p>:history.length===0?<p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No personal practice sessions yet.</p>:<div className="mt-4 space-y-2">{history.map(item=><div key={item.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold text-[#111A43]">{item.mode==='revision'?'Revision practice':'Personal practice'} · {item.question_count} questions</p><p className="mt-1 text-xs text-slate-500">{new Date(item.started_at).toLocaleString()} · {item.status==='active'?'In progress':item.status}</p>{item.score_summary&&<p className="mt-1 text-xs font-semibold text-emerald-700">Score: {item.score_summary.score}%</p>}</div>{['active','paused'].includes(item.status)&&<button onClick={()=>void restore(item.id)} className="rounded-lg bg-[#111A43] px-4 py-2 text-sm font-semibold text-white">Resume session</button>}</div>)}</div>}
  </section>
 </div>;
}
