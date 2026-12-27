import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {getStudentToken} from '../context/AuthContext';
import {upecAuthApi} from '../lib/upecAuthApi';
import {notifyPortal} from '../components/PortalToasts';
import {ChevronLeft,ChevronRight,Clock,CheckCircle2,ShieldCheck,BookOpenCheck,Camera,MonitorUp} from 'lucide-react';

type Exam={id:string;title:string;duration_minutes:number;opens_at?:string|null;closes_at?:string|null;restricted?:boolean};
type Question={id:string;prompt:string;options:Record<string,string>;subject?:string;subjectName?:string};
type ResultRow={id:string;assessment_id:string;title?:string;submitted_at:string;score:number|null;total_questions:number|null;scorePending?:boolean;correctionsAvailable?:boolean;correctionsMessage?:string};
type Correction={id:string;prompt:string;options:Record<string,string>;selectedAnswer:string|null;correctAnswer:string;isCorrect:boolean;explanation?:string;solutionSteps?:string;subject?:string};
export default function InstitutionalAssessments(){
 const [history,setHistory]=useState<ResultRow[]>([]);
 const [exams,setExams]=useState<Exam[]>([]);
 const [attempt,setAttempt]=useState('');
 const [questions,setQuestions]=useState<Question[]>([]);
 const [expires,setExpires]=useState('');
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const [result,setResult]=useState<{score:number|null;totalQuestions:number|null;scorePending?:boolean}|null>(null);
 const [corrections,setCorrections]=useState<Correction[]|null>(null);
 const [correctionTitle,setCorrectionTitle]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const reportError=useCallback((message:string)=>{setError(message);notifyPortal('error',message);},[]);
 const [seconds,setSeconds]=useState(0);
 const [lastSavedAt,setLastSavedAt]=useState<string|null>(null);
 const [activeIndex,setActiveIndex]=useState(0);
 const [saveState,setSaveState]=useState('Saved');
 const [loading,setLoading]=useState(true);
 const [mediaNotice,setMediaNotice]=useState('');
 const [confirmSubmit,setConfirmSubmit]=useState(false);, const allowFullscreenExit=useRef(false);, const fullscreenAutoSubmit=useRef(false);, const finishRef=useRef<(auto?:boolean)=>Promise<void>>(async()=>{});
 const [cameraState,setCameraState]=useState<'off'|'active'|'denied'|'unsupported'>('off');
 const [screenState,setScreenState]=useState<'off'|'active'|'denied'|'unsupported'>('off');
 const [mediaConsent,setMediaConsent]=useState(false);
 const cameraVideoRef=useRef<HTMLVideoElement|null>(null);
 const cameraStreamRef=useRef<MediaStream|null>(null);
 const screenStreamRef=useRef<MediaStream|null>(null);
 const mediaPeerRef=useRef<RTCPeerConnection|null>(null);
 const mediaPollRef=useRef<number|null>(null);
 const mediaCursorRef=useRef('');
 const mediaNegotiationRef=useRef(false);
 const remoteMediaRef=useRef<HTMLVideoElement|null>(null);
 const [mediaConnection,setMediaConnection]=useState<'idle'|'connecting'|'connected'|'failed'>('idle');
 const [remoteMediaStream,setRemoteMediaStream]=useState<MediaStream|null>(null);
 const submitLock=useRef(false);
 const examRootRef=useRef<HTMLElement|null>(null);
 const saveRevisionRef=useRef(0);
 const confirmedSaveRevisionRef=useRef(0);
 const recoveryExpiryRef=useRef('');
 const token=()=>{const value=getStudentToken();if(!value)throw Error('Please sign in again.');return value;};
 const refresh=useCallback(async()=>{const key=getStudentToken();if(!key)return;const [a,b]=await Promise.all([upecAuthApi.studentAssessments(key),upecAuthApi.assessmentResults(key)]);setExams(a.assessments||[]);setHistory(b.results||[]);},[]);
 useEffect(()=>{let live=true;setLoading(true);refresh().catch(e=>{if(live)reportError(e.message||'Unable to load examinations.');}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[refresh,reportError]);
 const activeQuestion=questions[activeIndex];
 const answeredCount=useMemo(()=>Object.keys(answers).length,[answers]);


 const subjectGroups=useMemo(()=>{const map=new Map<string,number[]>();questions.forEach((q,i)=>{const s=q.subjectName||q.subject||'Questions';if(!map.has(s))map.set(s,[]);map.get(s)!.push(i);});return [...map.entries()];},[questions]);
 const save=useCallback(async(nextAnswers:Record<string,string>,index:number):Promise<boolean>=>{if(!attempt||!expires||result)return false;const revision=++saveRevisionRef.current;setSaveState('Saving…');try{const response=await upecAuthApi.saveAssessmentAnswers(token(),attempt,nextAnswers,index,revision);const persistedRevision=response.saveRevision||revision;if(response.stale||persistedRevision<confirmedSaveRevisionRef.current){setSaveState('A newer save is already stored. Reload this examination to continue safely.');return false;}saveRevisionRef.current=Math.max(saveRevisionRef.current,persistedRevision);confirmedSaveRevisionRef.current=Math.max(confirmedSaveRevisionRef.current,persistedRevision);setSaveState('All changes saved');setLastSavedAt(response.savedAt||new Date().toISOString());return persistedRevision===revision;}catch(e){setSaveState('Not saved');reportError(e instanceof Error?e.message:'Your answer could not be saved. Check your connection.');return false;}},[attempt,expires,result]);
 useEffect(()=>{if(!attempt||!expires||result)return;const timer=window.setTimeout(()=>{void save(answers,activeIndex);},500);return()=>window.clearTimeout(timer);},[attempt,expires,result,answers,activeIndex,save]);
 useEffect(()=>{if(!expires||result)return;const tick=()=>setSeconds(Math.max(0,Math.ceil((Date.parse(expires)-Date.now())/1000)));tick();const timer=window.setInterval(tick,500);return()=>window.clearInterval(timer);},[expires,result]);
 const finish=useCallback(async(auto=false)=>{if(!attempt||submitLock.current||result)return;submitLock.current=true;setBusy(true);setError('');try{if(!auto){const saved=await save(answers,activeIndex);if(!saved)throw new Error('Your latest answers could not be confirmed as saved. Reconnect and submit again.');}const revision=auto?confirmedSaveRevisionRef.current:saveRevisionRef.current;const response=await upecAuthApi.submitAssessment(token(),attempt,answers,revision,auto);allowFullscreenExit.current=true;setConfirmSubmit(false);setResult(response.result);setQuestions([]);setExpires('');setSaveState('Submitted');if(document.fullscreenElement){try{await document.exitFullscreen();}catch{}}await refresh();}catch(e){fullscreenAutoSubmit.current=false;reportError(e instanceof Error?e.message:'Submission failed. Please reconnect and try again.');if(auto)setMediaNotice('Fullscreen ended but submission could not be confirmed. Reconnect and retry; saved answers are preserved.');}finally{submitLock.current=false;setBusy(false);}},[attempt,result,save,answers,activeIndex,refresh]);, useEffect(()=>{finishRef.current=finish;},[finish]);, useEffect(()=>{if(!attempt||result)return;const onFullscreenChange=()=>{if(document.fullscreenElement||allowFullscreenExit.current||fullscreenAutoSubmit.current)return;fullscreenAutoSubmit.current=true;setMediaNotice('Fullscreen was exited. Saving your latest answers and submitting automatically…');void finishRef.current(false);};document.addEventListener('fullscreenchange',onFullscreenChange);return()=>document.removeEventListener('fullscreenchange',onFullscreenChange);},[attempt,result]);
 useEffect(()=>{if(attempt&&expires&&seconds===0&&!result&&!submitLock.current)void finish(true);},[attempt,expires,seconds,result,finish]);
 useEffect(()=>{if(!attempt||!expires||result)return;let missedHeartbeat=false;const heartbeat=async(event?:'tab-focus-lost'|'connection_restored')=>{try{const recoveryEvent=event||(missedHeartbeat?'connection_restored':undefined);const state=await upecAuthApi.assessmentTelemetry(token(),attempt,activeIndex,recoveryEvent);missedHeartbeat=false;if(state.expiresAt){recoveryExpiryRef.current=state.expiresAt;setExpires(state.expiresAt);}}catch{missedHeartbeat=true;}};void heartbeat();const timer=window.setInterval(()=>{void heartbeat();},15000);const onVisibility=()=>{if(document.visibilityState==='hidden')void heartbeat('tab-focus-lost');else void heartbeat();};const onOnline=()=>{void heartbeat('connection_restored');};window.addEventListener('online',onOnline);document.addEventListener('visibilitychange',onVisibility);return()=>{window.clearInterval(timer);window.removeEventListener('online',onOnline);document.removeEventListener('visibilitychange',onVisibility);};},[attempt,expires,result,activeIndex]);
 useEffect(()=>{
  if(!attempt||result)return;
  const onKeyDown=(event:KeyboardEvent)=>{
   const target=event.target as HTMLElement|null;
   if(target&&(['INPUT','TEXTAREA','SELECT','BUTTON'].includes(target.tagName)||target.isContentEditable))return;
   if(event.key==='ArrowRight'){event.preventDefault();setActiveIndex(i=>Math.min(questions.length-1,i+1));}
   else if(event.key==='ArrowLeft'){event.preventDefault();setActiveIndex(i=>Math.max(0,i-1));}
   else if(['1','2','3','4'].includes(event.key)){event.preventDefault();const q=questions[activeIndex];const key=['A','B','C','D'][Number(event.key)-1];if(q?.options?.[key])setAnswers(old=>({...old,[q.id]:key}));}
   else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();void finish(false);}
  };
  window.addEventListener('keydown',onKeyDown);
  return()=>window.removeEventListener('keydown',onKeyDown);
 },[attempt,result,questions,activeIndex,finish]);
 const open=async(id:string)=>{setBusy(true);setError('');setResult(null);setCorrections(null);let enteredFullscreen=false;try{if(!document.fullscreenElement){if(!document.documentElement.requestFullscreen)throw new Error('This browser does not support examination fullscreen. Open the portal in a supported browser to begin.');await document.documentElement.requestFullscreen();enteredFullscreen=true;}allowFullscreenExit.current=false;fullscreenAutoSubmit.current=false;const started=await upecAuthApi.startAssessment(token(),id);const details=await upecAuthApi.assessmentAttempt(token(),started.attemptId);setAttempt(started.attemptId);saveRevisionRef.current=Number(details.attempt.saveRevision)||0;confirmedSaveRevisionRef.current=saveRevisionRef.current;setQuestions(details.questions||[]);setExpires(details.attempt.expiresAt||'');setAnswers(details.attempt.answers||{});setActiveIndex(0);if(details.attempt.submittedAt){allowFullscreenExit.current=true;setResult({score:details.attempt.score??null,totalQuestions:details.attempt.totalQuestions??null,scorePending:Boolean(details.attempt.scorePending)});setExpires('');}}catch(e){if(enteredFullscreen&&document.fullscreenElement){allowFullscreenExit.current=true;try{await document.exitFullscreen();}catch{}}reportError(e instanceof Error?e.message:'Unable to start or resume this examination.');}finally{setBusy(false);}};
 const showCorrections=async(id:string)=>{setBusy(true);setError('');try{const data=await upecAuthApi.assessmentCorrections(token(),id);setCorrections(data.questions||[]);setCorrectionTitle(data.title||'Examination corrections');}catch(e){reportError(e instanceof Error?e.message:'Corrections are not available yet.');}finally{setBusy(false);}};
 const reportMedia=useCallback(async(kind:'camera'|'screen_share',status:'requested'|'active'|'stopped'|'denied'|'unsupported')=>{if(!attempt)return;try{await upecAuthApi.assessmentMediaStatus(token(),attempt,kind,status);}catch(e){setMediaNotice(e instanceof Error?e.message:'Monitoring status could not be saved.');}},[attempt]);
 const stopMediaPeer=useCallback(async()=>{
  if(mediaPollRef.current!==null){window.clearInterval(mediaPollRef.current);mediaPollRef.current=null;}
  const pc=mediaPeerRef.current;mediaPeerRef.current=null;
  if(pc){try{pc.onicecandidate=null;pc.ontrack=null;pc.close();}catch{}}
  setRemoteMediaStream(null);setMediaConnection('idle');mediaCursorRef.current='';
 },[]);
 const sendMediaSignal=useCallback(async(type:'offer'|'answer'|'ice-candidate'|'hangup',payload:Record<string,unknown>)=>{
  if(!attempt)return;
  await upecAuthApi.assessmentMediaSignal(token(),attempt,type,payload);
 },[attempt]);
 const startMediaPeer=useCallback(async()=>{
  if(!attempt||!mediaConsent||(!cameraStreamRef.current&&!screenStreamRef.current))return;
  if(!window.isSecureContext||!window.RTCPeerConnection){setMediaConnection('failed');setMediaNotice('Secure live monitoring is not supported by this browser or connection.');return;}
  let pc=mediaPeerRef.current;
  const isNew=!pc;
  if(!pc){pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:stun.cloudflare.com:3478'}]});mediaPeerRef.current=pc;setMediaConnection('connecting');const remote=new MediaStream();setRemoteMediaStream(remote);
   pc.ontrack=event=>{if(event.track&&!remote.getTracks().some(track=>track.id===event.track.id))remote.addTrack(event.track);setMediaConnection('connected');};
   pc.onicecandidate=event=>{if(event.candidate)void sendMediaSignal('ice-candidate',{candidate:event.candidate.toJSON()}).catch(()=>setMediaNotice('Live connection signal could not be sent.'));};
   pc.onconnectionstatechange=()=>{if(pc?.connectionState==='connected')setMediaConnection('connected');else if(pc&&['failed','disconnected','closed'].includes(pc.connectionState))setMediaConnection('failed');};
  }
  const streams=[cameraStreamRef.current,screenStreamRef.current].filter(Boolean);
  let added=false;
  streams.forEach(stream=>stream!.getTracks().forEach(track=>{if(!pc!.getSenders().some(sender=>sender.track?.id===track.id)){pc!.addTrack(track,stream!);added=true;}}));
  if(!added&&!isNew)return;
  try{
   const offer=await pc.createOffer();await pc.setLocalDescription(offer);
   await sendMediaSignal('offer',{type:pc.localDescription?.type,sdp:pc.localDescription?.sdp});
   if(mediaPollRef.current===null){
    let after='';
    mediaPollRef.current=window.setInterval(async()=>{
     if(mediaNegotiationRef.current||!mediaPeerRef.current)return;
     mediaNegotiationRef.current=true;
     try{
      const inbox=await upecAuthApi.assessmentMediaSignals(token(),attempt,after);
      for(const signal of inbox.signals||[]){
       after=signal.created_at;
       if(signal.message_type==='answer'&&pc!.signalingState==='have-local-offer'&&typeof signal.payload.sdp==='string'){
        await pc!.setRemoteDescription({type:'answer',sdp:signal.payload.sdp});
       }else if(signal.message_type==='ice-candidate'&&signal.payload.candidate){
        try{await pc!.addIceCandidate(signal.payload.candidate as RTCIceCandidateInit);}catch{}
       }else if(signal.message_type==='hangup'){await stopMediaPeer();return;}
      }
     }catch{}finally{mediaNegotiationRef.current=false;}
    },1500);
   }
  }catch(e){await stopMediaPeer();setMediaConnection('failed');setMediaNotice(e instanceof Error?e.message:'Unable to start the secure media connection.');}
 },[attempt,mediaConsent,sendMediaSignal,stopMediaPeer]);
 const stopMedia=useCallback((kind:'camera'|'screen_share')=>{const ref=kind==='camera'?cameraStreamRef:screenStreamRef;ref.current?.getTracks().forEach(track=>track.stop());ref.current=null;if(kind==='camera')setCameraState('off');else setScreenState('off');void reportMedia(kind,'stopped');},[reportMedia]);
 useEffect(()=>{if(remoteMediaRef.current&&remoteMediaStream)remoteMediaRef.current.srcObject=remoteMediaStream;},[remoteMediaStream]);
 useEffect(()=>{if(cameraVideoRef.current&&cameraStreamRef.current)cameraVideoRef.current.srcObject=cameraStreamRef.current;},[cameraState]);
 useEffect(()=>()=>{if(mediaPollRef.current!==null)window.clearInterval(mediaPollRef.current);mediaPeerRef.current?.close();cameraStreamRef.current?.getTracks().forEach(t=>t.stop());screenStreamRef.current?.getTracks().forEach(t=>t.stop());},[]);
 const startCamera=async()=>{if(!attempt||!mediaConsent)return;if(!navigator.mediaDevices?.getUserMedia){setCameraState('unsupported');void reportMedia('camera','unsupported');return;}void reportMedia('camera','requested');try{const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});cameraStreamRef.current=stream;stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{setCameraState('off');void reportMedia('camera','stopped');},{once:true}));setCameraState('active');setMediaNotice('Camera permission granted. Connecting to the authorised examination supervisor…');void reportMedia('camera','active');void startMediaPeer();}catch(e){setCameraState('denied');setMediaNotice(e instanceof Error?e.message:'Camera permission was not granted.');void reportMedia('camera','denied');}};
 const startScreenShare=async()=>{if(!attempt||!mediaConsent)return;if(!navigator.mediaDevices?.getDisplayMedia){setScreenState('unsupported');void reportMedia('screen_share','unsupported');return;}void reportMedia('screen_share','requested');try{const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});screenStreamRef.current=stream;stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{setScreenState('off');void reportMedia('screen_share','stopped');},{once:true}));setScreenState('active');setMediaNotice('Screen permission granted. Connecting to the authorised examination supervisor…');void reportMedia('screen_share','active');void startMediaPeer();}catch(e){setScreenState('denied');setMediaNotice(e instanceof Error?e.message:'Screen-sharing permission was not granted.');void reportMedia('screen_share','denied');}};
 const back=()=>{void stopMediaPeer();cameraStreamRef.current?.getTracks().forEach(t=>t.stop());screenStreamRef.current?.getTracks().forEach(t=>t.stop());cameraStreamRef.current=null;screenStreamRef.current=null;setCameraState('off');setScreenState('off');setMediaConsent(false);setAttempt('');setQuestions([]);setExpires('');setResult(null);setCorrections(null);setError('');setMediaNotice('');void refresh();};
 return <section ref={examRootRef} className="mt-6 min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-7" aria-labelledby="institutional-tests">,  <header className="flex flex-wrap items-start justify-between gap-3"><div><h3 id="institutional-tests" className="text-lg font-bold text-[#111a43]">Scheduled examinations</h3><p className="mt-1 text-sm text-slate-600">School examinations are separate from your personal practice.</p></div>{(attempt||corrections)&&<button type="button" onClick={()=>{if(attempt&&!result&&!corrections)setConfirmSubmit(true);else back();}} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold disabled:opacity-50">{attempt&&!result&&!corrections?'Exit & submit':'Back to examinations'}</button>}</header>
  {error&&<p role="alert" className="my-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {confirmSubmit&&attempt&&!result&&<div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/60 p-4"><section role="dialog" aria-modal="true" aria-labelledby="scheduled-submit-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><h4 id="scheduled-submit-title" className="text-lg font-bold text-[#111a43]">Submit this examination?</h4><p className="mt-2 text-sm leading-6 text-slate-600">You have answered {answeredCount} of {questions.length} questions. Once submitted, this attempt is final and your answers will be graded.</p><div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setConfirmSubmit(false)} disabled={busy} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">Continue examination</button><button type="button" onClick={()=>void finish(false)} disabled={busy} className="rounded-xl bg-[#c62839] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">{busy?'Submitting…':'Confirm submission'}</button></div></section></div>}
  {corrections&&<div className="mt-5"><h4 className="font-bold text-[#111a43]">{correctionTitle}</h4><div className="mt-3 space-y-4">{corrections.map((q,i)=><article key={q.id} className="rounded-xl border border-slate-200 p-4"><p className="font-semibold">{i+1}. {q.prompt}</p><div className="mt-3 space-y-2">{Object.entries(q.options||{}).map(([key,value])=><div key={key} className={'rounded-lg border p-3 text-sm '+(key===q.correctAnswer?'border-emerald-300 bg-emerald-50':key===q.selectedAnswer?'border-red-300 bg-red-50':'border-slate-100')}>{key}. {value} {key===q.correctAnswer?'· Correct answer':key===q.selectedAnswer?'· Your answer':''}</div>)}</div>{q.explanation&&<p className="mt-3 text-sm text-slate-600">{q.explanation}</p>}{q.solutionSteps&&<p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{q.solutionSteps}</p>}</article>)}</div></div>}
  {attempt&&!corrections&&result&&<div role="status" className="mt-5 rounded-xl bg-emerald-50 p-4 text-emerald-900"><p className="font-bold">Examination submitted successfully.</p><p className="mt-1 text-sm">{result.scorePending||result.score===null?'Your result is awaiting publication by the academic team.':`Score: ${result.score} / ${result.totalQuestions}.`}</p><button onClick={back} className="mt-3 rounded-lg bg-[#111a43] px-4 py-2 text-sm font-semibold text-white">Return to examinations</button></div>}
  {attempt&&!corrections&&!result&&<div ref={examRootRef} className="mt-5">
   <section className="mt-4 rounded-xl border border-slate-200 p-3" aria-label="Examination monitoring permissions">
    <div className="flex items-start gap-2"><ShieldCheck className="mt-0.5 text-[#111a43]" size={18}/><div><h4 className="text-sm font-bold text-[#111a43]">Examination monitoring permissions</h4><p className="mt-1 text-xs leading-5 text-slate-600">Camera and screen sharing are requested only with your permission. With your consent, your camera and/or shared screen can be transmitted live to the authorised examination supervisor. The app does not record or store the media.</p></div></div>
    <label className="mt-3 flex items-start gap-2 text-xs text-slate-700"><input type="checkbox" checked={mediaConsent} onChange={e=>setMediaConsent(e.target.checked)} className="mt-0.5"/><span>I understand and consent to enabling the camera preview and/or screen sharing on this device.</span></label>
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
     <div className="rounded-lg bg-slate-50 p-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Camera · {cameraState}</span>{cameraState==='active'?<button type="button" onClick={()=>stopMedia('camera')} className="text-xs font-semibold text-red-700">Stop</button>:<button type="button" disabled={!mediaConsent} onClick={()=>void startCamera()} className="rounded-lg bg-[#111a43] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"><Camera size={13} className="mr-1 inline"/>Enable camera</button>}</div>{cameraState==='active'&&<video ref={cameraVideoRef} autoPlay muted playsInline className="mt-2 aspect-video w-full rounded-lg bg-slate-900 object-cover"/>}</div>
     <div className="rounded-lg bg-slate-50 p-2"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold">Screen · {screenState}</span>{screenState==='active'?<button type="button" onClick={()=>stopMedia('screen_share')} className="text-xs font-semibold text-red-700">Stop</button>:<button type="button" disabled={!mediaConsent} onClick={()=>void startScreenShare()} className="rounded-lg bg-[#111a43] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"><MonitorUp size={13} className="mr-1 inline"/>Share screen</button>}</div><p className="mt-2 text-[11px] text-slate-500">Your browser will let you choose which screen or window to share.</p></div>
    </div>
    <div className="mt-3 rounded-lg border border-slate-200 p-3">
     <p className="text-xs font-semibold text-[#111a43]">Supervisor connection: {mediaConnection}</p>
     {remoteMediaStream&&<video ref={remoteMediaRef} autoPlay playsInline className="mt-2 aspect-video w-full rounded-lg bg-slate-900 object-contain"/>}
     <p className="mt-1 text-[11px] text-slate-500">Live media is available only while you grant permission. Connection availability depends on your network.</p>
    </div>{mediaNotice&&<p role="status" className="mt-2 text-xs text-slate-600">{mediaNotice}</p>}
   </section>
   <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#111a43] p-3 text-white"><button type="button" onClick={()=>{if(document.fullscreenElement){void document.exitFullscreen();}else{void examRootRef.current?.requestFullscreen?.().catch(()=>setMediaNotice("Fullscreen is not available in this browser."));}}} className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold">Fullscreen</button><div className="flex items-center gap-2"><Clock size={17}/><span role="timer" className="font-bold tabular-nums">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span></div><div className="text-right text-xs">{answeredCount} of {questions.length} answered · {saveState}{lastSavedAt&&<span className="block text-[10px] text-slate-300">Saved {new Date(lastSavedAt).toLocaleTimeString()}</span>}</div></div>
   <div className="mt-4 flex flex-wrap gap-2">{subjectGroups.map(([subject,indices])=><button key={subject} onClick={()=>setActiveIndex(indices[0])} className={'rounded-full border px-3 py-2 text-xs font-semibold '+(indices.includes(activeIndex)?'border-[#111a43] bg-[#111a43] text-white':'border-slate-300 text-[#111a43]')}>{subject} · {indices.filter(i=>answers[questions[i]?.id]).length}/{indices.length}</button>)}</div>
   {activeQuestion&&<article className="mt-4 rounded-xl border border-slate-200 p-4 sm:p-6"><div className="flex items-center justify-between gap-3 text-xs text-slate-500"><span>Question {activeIndex+1} of {questions.length}</span><span>{activeQuestion.subjectName||activeQuestion.subject||''}</span></div><h4 className="mt-4 whitespace-pre-wrap text-base font-semibold leading-7 text-[#111a43]">{activeQuestion.prompt}</h4><div className="mt-4 space-y-2">{Object.entries(activeQuestion.options||{}).map(([key,value])=><label key={key} className={'flex min-h-12 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm '+(answers[activeQuestion.id]===key?'border-[#111a43] bg-[#111a43]/5':'border-slate-200')}><input type="radio" name={'scheduled-'+activeQuestion.id} checked={answers[activeQuestion.id]===key} onChange={()=>setAnswers(old=>({...old,[activeQuestion.id]:key}))} className="mt-0.5 h-4 w-4 accent-[#111a43]"/><span className="min-w-0 break-words"><strong>{key}.</strong> {value}</span></label>)}</div></article>}
   <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-between"><button disabled={activeIndex===0} onClick={()=>setActiveIndex(i=>Math.max(0,i-1))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold disabled:opacity-40"><ChevronLeft size={16}/> Previous</button><button disabled={activeIndex>=questions.length-1} onClick={()=>setActiveIndex(i=>Math.min(questions.length-1,i+1))} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold disabled:opacity-40">Next <ChevronRight size={16}/></button><button disabled={busy} onClick={()=>setConfirmSubmit(true)} className="col-span-2 min-h-11 rounded-lg bg-[#c62839] px-5 text-sm font-bold text-white disabled:opacity-50 sm:ml-auto">Submit examination</button></div>
   <div className="mt-4 grid grid-cols-8 gap-2 sm:grid-cols-12">{questions.map((q,i)=><button key={q.id} aria-label={'Go to question '+(i+1)} onClick={()=>setActiveIndex(i)} className={'aspect-square rounded-lg text-xs font-semibold '+(i===activeIndex?'bg-[#111a43] text-white':answers[q.id]?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-600')}>{i+1}</button>)}</div>
  </div>}
  {!attempt&&!corrections&&<div className="mt-5 space-y-3">{loading?<p className="text-sm text-slate-500">Loading examinations…</p>:exams.length===0?<p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No scheduled examinations are available at the moment.</p>:exams.map(exam=><article key={exam.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words font-semibold text-[#111a43]">{exam.title}</p><p className="mt-1 text-xs text-slate-500">{exam.duration_minutes} minutes{exam.opens_at?' · Opens '+new Date(exam.opens_at).toLocaleString():''}</p></div><button disabled={busy} onClick={()=>void open(exam.id)} className="min-h-10 shrink-0 rounded-lg bg-[#c62839] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Start / Resume</button></article>)}</div>}
  {!attempt&&!corrections&&<div className="mt-7 border-t border-slate-200 pt-5"><h4 className="font-bold text-[#111a43]">My previous examination results</h4>{history.length===0?<p className="mt-2 text-sm text-slate-500">No submitted examinations yet.</p>:<ul className="mt-3 space-y-2">{history.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm"><div><p className="font-semibold">{item.title||'Scheduled examination'}</p><p className="text-xs text-slate-500">{new Date(item.submitted_at).toLocaleString()}</p><p className="mt-1 font-semibold">{item.scorePending||item.score===null?'Awaiting result publication':item.score+'/'+(item.total_questions??'—')}</p></div>{item.correctionsAvailable&&<button disabled={busy} onClick={()=>void showCorrections(item.id)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold">Review answers</button>}</li>)}</ul>}</div>}
 </section>;
}
