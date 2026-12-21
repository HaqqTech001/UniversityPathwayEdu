import React, { createContext, useContext, useState, useEffect } from 'react';
import { upecAuthApi, UpecApiError } from '../lib/upecAuthApi';
import {linkBrowserPushIdentity,unlinkBrowserPushIdentity} from '../lib/onesignal';
const TOKEN_KEY='upec_student_token';
const USER_CACHE_KEY='upec_student_session_profile';
export const getStudentToken=()=>localStorage.getItem(TOKEN_KEY)||sessionStorage.getItem(TOKEN_KEY);

export interface Biodata {
  surname: string;
  firstName: string;
  otherNames?: string;
  gender: 'Male' | 'Female';
  dateOfBirth: string;
  phone: string;
  whatsappPhone: string;
  email: string;
  address: string;
  stateOfOrigin: string;
  lga: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelationship: string;
  guardianAddress: string;
  previousSchool: string;
  targetExam: string;
  targetCourse: string;
  targetInstitution: string;
}

export interface ApplicationRecord {
  id?: string;
  formData?: Record<string,unknown>;
  referenceNumber: string;
  programme: string;
  session: string;
  studyCenter: string;
  chosenSubjects: string[];
  submittedAt: string;
  status: 'draft' | 'submitted' | 'under_review' | 'approved' | 'action_required' | 'rejected';
  cbtEnrolled: boolean;
  paymentReference?: string;
  paymentStatus: 'pending' | 'verified';
}

export interface StudentUser {
  id: string;
  studentId?: string; // Generated immediately upon registration in UP/YYYY/SERIAL format
  regNumber: string; // Issued only upon approved admission; never generated from account ID
  fullName: string;
  email: string;
  phone: string;
  isEmailVerified: boolean;
  profileCompleted: boolean;
  biodataEditAllowed: boolean;
  programmeChangeAllowed: boolean;
  biodata: Biodata;
  application: ApplicationRecord | null;
}

interface AuthContextType {
  currentUser: StudentUser | null;
  isAuthenticated: boolean;
  login: (identifier: string, pass: string, rememberMe?: boolean) => Promise<{ success: boolean; error?: string; requiresEmailVerification?: boolean; email?: string; resendAfterSeconds?: number }>;
  loginWithGoogle: (credential: string) => Promise<{ success: boolean; error?: string }>;
  loginAsDemoStudent: () => void;
  registerAccount: (fullName: string, email: string, phone: string, pass: string) => Promise<{ success: boolean; studentId?: string; emailPending?: boolean; resendAfterSeconds?: number; error?: string }>;
  verifyEmail: (code: string, email?: string) => Promise<boolean>;
  logout: () => void;
  resetPassword: (email: string) => Promise<{ success: boolean; error?: string }>;
  changePassword: (password: string, email?: string, code?: string) => Promise<{ success: boolean; error?: string }>;
  updateBiodata: (data: Partial<Biodata>) => Promise<void>;
  refreshStudent: () => Promise<boolean>;
  saveApplicationDraft: (draft: Partial<ApplicationRecord>) => void;
  submitApplication: (appData: Partial<ApplicationRecord>) => Promise<string>;
}


