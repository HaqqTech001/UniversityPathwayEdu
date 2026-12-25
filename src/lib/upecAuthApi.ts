// Backend-managed authentication and student portal API client.
const baseUrl = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');

type AuthUser = { id: string; studentId?: string | null; email: string; fullName: string; phone: string; isEmailVerified: boolean };
type LoginResult = { token: string; user: AuthUser };

export class UpecApiError extends Error {constructor(message:string,public status:number){super(message);this.name='UpecApiError';}}
function statusError(status:number,message?:string){const fallback:Record<number,string>={401:'Your session has expired. Please sign in again.',403:'You do not have permission to perform this action.',404:'The requested information could not be found.',429:'Too many requests. Please wait before trying again.',500:'The server encountered a problem. Please try again.',503:'The service is temporarily unavailable.'};return new UpecApiError(message||fallback[status]||'Unable to complete your request.',status);}
function requestFailure(error:unknown):Error {
 if(error instanceof DOMException&&(error.name==='TimeoutError'||error.name==='AbortError'))return new Error('The server is taking too long to respond. Please check your connection and try again.');
 if(error instanceof TypeError)return new Error('Cannot reach University Pathway services right now. Check your connection and try again.');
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
  if (!response.ok) throw statusError(response.status,result.error);
  return result as T;
  } catch(error) { throw requestFailure(error); }
}

export const upecAuthApi = {
  studentNotifications:(token:string)=>authorized<{notifications:Array<{key:string;title:string;body:string;createdAt:string;type:string;read:boolean}>}>('/api/student/notifications',token),
  markNotificationRead:(token:string,key:string)=>authorized<{read:boolean}>('/api/student/notifications/read',token,'POST',{key}),
  openLearningResource:(token:string,id:string)=>authorized<{url:string}>('/api/student/learning/resources/'+encodeURIComponent(id)+'/open',token),
  studentNotices:(token:string)=>authorized<{notices:Array<{id:string;title:string;body:string;published_at:string}>}>('/api/student/learning/notices',token),
  learningResources:(token:string)=>authorized<{resources:Array<{id:string;title:string;description:string;resource_url:string;resource_type:string;subject_id:string}>}>('/api/student/learning/resources',token),
  assessmentResults:(token:string)=>authorized<{results:Array<{id:string;assessment_id:string;title:string;submitted_at:string;score:number|null;total_questions:number|null;scorePending?:boolean;correctionsAvailable:boolean;correctionsMessage:string}>}>('/api/student/assessment-results',token),
  assessmentCorrections:(token:string,id:string)=>authorized<{available:boolean;title:string;score:number;totalQuestions:number;questions:Array<{id:string;prompt:string;options:Record<string,string>;selectedAnswer:string|null;correctAnswer:string;isCorrect:boolean;explanation:string;solutionSteps:string;topic:string;subtopic:string;difficulty:string;examType:string;examYear:number|null}>}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/corrections',token),
  studentAssessments:(token:string)=>authorized<{assessments:Array<{id:string;title:string;duration_minutes:number}>}>('/api/student/assessments',token),
  startAssessment:(token:string,id:string)=>authorized<{attemptId:string}>('/api/student/assessments/'+encodeURIComponent(id)+'/start',token,'POST',{}),
  assessmentAttempt:(token:string,id:string)=>authorized<{attempt:{id:string;expiresAt?:string;submittedAt?:string;score?:number|null;totalQuestions?:number|null;scorePending?:boolean;answers?:Record<string,string>};questions?:Array<{id:string;prompt:string;options:Record<string,string>}>}>('/api/student/assessments/attempts/'+encodeURIComponent(id),token),
  saveAssessmentAnswers:(token:string,id:string,answers:Record<string,string>)=>authorized<{saved:boolean;savedAt:string}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/answers',token,'PUT',{answers}),
  assessmentTelemetry:(token:string,id:string,currentQuestionIndex:number,event?:'tab-focus-lost')=>authorized<{recorded:boolean;recordedAt:string}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/telemetry',token,'PUT',{currentQuestionIndex,...(event?{event}:{})}),
  submitAssessment:(token:string,id:string,answers:Record<string,string>)=>authorized<{result:{score:number|null;totalQuestions:number|null;scorePending?:boolean;submittedAt:string}}>('/api/student/assessments/attempts/'+encodeURIComponent(id)+'/submit',token,'POST',{answers}),
  utmePracticeQuestions: (token:string,subject:string,year:number,cursor?:string,limit?:number,provider:'auto'|'aloc'|'sdashapi'='auto',exam:'utme'|'jamb'|'waec'|'wassce'|'neco'|'post-utme'='utme') => authorized<{provider:string;mode:string;source:string;questions:any[];pagination:any;requestedYear:number;requestedExam:string;solutionsEnabled:boolean}>('/api/student/practice/utme/questions?subject='+encodeURIComponent(subject)+'&year='+year+'&provider='+provider+'&exam='+exam+(cursor?'&cursor='+encodeURIComponent(cursor):'')+(limit?'&limit='+limit:''),token),
  utmePracticeYears: (token:string,subject:string) => authorized<{subject:string;years:Array<number|{year:number;examTypes?:string[];breakdown?:Record<string,number>;providers?:string[]}>;providers?:string[];providerErrors?:Array<{provider:string;status:number}>}>('/api/student/practice/utme/subjects/'+encodeURIComponent(subject)+'/years',token),
  utmeProviderStatus: (token:string) => authorized<{provider:string|null;configured:boolean;providers:{aloc:{name:string;configured:boolean};sdashapi:{name:string;configured:boolean}};officialJambApi:boolean;solutionsEnabled:boolean}>('/api/student/practice/utme/provider-status',token),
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
