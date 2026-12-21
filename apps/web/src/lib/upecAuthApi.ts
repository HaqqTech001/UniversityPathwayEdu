// Backend-managed authentication and student portal API client.
const baseUrl = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

type AuthUser = { id: string; studentId?: string | null; email: string; fullName: string; phone: string; isEmailVerified: boolean };
type LoginResult = { token: string; user: AuthUser };

export class UpecApiError extends Error {constructor(message:string,public status:number,public code?:string,public email?:string,public retryAfterSeconds?:number){super(message);this.name='UpecApiError';}}
function friendlyError(message: unknown, status: number): string {
 const raw = typeof message === 'string' ? message.trim() : '';
 if (!raw) {
  const fallback:Record<number,string>={400:'Please check your details and try again.',401:'Your session has expired. Please sign in again.',403:'You do not have permission to do this.',404:'We could not find what you are looking for.',409:'This has already been added.',422:'Please check your details and try again.',429:'Please wait a moment and try again.',500:'Something went wrong. Please try again.',502:'We could not complete that request. Please try again.',503:'We are having trouble right now. Please try again.'};
  return fallback[status] || 'We could not complete that request. Please try again.';
 }
 if (/database|sql|postgres|neon|supabase|api\b|endpoint|server|internal error|stack trace|undefined|null reference|relation .* does not exist|column .* does not exist|constraint|exception|\b500\b|\b502\b|\b503\b/i.test(raw)) {
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have permission to do this.';
  if (status === 404) return 'We could not find what you are looking for.';
  if (status === 409) return 'This has already been added.';
  return 'We could not complete that request. Check your connection and try again.';
 }
 return raw.length > 150 ? 'We could not complete that request. Please check your details and try again.' : raw;
}
function statusError(status:number,message?:string,details?:Record<string,unknown>){return new UpecApiError(friendlyError(message,status),status,typeof details?.code==='string'?details.code:undefined,typeof details?.email==='string'?details.email:undefined,typeof details?.retryAfterSeconds==='number'?details.retryAfterSeconds:undefined);}
function requestFailure(error:unknown):Error {
 if(error instanceof DOMException&&(error.name==='TimeoutError'||error.name==='AbortError'))return new Error('This is taking too long. Check your connection and try again.');
 if(error instanceof TypeError)return new Error('Unable to connect. Check your internet connection and try again.');
 return error instanceof Error?error:new Error('Something went wrong. Please try again.');
}