const emptyBiodata = (email: string, fullName: string, phone: string): Biodata => {
  const parts = fullName.trim().split(/\s+/);
  return {
    surname: parts[parts.length - 1] || '', firstName: parts[0] || '',
    gender: 'Male', dateOfBirth: '', phone, whatsappPhone: '', email, address: '',
    stateOfOrigin: '', lga: '', guardianName: '', guardianPhone: '',
    guardianRelationship: '', guardianAddress: '', previousSchool: '',
    targetExam: '', targetCourse: '', targetInstitution: '',
  };
};
const mapApplication = (row: any): ApplicationRecord | null => row ? ({
  id: row.id, formData: row.form_data || {}, referenceNumber: row.reference_number, programme: row.programme,
  session: row.academic_session || '', studyCenter: row.study_centre || '',
  chosenSubjects: row.subjects || [], submittedAt: row.submitted_at || '',
  status: row.status==='approved'||row.status==='action_required'||row.status==='rejected'
    ? row.status
    : row.submitted_at ? 'under_review' : 'draft',
  cbtEnrolled: false, paymentStatus: 'pending',
}) : null;
const AuthContext = createContext<AuthContextType | undefined>(undefined);
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<StudentUser | null>(() => {
    if(!getStudentToken())return null;
    try{const cached=localStorage.getItem(USER_CACHE_KEY);if(!cached)return null;const user=JSON.parse(cached) as StudentUser;return user&&typeof user.id==='string'&&typeof user.fullName==='string'&&typeof user.email==='string'?user:null;}catch{return null;}
  });
  const [ready, setReady] = useState(false);
  const cacheUser=(user:StudentUser)=>{
    const safeUser:StudentUser={id:user.id,studentId:user.studentId||'',regNumber:user.regNumber||'',fullName:user.fullName,email:user.email,phone:user.phone,
      isEmailVerified:user.isEmailVerified,profileCompleted:user.profileCompleted,biodataEditAllowed:user.biodataEditAllowed,
      programmeChangeAllowed:user.programmeChangeAllowed,biodata:emptyBiodata(user.email,user.fullName,user.phone),
      application:user.application?{id:user.application.id,referenceNumber:user.application.referenceNumber,programme:user.application.programme,
        session:user.application.session,studyCenter:user.application.studyCenter,chosenSubjects:user.application.chosenSubjects||[],
        submittedAt:user.application.submittedAt,status:user.application.status,cbtEnrolled:user.application.cbtEnrolled,
        paymentStatus:user.application.paymentStatus}:null};
    try{localStorage.setItem(USER_CACHE_KEY,JSON.stringify(safeUser));}catch{}
  };
  const fromDashboard=(result:any):StudentUser=>{
    const a=result.user,b=result.biodata,app=result.application;
    return {
      id:a.id,
      studentId:a.student_id || a.studentId || '',
      regNumber:app?.status==='approved' ? (app?.student_registration_number || '') : '',
      fullName:a.full_name,
      email:a.email,
      phone:a.phone,
      isEmailVerified:!!a.verified_at,
      profileCompleted:!!b?.completed_at,
      biodataEditAllowed:!!result.editPermissions?.biodata,
      programmeChangeAllowed:!!result.editPermissions?.programme,
      biodata:{...emptyBiodata(a.email,a.full_name,a.phone),...(b?.details||{})},
      application:mapApplication(app)
    };
  };
  const refresh=async()=>{
    const token=getStudentToken();
    if(!token){setCurrentUser(null);return false;}
    for(let attempt=0;attempt<3;attempt++){
      try{
        const user=fromDashboard(await upecAuthApi.dashboard(token));
        setCurrentUser(user);
        cacheUser(user);
        return true;
      }catch(error){
        if(error instanceof UpecApiError&&error.status===401){
          sessionStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(TOKEN_KEY);
          setCurrentUser(null);
          localStorage.removeItem(USER_CACHE_KEY);
          return false;
        }
        if(attempt<2)await new Promise(resolve=>window.setTimeout(resolve,700*(attempt+1)));
        else console.warn('Student dashboard could not be refreshed; retaining the seven-day login session.');
      }
    }
    return false;
  };
  useEffect(()=>{void refresh().finally(()=>setReady(true));},[]);
  useEffect(()=>{if(ready&&currentUser?.id)void linkBrowserPushIdentity(currentUser.id).catch(error=>console.warn('Browser push identity link unavailable:',error));},[ready,currentUser?.id]);
  const login=async(identifier:string,pass:string)=>{
    try{
      void unlinkBrowserPushIdentity().catch(()=>{});
      // Purge prior user session and storage to prevent any cross-account data lingering
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_CACHE_KEY);
      sessionStorage.removeItem('upec_selected_programme');
      setCurrentUser(null);
      const result=await upecAuthApi.login(identifier.trim(),pass);
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.setItem(TOKEN_KEY,result.token);
      const dashboardLoaded=await refresh();
      if(!getStudentToken())return {success:false,error:'Your login session could not be verified. Please sign in again.'};
      if(!dashboardLoaded&&result.user){
        const fallbackUser:StudentUser={
          id:result.user.id,studentId:result.user.studentId||'',regNumber:'',
          fullName:result.user.fullName,email:result.user.email,phone:result.user.phone,
          isEmailVerified:true,profileCompleted:false,biodataEditAllowed:false,programmeChangeAllowed:false,
          biodata:emptyBiodata(result.user.email,result.user.fullName,result.user.phone),application:null
        };
        setCurrentUser(fallbackUser);
        cacheUser(fallbackUser);
        window.setTimeout(()=>{void refresh();},2000);
      }
      return {success:true};
    }
    catch(error){
      if(error instanceof UpecApiError&&error.status===403&&error.code==='EMAIL_NOT_VERIFIED'){
        return {success:false,error:'Your email address has not been verified yet.',requiresEmailVerification:true,email:error.email,resendAfterSeconds:error.retryAfterSeconds??0};
      }
      return {success:false,error:error instanceof Error?error.message:'Sign in failed'};
    }
  };

  const loginWithGoogle=async(credential:string)=>{
    try{
      void unlinkBrowserPushIdentity().catch(()=>{});
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_CACHE_KEY);
      sessionStorage.removeItem('upec_selected_programme');
      setCurrentUser(null);
      const result=await upecAuthApi.googleLogin(credential);
      sessionStorage.removeItem(TOKEN_KEY);
      localStorage.setItem(TOKEN_KEY,result.token);
      const dashboardLoaded=await refresh();
      if(!getStudentToken())return {success:false,error:'Your login session could not be verified. Please try again.'};
      if(!dashboardLoaded&&result.user){
        const fallbackUser:StudentUser={
          id:result.user.id,studentId:result.user.studentId||'',regNumber:'',
          fullName:result.user.fullName,email:result.user.email,phone:result.user.phone,
          isEmailVerified:true,profileCompleted:false,biodataEditAllowed:false,programmeChangeAllowed:false,
          biodata:emptyBiodata(result.user.email,result.user.fullName,result.user.phone),application:null
        };
        setCurrentUser(fallbackUser);
        cacheUser(fallbackUser);
        window.setTimeout(()=>{void refresh();},2000);
      }
      return {success:true};
    }catch(error){
      return {success:false,error:error instanceof Error?error.message:'Google sign-in failed. Please try again.'};
    }
  };

  const registerAccount=async(fullName:string,email:string,phone:string,pass:string)=>{
    try{
      const res = await upecAuthApi.register(fullName,email,phone,pass);
      return {success:true, studentId: res.studentId, emailPending: !!res.emailPending, resendAfterSeconds: res.resendAfterSeconds};
    }
    catch(error){return {success:false,error:error instanceof Error?error.message:'Registration failed'};}
  };
  const verifyEmail=async(code:string,email?:string)=>{
    if(!email)return false;
    try{await upecAuthApi.verify(email,code);return true;}catch{return false;}
  };
  const resetPassword=async(email:string)=>{
    try{await upecAuthApi.recover(email);return {success:true};}
    catch(error){return {success:false,error:error instanceof Error?error.message:'Recovery failed'};}
  };
  const changePassword=async(password:string,email?:string,code?:string)=>{
    if(!email||!code)return {success:false,error:'Enter your recovery email and code.'};
    try{await upecAuthApi.reset(email,code,password);return {success:true};}
    catch(error){return {success:false,error:error instanceof Error?error.message:'Password reset failed'};}
  };
  const logout=()=>{
    void unlinkBrowserPushIdentity().catch(()=>{});
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_CACHE_KEY);
    sessionStorage.removeItem('upec_selected_programme');
    setCurrentUser(null);
  };
  const updateBiodata=async(data:Partial<Biodata>):Promise<void>=>{
    if(!currentUser)throw new Error('Sign in to update your profile.');
    const biodata={...currentUser.biodata,...data};
    const token=getStudentToken();if(!token)throw new Error('Session expired. Sign in again.');
    await upecAuthApi.saveBiodata(token,biodata);
    await refresh();
  };
  const saveApplicationDraft=(draft:Partial<ApplicationRecord>)=>{
    if(!currentUser)return;
    const app:ApplicationRecord={referenceNumber:currentUser.application?.referenceNumber||'',
      programme:draft.programme||currentUser.application?.programme||'',
      session:draft.session||currentUser.application?.session||'',
      studyCenter:draft.studyCenter||currentUser.application?.studyCenter||'',
      chosenSubjects:draft.chosenSubjects||currentUser.application?.chosenSubjects||[],
      submittedAt:currentUser.application?.submittedAt||'',status:'draft',
      cbtEnrolled:false,paymentStatus:'pending'};
    setCurrentUser({...currentUser,application:app});
    // Drafts remain local until application submission is migrated to server-side API.
  };
  const submitApplication=async(appData:Partial<ApplicationRecord>):Promise<string>=>{
    if(!currentUser?.profileCompleted)throw new Error('Complete your biodata before applying.');
    const token=getStudentToken();
    if(!token)throw new Error('Please sign in again.');
    const response=await upecAuthApi.submitApplication(token,{
      programmeCategory:appData.programme,
      preferredSession:appData.session,
      studyCentre:appData.studyCenter,
      utmeSubject2:appData.chosenSubjects?.[0]||'',
      utmeSubject3:appData.chosenSubjects?.[1]||'',
      utmeSubject4:appData.chosenSubjects?.[2]||'',
    });
    await refresh();
    return response.application.reference_number;
  };
  const loginAsDemoStudent=()=>{console.warn('Demo authentication is disabled.');};
  return <AuthContext.Provider value={{
    currentUser:ready?currentUser:null,isAuthenticated:ready&&!!currentUser&&currentUser.isEmailVerified,
    login,loginWithGoogle,registerAccount,verifyEmail,logout,resetPassword,changePassword,
    loginAsDemoStudent,updateBiodata,refreshStudent:refresh,saveApplicationDraft,submitApplication,
  }}>{children}</AuthContext.Provider>;
};
export const useAuth=()=>{
  const context=useContext(AuthContext);
  if(!context)throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
