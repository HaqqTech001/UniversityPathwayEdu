import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Award,BookOpenCheck,CalendarClock,Play,ShieldCheck,Clock,} from 'lucide-react';
import {getStudentToken} from '../../context/AuthContext';
import type {StudentUser} from '../../context/AuthContext';
import {upecAuthApi} from '../../lib/upecAuthApi';
import {notifyPortal} from '../../components/PortalToasts';
import InstitutionalAssessments from '../InstitutionalAssessments';

type PracticeQuestion={id:string;subject:string;prompt:string;options:Record<string,string>;imageUrl?:string|null};
type PracticeSession={id:string;status:string;timed:boolean;timedExpired?:boolean;deadlineAt:string|null;questionCount:number;currentQuestionIndex:number;answers:Record<string,string>;subjectProgress:Record<string,{total:number;answered:number;completed:boolean}>;questions:PracticeQuestion[];score?:{score:number;totalQuestions:number;correct:number;answered:number;subjects:Array<{subject:string;score:number;correct:number;total:number;answered:number}>};review?:Array<any>;lastSavedAt?:string};
type HistoryItem={id:string;mode:string;status:string;question_count:number;timed:boolean;score_summary:any;subject_progress?:Record<string,{total:number;answered:number;completed:boolean}>;started_at:string;submitted_at:string|null};
const SUBJECTS=[['english','Use of English'],['mathematics','Mathematics'],['physics','Physics'],['chemistry','Chemistry'],['biology','Biology'],['government','Government'],['economics','Economics'],['literature-in-english','Literature in English'],['commerce','Commerce'],['accounting','Principles of Accounts'],['geography','Geography'],['history','History'],['crs','Christian Religious Studies'],['irs','Islamic Religious Studies'],['agricultural-science','Agricultural Science']] as const;
const fmt=(seconds:number)=>Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
const departmentSubjects:Record<string,string[]>={science:['mathematics','physics','chemistry','biology','agricultural-science','geography','economics'],arts:['government','literature-in-english','history','crs','irs','economics','geography'],commercial:['mathematics','economics','accounting','commerce','geography','government'],not_decided:SUBJECTS.map(([id])=>id)};
const normaliseDepartment=(value:unknown)=>{const key=String(value||'').toLowerCase().replace(/[^a-z]/g,'');if(key.includes('science'))return 'science';if(key.includes('art'))return 'arts';if(key.includes('commercial')||key.includes('commerce')||key.includes('socialscience'))return 'commercial';return 'not_decided';};
const formatQuestionText=(value:unknown)=>{
 const superscript:Record<string,string>={'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','=':'⁼','(':'⁽',')':'⁾','n':'ⁿ','i':'ⁱ'};
 const subscript:Record<string,string>={'0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','+':'₊','-':'₋','=':'₌','(':'₍',')':'₎'};
 const map=(text:string,table:Record<string,string>)=>Array.from(text.replace(/<[^>]*>/g,'')).map(char=>table[char]||char).join('');
 const entities:Record<string,string>={'&nbsp;':' ','&#160;':' ','&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&apos;':"'",'&times;':'×','&divide;':'÷','&minus;':'−','&plusmn;':'±','&pi;':'π','&radic;':'√','&infin;':'∞','&le;':'≤','&ge;':'≥','&ne;':'≠','&approx;':'≈','&deg;':'°','&alpha;':'α','&beta;':'β','&theta;':'θ','&lambda;':'λ','&mu;':'μ','&sigma;':'σ','&omega;':'ω','&sup2;':'²','&sup3;':'³','&frac12;':'½','&frac14;':'¼','&frac34;':'¾','&hellip;':'…','&ndash;':'–','&mdash;':'—'};
 return String(value??'')
  .replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi,(_,text)=>map(String(text),superscript))
  .replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi,(_,text)=>map(String(text),subscript))
  .replace(/<br\s*\/?\s*>/gi,'\n')
  .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi,'\n')
  .replace(/<[^>]*>/g,'')
  .replace(/&[a-z]+;|&#\d+;|&#x[\da-f]+;/gi,entity=>{
   const named=entities[entity.toLowerCase()];
   if(named!==undefined)return named;
   const numeric=entity.match(/^&#(\d+);$/);
   const hex=entity.match(/^&#x([\da-f]+);$/i);
   const point=numeric?Number(numeric[1]):hex?parseInt(hex[1],16):NaN;
   return Number.isInteger(point)&&point>=0&&point<=0x10ffff?String.fromCodePoint(point):entity;
  })
  .replace(/[ \t]+\n/g,'\n').replace(/\n{3,}/g,'\n\n').trim();
};