async function post<T>(path: string, payload: Record<string, unknown>): Promise<T> {
  try {
  const response = await fetch(baseUrl + '/api/auth' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(path==='/register'?25000:18000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw statusError(response.status,result.error,result);
  return result as T;
  } catch(error) { throw requestFailure(error); }
}

export const upecAuthApi = {
  studentNotifications:(token:string)=>authorized<{notifications:Array<{key:string;title:string;body:string;createdAt:string;type:string;read:boolean}>}>('/api/student/notifications',token),
  markNotificationRead:(token:string,key:string)=>authorized<{read:boolean}>('/api/student/notifications/read',token,'POST',{key}),
  openLearningResource:(token:string,id:string)=>authorized<{url:string}>('/api/student/learning/resources/'+encodeURIComponent(id)+'/open',token),
  studentNotices:(token:string)=>authorized<{notices:Array<{id:string;title:string;body:string;published_at:string}>}>('/api/student/learning/notices',token),
  learningResources:(token:string)=>authorized<{resources:Array<{id:string;title:string;description:string;resource_url:string;resource_type:string;subject_id:string}>}>('/api/student/learning/resources',token),
  assessmentResults:(token:string)=>authorized<{results:Array<{id:string;assessment_id:string;submitted_at:string;score:number|null;total_questions:number|null;scorePending?:boolean}>}>('/api/student/assessment-results',token),
  studentAssessments:(token:string)=>authorized<{assessments:Array<{id:string;title:string;duration_minutes:number}>}>('/api/student/assessments',token),
  startAssessment:(token:string,id:string)=>authorized<{attemptId:string}>('/api/student/assessments/'+encodeURIComponent(id)+'/start',token,'POST',{}),
  assessmentAttempt:(token:string,id:string)=>authorized<{attempt:{id:string;expiresAt?:string;submittedAt?:string;score?:number|null;totalQuestions?:number|null;scorePending?:boolean;answers?:Record<string,string>;saveRevision?:number};questions?:Array<{id:string;prompt:string;options:Record<string,string>}>}>('/api/student/assessments/attempts/'+encodeURIComponent(id),token),
  saveAssessmentAnswers:(token:string,id:string,answers:Record<string,string>,currentQuestionIndex=0,saveRevision=0)=>authorized<{saved:boolean;stale:boolean;saveRevision:number;savedAt:string}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/answers',token,'PUT',{answers,currentQuestionIndex,saveRevision}),
  assessmentCorrections:(token:string,id:string)=>authorized<{available:boolean;title:string;score:number;totalQuestions:number;questions:Array<any>}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/corrections',token),
  assessmentTelemetry:(token:string,id:string,currentQuestionIndex?:number,event?:'tab-focus-lost'|'connection_restored')=>authorized<{recorded:boolean;recordedAt:string;graceAppliedSeconds:number;expiresAt:string}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/telemetry',token,'PUT',{...(currentQuestionIndex===undefined?{}:{currentQuestionIndex}),...(event?{event}:{})}),
  assessmentMediaStatus:(token:string,id:string,kind:'camera'|'screen_share',status:'requested'|'active'|'stopped'|'denied'|'unsupported')=>authorized<{recorded:boolean;kind:string;status:string;recordedAt:string}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/media-status',token,'PUT',{kind,status}),
  assessmentMediaSignal:(token:string,id:string,messageType:'offer'|'answer'|'ice-candidate'|'hangup',payload:Record<string,unknown>)=>authorized<{signal:{id:string;created_at:string}}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/media-signals',token,'POST',{messageType,payload}),
  assessmentMediaSignals:(token:string,id:string,after?:string)=>authorized<{signals:Array<{id:string;sender_role:string;message_type:'offer'|'answer'|'ice-candidate'|'hangup';payload:Record<string,unknown>;created_at:string}>}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/media-signals'+(after?'?after='+encodeURIComponent(after):''),token),

  submitAssessment:(token:string,id:string,answers:Record<string,string>,saveRevision:number,useSavedAnswers=false)=>authorized<{result:{score:number|null;totalQuestions:number|null;scorePending?:boolean;submittedAt:string}}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/submit',token,'POST',{answers,saveRevision,useSavedAnswers}),
  cbtPracticeHistory:(token:string)=>authorized<{sessions:Array<any>}>('/api/student/practice/sessions',token),
  cbtCreatePractice:(token:string,payload:Record<string,unknown>)=>authorized<{session:any}>('/api/student/practice/sessions',token,'POST',payload),
  cbtGetPractice:(token:string,id:string)=>authorized<{session:any}>('/api/student/practice/sessions/'+encodeURIComponent(id),token),
  cbtSavePractice:(token:string,id:string,payload:Record<string,unknown>)=>authorized<{saved:boolean;savedAt:string;answers:Record<string,string>;subjectProgress:Record<string,any>}>('/api/student/practice/sessions/'+encodeURIComponent(id)+'/save',token,'PUT',payload),
  cbtPausePractice:(token:string,id:string)=>authorized<{session:any}>('/api/student/practice/sessions/'+encodeURIComponent(id)+'/pause',token,'POST',{}),
  cbtResumePractice:(token:string,id:string)=>authorized<{session:any}>('/api/student/practice/sessions/'+encodeURIComponent(id)+'/resume',token,'POST',{}),
  cbtSubmitPractice:(token:string,id:string)=>authorized<{session:any}>('/api/student/practice/sessions/'+encodeURIComponent(id)+'/submit',token,'POST',{}),
  utmePracticeQuestions: (token:string,subject:string,year:number,cursor?:string,limit?:number) => authorized<{provider:string;questions:any[];pagination:any}>('/api/student/practice/utme/questions?subject='+encodeURIComponent(subject)+'&year='+year+(cursor?'&cursor='+encodeURIComponent(cursor):'')+(limit?'&limit='+limit:''),token),
  utmeProviderStatus: (token:string) => authorized<{provider:string;configured:boolean;officialJambApi:boolean}>('/api/student/practice/utme/provider-status',token),
  correctApplication: (token:string,applicationId:string,formData:Record<string,unknown>) => authorized<{application:{id:string;status:string}}>('/api/student/applications/'+encodeURIComponent(applicationId)+'/correction',token,'PUT',{formData}),
  applicationHistory: (token: string, applicationId: string) => authorized<{application:{id:string;status:string;reference_number:string};reviews:Array<{id:string;new_status:string;created_at:string}>}>('/api/student/applications/'+encodeURIComponent(applicationId)+'/history',token),
  dashboard: (token: string) => authorized<{user:any;biodata:any;application:any}>('/api/student/dashboard',token),
  saveBiodata: (token: string, details: Record<string,unknown>) => authorized<{biodata:any}>('/api/student/biodata',token,'PUT',{details}),
  submitApplication: (token: string, formData: Record<string,unknown>) => authorized<{application:{reference_number:string}}>('/api/student/applications',token,'POST',{formData}),
  register: (fullName: string, email: string, phone: string, password: string) =>
    post<{message:string; studentId?: string; emailPending?: boolean}>('/register', { fullName, email, phone, password }),
  verify: (email: string, code: string) =>
    post<{message:string; studentId?: string}>('/verify', { email, code, purpose: 'signup' }),
  resend: (email: string, purpose: 'signup' | 'recovery') =>
    post<{message:string}>('/resend', { email, identifier: email, purpose }),
  login: (identifier: string, password: string) =>
    post<LoginResult>('/login', { identifier, email: identifier, password }),
  googleLogin: (credential: string) =>
    post<LoginResult>('/google', { credential }),
  resolveIdentifier: (identifier: string, password?: string) =>
    post<{resolved?: boolean; email?: string; validFormat?: boolean; type?: string}>('/resolve-identifier', { identifier, password }),
  recover: (email: string) =>
    post<{message:string}>('/recover', { email, identifier: email }),
  reset: (email: string, code: string, password: string) =>
    post<{message:string}>('/reset', { email, code, password }),
};

async function authorized<T>(path:string,token:string,method='GET',body?:unknown):Promise<T>{
 try {
 const response=await fetch(baseUrl+path,{signal:AbortSignal.timeout(20000),method,headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw statusError(response.status,data.error);
 return data as T;
 }catch(error){throw requestFailure(error);}
}