export default function CbtTabView({currentUser,onNavigateTab:_onNavigateTab}: {currentUser:StudentUser;onNavigateTab:(tab:string)=>void}) {
 const [history,setHistory]=useState<HistoryItem[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const reportError=useCallback((message:string)=>{setError(message);notifyPortal('error',message);},[]);
 const applicationForm=currentUser.application?.formData||{};
 const [department,setDepartment]=useState(()=>normaliseDepartment(applicationForm.utmeDepartment||applicationForm.ssceDepartment||applicationForm.ijmbDepartment));
 const [exam,setExam]=useState('utme');
 const [selectedSubjects,setSelectedSubjects]=useState<string[]>(['english']);
 const [standardSimulation,setStandardSimulation]=useState(false);
 const [year,setYear]=useState(2026);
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
  Promise.allSettled(selectedSubjects.map(async subject=>{
   const response=await fetch(base+'/api/student/practice/utme/subjects/'+encodeURIComponent(subject)+'/years',{headers:{Authorization:'Bearer '+accessToken}});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(data.error||'Unable to load available JAMB question years.');
   return (Array.isArray(data.years)?data.years:[]).map((row:any)=>Number(typeof row==='number'||typeof row==='string'?row:row?.year)).filter((value:number)=>Number.isInteger(value)&&value>=1990&&value<=2026);
  })).then(results=>{
   if(!active)return;
   const successfulResults=results.filter((result):result is PromiseFulfilledResult<number[]>=>result.status==='fulfilled');
   const successful=successfulResults.length;
   const common=successfulResults.length?successfulResults.map(result=>new Set(result.value)).reduce((left,right)=>new Set([...left].filter(value=>right.has(value)))):new Set<number>();
   const sorted=[...common].sort((a,b)=>b-a);
   setAvailableYears(sorted);
   setYear(previous=>sorted.includes(previous)?previous:sorted.includes(2026)?2026:sorted[0]||0);
   if(!sorted.length)setYearsError(successful?'No historical years were returned for the selected subjects.':'Unable to check the configured question providers. Please retry.');
   else if(successful<selectedSubjects.length)setYearsError('Some subject catalogues could not be checked. Each selected subject will be validated against the providers when practice starts.');
   else setYearsError('');
  }).catch(error=>{
   if(active){setAvailableYears([]);setYearsError(error instanceof Error?error.message:'Unable to load available JAMB question years.');}
  }).finally(()=>{if(active)setYearsLoading(false);});
  return()=>{active=false;};
 },[exam,selectedSubjects.join('|')]);
 const [timed,setTimed]=useState(true);
 const [duration,setDuration]=useState(30);
 const [questionCount,setQuestionCount]=useState(20);
 const [creating,setCreating]=useState(false);
 const [showSubjectCards,setShowSubjectCards]=useState(false);
 const [confirmAction,setConfirmAction]=useState<'submit'|'exit'|null>(null);
 const allowFullscreenExit=useRef(false);
 const fullscreenAutoSubmit=useRef(false);
 const submitRef=useRef<()=>Promise<void>>(async()=>{});
 const [session,setSession]=useState<PracticeSession|null>(null);
 const [examNotice,setExamNotice]=useState('');

 const [activeIndex,setActiveIndex]=useState(0);
 const [saving,setSaving]=useState(false);
 const [saveState,setSaveState]=useState('Saved');
 const [remaining,setRemaining]=useState<number|null>(null);
 const [submitting,setSubmitting]=useState(false);
 const timerSubmitted=useRef(false);
 const [result,setResult]=useState<PracticeSession|null>(null);
 const saveQueue=useRef<Promise<void>>(Promise.resolve());
 const failedSaves=useRef(false);
 const draftCacheKey=(id:string)=>'upec-cbt-draft:'+id;
 const cacheDraft=(id:string,answers:Record<string,string>,index:number)=>{try{localStorage.setItem(draftCacheKey(id),JSON.stringify({answers,currentQuestionIndex:index,questions:session?.questions||[],timed:Boolean(session?.timed),deadlineAt:session?.deadlineAt||null,questionCount:session?.questionCount||session?.questions?.length||0,savedAt:new Date().toISOString()}));}catch{}};
 const cacheSessionSnapshot=(value:PracticeSession)=>{try{localStorage.setItem(draftCacheKey(value.id),JSON.stringify({answers:value.answers||{},currentQuestionIndex:value.currentQuestionIndex||0,questions:value.questions||[],timed:Boolean(value.timed),deadlineAt:value.deadlineAt||null,questionCount:value.questionCount||value.questions?.length||0,savedAt:new Date().toISOString()}));}catch{}};
 const clearDraftCache=(id:string)=>{try{localStorage.removeItem(draftCacheKey(id));}catch{}};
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
 useEffect(()=>{let alive=true;setLoading(true);refreshHistory().catch(e=>{if(alive)reportError(e.message||'Practice history is unavailable.');}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[refreshHistory,reportError]);
 useEffect(()=>{if(yearsError)notifyPortal('error',yearsError);},[yearsError]);
 useEffect(()=>{if(!session?.timed||!session.deadlineAt)return;const tick=()=>setRemaining(Math.max(0,Math.ceil((Date.parse(session.deadlineAt!)-Date.now())/1000)));tick();const timer=window.setInterval(tick,1000);return()=>window.clearInterval(timer);},[session?.id,session?.deadlineAt,session?.timed]);
 const resumeSubject=async(sessionId:string)=>{
  setCreating(true);setError('');setExamNotice('');
  let enteredFullscreen=false;
  try{
   if(!document.fullscreenElement){
    if(!document.documentElement.requestFullscreen)throw new Error('This browser does not support examination fullscreen. Open the portal in a supported browser to resume.');
    await document.documentElement.requestFullscreen();enteredFullscreen=true;
   }
   allowFullscreenExit.current=false;fullscreenAutoSubmit.current=false;timerSubmitted.current=false;
   let restored:PracticeSession&{timedExpired?:boolean};
   try{const data=await upecAuthApi.cbtGetPracticeSession(token(),sessionId);restored={...data.session};}
   catch(fetchError){const cached=JSON.parse(localStorage.getItem(draftCacheKey(sessionId))||'null');if(!cached||!Array.isArray(cached.questions)||!cached.questions.length)throw fetchError;restored={id:sessionId,status:'active',timed:Boolean(cached.timed),timedExpired:Boolean(cached.timed&&cached.deadlineAt&&Date.parse(cached.deadlineAt)<=Date.now()),deadlineAt:cached.deadlineAt||null,questionCount:Number(cached.questionCount)||cached.questions.length,currentQuestionIndex:Number(cached.currentQuestionIndex)||0,answers:cached.answers&&typeof cached.answers==='object'?cached.answers:{},subjectProgress:{},questions:cached.questions};setSaveState('Offline draft restored · sync pending');}
   try{const cached=JSON.parse(localStorage.getItem(draftCacheKey(sessionId))||'null');if(!restored.timedExpired&&cached&&cached.answers&&typeof cached.answers==='object'){restored.answers={...(restored.answers||{}),...cached.answers};restored.currentQuestionIndex=Number.isInteger(cached.currentQuestionIndex)?cached.currentQuestionIndex:restored.currentQuestionIndex;}}catch{}
   setSession(restored);setResult(null);setActiveIndex(Math.max(0,Math.min(Number(restored.currentQuestionIndex)||0,(restored.questions||[]).length-1)));setSaveState('Draft restored');setConfirmAction(null);setShowSubjectCards(false);
   const pending=Object.entries(restored.answers||{});
   if(pending.length&&!restored.timedExpired){try{for(const [questionId,answer] of pending){await retrySave(sessionId,{questionId,answer,currentQuestionIndex:restored.currentQuestionIndex||0});}failedSaves.current=false;try{localStorage.setItem(draftCacheKey(sessionId),JSON.stringify({answers:restored.answers||{},currentQuestionIndex:restored.currentQuestionIndex||0,questions:restored.questions||[],timed:Boolean(restored.timed),deadlineAt:restored.deadlineAt||null,questionCount:restored.questionCount||restored.questions?.length||0,savedAt:new Date().toISOString()}));}catch{}setSaveState('Draft restored · changes synced');}catch{failedSaves.current=true;setSaveState('Draft restored · waiting for connection');}}else if(restored.timedExpired){failedSaves.current=false;setSaveState('Time ended · saved answers ready to submit');}
  }catch(e){
   if(enteredFullscreen&&document.fullscreenElement){allowFullscreenExit.current=true;try{await document.exitFullscreen();}catch{}}
   reportError(e instanceof Error?e.message:'Unable to restore your saved practice draft.');
   await refreshHistory().catch(()=>{});
  }finally{setCreating(false);}
 };
 const startSelectedSubjects=async(subjectsToStart:string[]=selectedSubjects)=>{
  if(!subjectsToStart.length||subjectsToStart.length>4||subjectsToStart.some(subject=>!selectedSubjects.includes(subject))||standardSimulation&&subjectsToStart.length!==4)return;
  if(exam==='utme'&&(!Number.isInteger(year)||!availableYears.includes(year))){reportError('Choose a year listed in the historical question catalogue.');return;}
  if(!timed&&questionCount<1){reportError('Choose at least one question.');return;}
  setCreating(true);setError('');setExamNotice('');
  let enteredFullscreen=false;
  try{
   if(!document.fullscreenElement){
    if(!document.documentElement.requestFullscreen)throw new Error('This browser does not support examination fullscreen. Open the portal in a supported browser to begin.');
    await document.documentElement.requestFullscreen();
    enteredFullscreen=true;
   }
   allowFullscreenExit.current=false;fullscreenAutoSubmit.current=false;timerSubmitted.current=false;
   const data=await upecAuthApi.cbtCreatePractice(token(),{subjects:subjectsToStart,exam,year,mode:timed?'practice':'revision',timed,durationMinutes:timed?duration:undefined,questionCount:timed?undefined:questionCount});
   cacheSessionSnapshot(data.session);setSession(data.session);setResult(null);setActiveIndex(0);setSaveState('Saved');setConfirmAction(null);
  }catch(e){
   if(enteredFullscreen&&document.fullscreenElement){allowFullscreenExit.current=true;try{await document.exitFullscreen();}catch{}}
   reportError(e instanceof Error?e.message:'Unable to start practice.');
  }finally{setCreating(false);}
 };
  const startFullJamb=async()=>{
  if(exam!=='utme'||!standardSimulation||selectedSubjects.length!==4||!selectedSubjects.includes('english')){reportError('Standard JAMB simulation requires Use of English and exactly three other subjects.');return;}
  if(!Number.isInteger(year)||!availableYears.includes(year)){reportError('Choose a year listed in the historical question catalogue.');return;}
  setCreating(true);setError('');setExamNotice('');let enteredFullscreen=false;
  try{
   if(!document.fullscreenElement){if(!document.documentElement.requestFullscreen)throw new Error('This browser does not support examination fullscreen. Open the portal in a supported browser to begin.');await document.documentElement.requestFullscreen();enteredFullscreen=true;}
   allowFullscreenExit.current=false;fullscreenAutoSubmit.current=false;timerSubmitted.current=false;
   const data=await upecAuthApi.cbtCreatePractice(token(),{subjects:selectedSubjects,exam:'utme',year,mode:'practice',timed:true,durationMinutes:duration,questionCount:180});
   cacheSessionSnapshot(data.session);setSession(data.session);setResult(null);setActiveIndex(0);setSaveState('Saved');setConfirmAction(null);setShowSubjectCards(false);
  }catch(e){if(enteredFullscreen&&document.fullscreenElement){allowFullscreenExit.current=true;try{await document.exitFullscreen();}catch{}}reportError(e instanceof Error?e.message:'Unable to start the full JAMB simulation.');}
  finally{setCreating(false);}
 };
 const persist=(questionId:string,answer:string|null,index:number,answersSnapshot?:Record<string,string>)=>{if(!session)return Promise.resolve();const sessionId=session.id;cacheDraft(sessionId,answersSnapshot||session.answers,index);const payload={questionId,answer,currentQuestionIndex:index};const operation=saveQueue.current.catch(()=>{}).then(async()=>{setSaving(true);setSaveState('Saving…');try{await retrySave(sessionId,payload);failedSaves.current=false;setSaveState('All changes saved');}catch(e){failedSaves.current=true;setSaveState('Not saved — reconnecting');reportError(e instanceof Error?e.message:'Your answer could not be saved. Please retry before submitting.');throw e;}finally{setSaving(false);}});saveQueue.current=operation;operation.catch(()=>{});return operation;};
 const choose=(answer:string)=>{if(!session)return;const q=session.questions[activeIndex];const next={...session,answers:{...session.answers,[q.id]:answer}};setSession(next);cacheDraft(session.id,next.answers,activeIndex);void persist(q.id,answer,activeIndex,next.answers);};
 const navigate=(index:number)=>{if(!session||index<0||index>=session.questions.length)return;setActiveIndex(index);cacheDraft(session.id,session.answers,index);const q=session.questions[index];void persist(q.id,session.answers[q.id]||null,index,session.answers);};
 const submit=async()=>{if(!session||submitting)return;setSubmitting(true);setError('');try{if(session.timed&&(session.timedExpired||remaining===0)){await saveQueue.current.catch(()=>{});}else{await saveQueue.current;}const data=await upecAuthApi.cbtSubmitPractice(token(),session.id,session.answers,activeIndex);clearDraftCache(session.id);allowFullscreenExit.current=true;setResult(data.session);setSession(null);setShowSubjectCards(true);setConfirmAction(null);if(document.fullscreenElement){try{await document.exitFullscreen();}catch{}}await refreshHistory();}catch(e){fullscreenAutoSubmit.current=false;reportError(e instanceof Error?e.message:'Could not submit practice.');setExamNotice('Submission was not confirmed. Your session is still open; reconnect and retry submission.');}finally{setSubmitting(false);}};
 useEffect(()=>{if(!session)timerSubmitted.current=false;},[session?.id]);

 useEffect(()=>{
  if(!session)return;
  const onKeyDown=(event:KeyboardEvent)=>{
   const target=event.target as HTMLElement|null;
   if(target&&(['INPUT','TEXTAREA','SELECT'].includes(target.tagName)||target.isContentEditable))return;
   if(event.key==='ArrowRight'){event.preventDefault();navigate(activeIndex+1);}
   else if(event.key==='ArrowLeft'){event.preventDefault();navigate(activeIndex-1);}
   else if(['1','2','3','4'].includes(event.key)){event.preventDefault();const q=session.questions[activeIndex];const key=['A','B','C','D'][Number(event.key)-1];if(q&&q.options[key])choose(key);}
   else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();void submit();}
  };
  window.addEventListener('keydown',onKeyDown);
  return()=>window.removeEventListener('keydown',onKeyDown);
 },[session,activeIndex]);
 const activeQuestion=session?.questions[activeIndex];
 const subjectGroups=session?Array.from(new Set(session.questions.map(q=>q.subject))):[];
 const activeSubject=activeQuestion?.subject;
 const activeSubjectIndex=activeSubject?subjectGroups.indexOf(activeSubject):-1;
 const unsubmittedSession=history.find(item=>['active','paused'].includes(item.status));
  const subjectCards=<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{SUBJECTS.filter(([id])=>selectedSubjects.includes(id)).map(([id,label])=>{const subjectAttempts=history.filter(item=>(item.score_summary?.subjects||[]).some((row:any)=>row.subject===id));const latest=subjectAttempts[0];const activeDraft=history.find(item=>['active','paused'].includes(item.status)&&Number(item.subject_progress?.[id]?.total)>0);const active=Boolean(activeDraft);const blocked=Boolean(unsubmittedSession&&!activeDraft);const status=active?'Draft saved':blocked?'Finish current session':latest?'Attempted':'Not attempted';return <button key={id} type="button" disabled={creating||blocked} onClick={()=>void (activeDraft?resumeSubject(activeDraft.id):startSelectedSubjects([id]))} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-[#111A43] hover:shadow-md disabled:opacity-50"><div className="flex items-start justify-between gap-3"><span className="min-w-0 break-words text-sm font-bold text-[#111A43]">{label}</span><span className={'shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold '+(active?'bg-amber-50 text-amber-800':blocked?'bg-slate-100 text-slate-600':latest?'bg-emerald-50 text-emerald-800':'bg-slate-100 text-slate-600')}>{status}</span></div><p className="mt-2 text-xs text-slate-500">{active?'Your saved draft is ready to resume':blocked?'Resume and submit your existing draft before starting another':latest?`${subjectAttempts.length} attempt${subjectAttempts.length===1?'':'s'} · Latest score ${latest.score_summary?.subjects?.find((row:any)=>row.subject===id)?.score??0}%`:'No attempt recorded yet'}</p><span className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-[#C62839]">{creating?'Preparing…':active?'Resume draft':blocked?'Unavailable':'Choose subject'} <span aria-hidden="true">→</span></span></button>;})}</div>;
  useEffect(()=>{submitRef.current=submit;},[submit]);
 useEffect(()=>{if(!session?.timed||remaining!==0||timerSubmitted.current)return;timerSubmitted.current=true;setExamNotice('Time has ended. Submitting your saved answers…');void submitRef.current();},[session?.id,session?.timed,remaining]);
 useEffect(()=>{if(!session)return;const onFullscreenChange=()=>{if(document.fullscreenElement===document.documentElement||allowFullscreenExit.current||fullscreenAutoSubmit.current)return;if(document.hidden){setExamNotice('Your practice draft is saved. Return to your subject card to resume.');return;}fullscreenAutoSubmit.current=true;setExamNotice('Fullscreen was exited. Submitting this subject automatically…');void submitRef.current();};document.addEventListener('fullscreenchange',onFullscreenChange);return()=>document.removeEventListener('fullscreenchange',onFullscreenChange);},[session?.id]);

 const answered=session?Object.keys(session.answers||{}).length:0;
 const percent=session?.questions.length?Math.round(answered/session.questions.length*100):0;
  if (result) {
    return (
      <section className="space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><Award size={24}/></span>
            <div>
              <h2 className="text-xl font-bold text-[#111A43]">{(result.score?.subjects || []).length === 4 ? "Full JAMB simulation submitted" : (result.score?.subjects || []).length > 1 ? "Multi-subject practice submitted" : "Subject submitted"}</h2>
              <p className="text-sm text-slate-500">Your result is ready. Choose another subject whenever you are ready.</p>
            </div>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Score</p><p className="mt-1 text-3xl font-black text-[#111A43]">{result.score?.score ?? 0}%</p></div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Correct answers</p><p className="mt-1 text-3xl font-black text-[#111A43]">{result.score?.correct ?? 0}/{result.score?.totalQuestions ?? result.questionCount}</p></div>
            <div className="rounded-xl bg-slate-50 p-4"><p className="text-xs text-slate-500">Questions answered</p><p className="mt-1 text-3xl font-black text-[#111A43]">{result.score?.answered ?? 0}</p></div>
          </div>
          <h3 className="mt-6 font-bold text-[#111A43]">Subject performance</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(result.score?.subjects || []).map((row: any) => (
              <div key={row.subject} className="rounded-xl border border-slate-200 p-4">
                <div className="flex justify-between gap-3"><span className="font-semibold capitalize">{row.subject.replaceAll("-", " ")}</span><strong>{row.score}%</strong></div>
                <p className="mt-1 text-xs text-slate-500">{row.correct} correct out of {row.total}</p>
              </div>
            ))}
          </div>
          {(result.score?.topicAnalysis||[]).map((subjectAnalysis:any)=>(
            <div key={subjectAnalysis.subject} className="mt-5 rounded-xl border border-slate-200 p-4">
              <h4 className="font-bold capitalize text-[#111A43]">{subjectAnalysis.subject.replaceAll("-"," ")} · Topic analysis</h4>
              <div className="mt-3 space-y-3">
                {subjectAnalysis.topics.map((topic:any)=>(
                  <div key={topic.topic} className="rounded-lg bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-semibold text-[#111A43]">{topic.topic}</span><strong className="text-sm tabular-nums">{topic.percentage}%</strong></div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-[#C62839]" style={{width:topic.percentage+"%"}}/></div>
                    <p className="mt-2 text-xs text-slate-600">{topic.correct}/{topic.total} correct · {topic.status==="strong"?"Good understanding":topic.status==="improve"?"Needs improvement":"Still weak"}</p>
                    {topic.previousPercentage!==null&&<p className="mt-1 text-xs font-medium text-slate-600">{topic.comparison==="improved"?"Improved by "+topic.change+" percentage points from your previous practice ("+topic.previousPercentage+"%).":topic.comparison==="declined"?"You scored "+Math.abs(topic.change)+" percentage points lower than your previous practice ("+topic.previousPercentage+"%). This topic needs attention.":"Same performance as your previous practice ("+topic.previousPercentage+"%)."}</p>}
                    {topic.previousPercentage===null&&<p className="mt-1 text-xs text-slate-500">No previous result for this topic to compare yet.</p>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <h3 className="font-bold text-[#111A43]">Corrections and explanations</h3>
          <div className="mt-4 space-y-4">
            {(result.review || []).map((q: any, i: number) => (
              <article key={q.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold text-[#111A43]">{i + 1}. {formatQuestionText(q.prompt)}</p>
                  <span className={q.isCorrect ? "text-emerald-700" : "text-red-700"}>{q.isCorrect ? "Correct" : "Incorrect"}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">Your answer: {q.chosenAnswer || "Not answered"} · Correct answer: {q.correctAnswer}{q.options?.[q.correctAnswer] ? ". "+formatQuestionText(q.options[q.correctAnswer]) : ""}</p>
                {q.explanation ? <div className="mt-3 rounded-lg bg-slate-50 p-3"><p className="text-xs font-bold uppercase tracking-wide text-[#111A43]">Explanation</p><p className="mt-1 whitespace-pre-line text-sm text-slate-700">{formatQuestionText(q.explanation)}</p></div> : null}
                {q.solutionSteps ? <div className="mt-3 rounded-lg border border-slate-200 p-3"><p className="text-xs font-bold uppercase tracking-wide text-[#111A43]">How the answer is worked out</p><p className="mt-1 whitespace-pre-line text-sm text-slate-700">{formatQuestionText(q.solutionSteps)}</p></div> : null}
                {q.answerVerification==="needs_review" ? <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This question's supplied answer could not be independently verified. Please treat its answer and explanation with caution while it is reviewed.</p> : null}
                {!q.explanation&&!q.solutionSteps ? <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">A detailed explanation has not been supplied for this question yet. We will not guess at a solution.</p> : null}
                {(q.explanationSource==="gemini_generated"||q.solutionSource==="gemini_generated") ? <p className="mt-2 text-xs text-slate-500">AI-assisted explanation · Check the worked steps against your class notes.</p> : null}
              </article>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <h3 className="text-lg font-bold text-[#111A43]">Choose your next subject</h3>
          <p className="mt-1 text-sm text-slate-500">Your selected subjects were completed in one practice session, with a separate performance analysis and topic breakdown for each subject.</p>
          <div className="mt-4">{subjectCards}</div>
        </div>
      </section>
    );
  }
  if (session && activeQuestion) { return (<section className="min-h-[calc(100dvh-2rem)] space-y-4">
  <header className="rounded-2xl bg-[#111A43] p-4 text-white sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-300">Personal practice · Multi-subject attempt</p><h2 className="text-lg font-bold">{activeQuestion.subject.replaceAll('-',' ').replace(/^./,x=>x.toUpperCase())}</h2></div><div className="flex items-center gap-3"><span className="text-xs text-slate-200">{saveState}</span><span className="rounded-lg bg-white/10 px-3 py-2 text-xs">{session.timed?'Timed examination':'Untimed revision · No countdown'}</span>{session.timed&&<span role="timer" className="rounded-lg bg-white/10 px-3 py-2 font-mono text-lg">{fmt(remaining??0)}</span>}</div></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#D5A75B]" style={{width:percent+'%'}}/></div><div className="mt-2 flex justify-between text-xs text-slate-300"><span>{answered} of {session.questions.length} answered</span><span>Question {activeIndex+1} of {session.questions.length}</span></div></header>
  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]"><article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Question {activeIndex+1}</p><h3 className="mt-4 whitespace-pre-wrap text-base font-semibold leading-8 text-[#111A43] sm:text-lg">{formatQuestionText(activeQuestion.prompt)}</h3>{activeQuestion.imageUrl&&<img src={activeQuestion.imageUrl} alt="Question illustration" className="mt-4 max-h-72 max-w-full rounded-xl object-contain"/>}<div className="mt-6 grid gap-3">{Object.entries(activeQuestion.options).map(([key,value])=><button key={key} onClick={()=>choose(key)} disabled={Boolean(session.timedExpired||remaining===0)} className={'flex min-w-0 items-start gap-3 rounded-xl border p-4 text-left text-sm transition-colors '+(session.answers[activeQuestion.id]===key?'border-[#111A43] bg-[#111A43]/5 ring-1 ring-[#111A43]':'border-slate-200 hover:border-slate-400')}><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold">{key}</span><span className="min-w-0 break-words">{formatQuestionText(value)}</span></button>)}</div><div className="mt-7 flex flex-wrap items-center justify-between gap-3"><button disabled={activeIndex===0||Boolean(session.timedExpired||remaining===0)} onClick={()=>navigate(activeIndex-1)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold disabled:opacity-40">Previous</button><div className="flex flex-wrap gap-2"><button disabled={activeIndex===session.questions.length-1||Boolean(session.timedExpired||remaining===0)} onClick={()=>navigate(activeIndex+1)} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold disabled:opacity-40">Next question</button><button disabled={submitting} onClick={()=>setConfirmAction('exit')} className="rounded-xl bg-[#C62839] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Exit &amp; submit</button><button disabled={submitting} onClick={()=>setConfirmAction('submit')} className="rounded-xl bg-[#111A43] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Submit subject</button></div></div><p className="mt-3 text-xs text-slate-500" role="status">{saving?'Saving your answer…':saveState}</p>{examNotice&&<div role="alert" className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800"><span>{examNotice}</span>{!document.fullscreenElement&&<button type="button" onClick={()=>void submit()} disabled={submitting} className="rounded-lg bg-[#111A43] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Retry submission</button>}</div>}</article>
  <aside className="rounded-2xl border border-slate-200 bg-white p-4"><h3 className="font-bold text-[#111A43]">Question navigator</h3><div className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-4">{session.questions.map((q,i)=><button key={q.id} onClick={()=>navigate(i)} aria-label={'Go to question '+(i+1)} className={'aspect-square rounded-lg border text-xs font-bold '+(i===activeIndex?'border-[#111A43] bg-[#111A43] text-white':session.answers[q.id]?'border-emerald-300 bg-emerald-50 text-emerald-800':'border-slate-200 text-slate-600')}>{i+1}</button>)}</div><div className="mt-4 flex items-center gap-2 text-xs text-slate-500"><span className="h-2.5 w-2.5 rounded bg-emerald-200"/>Answered <span className="ml-2 h-2.5 w-2.5 rounded border border-slate-300"/>Not answered</div></aside></div>
 </section>); }
 return <div className="space-y-5">
  <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7"><div><h1 className="text-xl font-black tracking-tight text-[#111A43] sm:text-2xl">CBT Practice &amp; Examinations</h1><p className="mt-1 text-sm text-slate-500">Practise at your pace or take an examination scheduled by the school.</p></div><div className="flex items-center gap-2 text-xs text-slate-500"><ShieldCheck size={17}/> Your progress is saved automatically</div></header>
  {error&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
  {showSubjectCards?<section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-[#111A43]">Choose a subject</h2><p className="mt-1 text-sm text-slate-500">Select one subject card to begin. Submit it before choosing another.</p></div><button type="button" onClick={()=>setShowSubjectCards(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-[#111A43]">Practice settings</button></div><div className="mt-4">{subjectCards}</div></section>:<div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(300px,.8fr)]">
   <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><span className="rounded-xl bg-[#111A43]/5 p-3 text-[#111A43]"><BookOpenCheck size={22}/></span><div><h2 className="text-lg font-bold text-[#111A43]">Practice setup</h2><p className="text-xs text-slate-500">Choose your department, examination and session settings.</p></div></div>
    <div className="mt-5 grid gap-3 sm:grid-cols-2"><label className="block text-sm font-semibold text-[#111A43]">Department<select value={department} onChange={e=>{const next=e.target.value;setDepartment(next);setSelectedSubjects([exam==='utme'?'english':(departmentSubjects[next]||SUBJECTS.map(([id])=>id))[0]]);setStandardSimulation(false);}} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"><option value="science">Science</option><option value="arts">Arts</option><option value="commercial">Commercial</option><option value="not_decided">Not decided</option></select></label><label className="block text-sm font-semibold text-[#111A43]">Examination type<select value={exam} onChange={e=>{const next=e.target.value;setExam(next);setSelectedSubjects([next==='utme'?'english':(departmentSubjects[department]||SUBJECTS.map(([id])=>id))[0]]);setStandardSimulation(false);setDuration(next==='utme'?30:30);}} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"><option value="utme">JAMB UTME</option><option value="waec">WAEC</option><option value="neco">NECO</option><option value="post-utme">Post-UTME</option></select></label></div>
    {exam==='utme'&&<label className="mt-4 block text-sm font-semibold text-[#111A43]">Practice year<select value={year||''} disabled={yearsLoading||!availableYears.length} onChange={e=>setYear(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm"><option value="">{yearsLoading?'Loading available years…':'Select examination year'}</option>{availableYears.map(value=><option key={value} value={value}>{value}</option>)}</select></label>}
    {exam==='utme'&&yearsError&&<p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{yearsError}</p>}
     {exam==='utme'&&<div className="mt-5 rounded-xl border border-slate-200 p-4"><p className="text-sm font-bold text-[#111A43]">Choose practice format</p><div className="mt-3 grid gap-2 sm:grid-cols-2"><button type="button" aria-pressed={!standardSimulation} onClick={()=>{setStandardSimulation(false);setSelectedSubjects(current=>current.slice(0,4));}} className={'rounded-lg border p-3 text-left text-sm font-semibold '+(!standardSimulation?'border-[#C62839] bg-red-50 text-[#111A43]':'border-slate-200 text-slate-600')}>Flexible practice · 1–4 subjects</button><button type="button" aria-pressed={standardSimulation} onClick={()=>{setStandardSimulation(true);setTimed(true);setDuration(120);setSelectedSubjects(current=>current.length===4&&current.includes('english')?current:['english',...current.filter(x=>x!=='english').slice(0,3)]);}} className={'rounded-lg border p-3 text-left text-sm font-semibold '+(standardSimulation?'border-[#C62839] bg-red-50 text-[#111A43]':'border-slate-200 text-slate-600')}>Standard simulation · 4 subjects</button></div><p className="mt-2 text-xs text-slate-500">{standardSimulation?'Select Use of English and three other subjects to start the 180-question simulation.':'Choose between one and four subjects for a combined attempt.'}</p><div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">{SUBJECTS.filter(([id])=>id==='english'||(departmentSubjects[department]||SUBJECTS.map(([key])=>key)).includes(id)).map(([id,label])=><label key={id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm text-slate-700"><input type="checkbox" checked={selectedSubjects.includes(id)} onChange={e=>setSelectedSubjects(current=>{if(e.target.checked){if(current.length>=4)return current;return [...current,id];}return current.filter(value=>value!==id);})} className="h-4 w-4 shrink-0 cursor-pointer accent-[#C62839] focus:ring-2 focus:ring-[#C62839]/30" />{label}</label>)}</div><p className="mt-2 text-xs font-semibold text-[#111A43]">{selectedSubjects.length} of 4 subjects selected</p></div>}
    {exam!=='utme'&&<div className="mt-5 rounded-xl border border-slate-200 p-4"><p className="text-sm font-bold text-[#111A43]">Choose 1–4 subjects</p><div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">{SUBJECTS.filter(([id])=>(departmentSubjects[department]||SUBJECTS.map(([key])=>key)).includes(id)).map(([id,label])=><label key={id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2.5 text-sm text-slate-700"><input type="checkbox" checked={selectedSubjects.includes(id)} onChange={e=>setSelectedSubjects(current=>{if(e.target.checked){if(current.length>=4)return current;return [...current,id];}return current.filter(value=>value!==id);})} className="h-4 w-4 shrink-0 cursor-pointer accent-[#C62839] focus:ring-2 focus:ring-[#C62839]/30"/>{label}</label>)}</div><p className="mt-2 text-xs font-semibold text-[#111A43]">{selectedSubjects.length} of 4 subjects selected</p></div>}
    <div className="mt-5"><p className="mb-2 text-sm font-semibold text-[#111A43]">Choose your practice mode</p><div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><button type="button" onClick={()=>setTimed(true)} aria-pressed={timed} className={'rounded-xl border p-4 text-left transition-all '+(timed?'border-[#C62839] bg-red-50/60 ring-1 ring-[#C62839]':'border-slate-200 bg-white')}><span className="flex items-center gap-2 text-sm font-bold text-[#111A43]"><Clock size={17}/>Timed Simulation</span><span className="mt-1 block text-xs leading-5 text-slate-600">{exam==='utme'?'Choose 1–4 subjects for a combined attempt, or start the standard four-subject JAMB simulation.':'Countdown timer. One question is automatically set for every minute.'}</span></button><button type="button" onClick={()=>setTimed(false)} aria-pressed={!timed} className={'rounded-xl border p-4 text-left transition-all '+(!timed?'border-[#C62839] bg-red-50/60 ring-1 ring-[#C62839]':'border-slate-200 bg-white')}><span className="flex items-center gap-2 text-sm font-bold text-[#111A43]"><BookOpenCheck size={17}/>Study Revision</span><span className="mt-1 block text-xs leading-5 text-slate-600">Untimed subject practice. Choose how many questions you want to answer.</span></button></div></div>
    {exam==='utme'?<div className="mt-5 rounded-xl border border-[#d5a75b]/40 bg-[#fffaf0] p-4"><p className="text-sm font-extrabold text-[#111A43]">{standardSimulation?'Standard JAMB simulation':timed?'Timed subject practice':'JAMB subject revision'} · {year||'Choose a year'}</p>{!timed&&!standardSimulation&&<label className="mt-3 block text-sm font-semibold text-[#111A43]">Questions for the selected subject<input type="number" min="1" max="200" value={questionCount} onChange={e=>setQuestionCount(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3"/></label>}<p className="mt-2 text-xs text-slate-600">{standardSimulation?'Four selected subjects · 180 questions.':'Your selected subjects are combined into one attempt.'}</p></div>:<div className="mt-5">{timed?<label className="block text-sm font-semibold text-[#111A43]">Duration<select value={duration} onChange={e=>setDuration(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3"><option value={5}>5 minutes</option><option value={10}>10 minutes</option><option value={15}>15 minutes</option><option value={20}>20 minutes</option><option value={30}>30 minutes</option><option value={40}>40 minutes</option><option value={60}>60 minutes</option><option value={90}>90 minutes</option><option value={120}>120 minutes</option></select></label>:<label className="block text-sm font-semibold text-[#111A43]">Number of questions<input type="number" min="1" max="200" value={questionCount} onChange={e=>setQuestionCount(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3"/></label>}</div>}
     {timed&&exam==='utme'&&<label className="mt-4 block text-sm font-semibold text-[#111A43]">Time allowed<select value={duration} onChange={e=>setDuration(Number(e.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 bg-white p-3">{(standardSimulation?[120]:[5,10,15,20,30,40,60]).map(value=><option key={value} value={value}>{value} minutes</option>)}</select></label>}
    <button disabled={creating||Boolean(unsubmittedSession)||(exam==='utme'&&(yearsLoading||!availableYears.includes(year)))||(!standardSimulation&&(selectedSubjects.length<1||selectedSubjects.length>4))||(standardSimulation&&(selectedSubjects.length!==4||!selectedSubjects.includes('english')))} onClick={()=>standardSimulation?void startFullJamb():void startSelectedSubjects()} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C62839] px-5 py-3.5 text-sm font-bold text-white disabled:opacity-50"><Play size={17}/>{unsubmittedSession?'Submit your current session first':standardSimulation?'Start standard simulation':creating?'Preparing practice…':'Start practice'}</button>
   </section>
   <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center gap-3"><span className="rounded-xl bg-[#D5A75B]/15 p-3 text-[#8A6429]"><CalendarClock size={22}/></span><div><h2 className="text-lg font-bold text-[#111A43]">Scheduled examinations</h2><p className="text-xs text-slate-500">Examinations assigned by the school.</p></div></div><div className="mt-4"><InstitutionalAssessments/></div></section>
  </div>}
  {confirmAction&&session&&<div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="practice-submit-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h2 id="practice-submit-title" className="text-lg font-bold text-[#111A43]">{confirmAction==='exit'?'Exit and submit this subject?':'Submit this subject?'}</h2><p className="mt-2 text-sm leading-6 text-slate-600">You have answered {answered} of {session.questions.length} questions. Once submitted, this attempt is final and your result will be recorded.</p><div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setConfirmAction(null)} disabled={submitting} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">Continue practice</button><button type="button" onClick={()=>void submit()} disabled={submitting} className="rounded-xl bg-[#C62839] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{submitting?'Submitting…':'Confirm submission'}</button></div></section></div>}
  <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7"><div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-[#111A43]">Practice history</h2><p className="text-xs text-slate-500">Your saved personal practice sessions.</p></div></div>
   {loading?<p className="mt-4 text-sm text-slate-500">Loading your history…</p>:history.length===0?<p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No personal practice sessions yet.</p>:<div className="mt-4 space-y-2">{history.map(item=><div key={item.id} className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="font-semibold text-[#111A43]">{item.mode==='revision'?'Revision practice':'Personal practice'} · {item.question_count} questions</p><p className="mt-1 text-xs text-slate-500">{new Date(item.started_at).toLocaleString()} · {item.status==='active'?'In progress':item.status}</p>{item.score_summary&&<p className="mt-1 text-xs font-semibold text-emerald-700">Score: {item.score_summary.score}%</p>}</div>{item.status==='active'&&<button type="button" disabled={creating} onClick={()=>void resumeSubject(item.id)} className="rounded-lg bg-[#111A43] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Resume draft</button>}</div>)}</div>}
  </section>
 </div>;
}
