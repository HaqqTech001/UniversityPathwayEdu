import StudentBankInstructions from './StudentBankInstructions';
import AdditionalServices from './AdditionalServices';
import {notifyPortal} from '../components/PortalToasts';
import React,{useEffect,useRef,useState} from 'react';
import {UploadCloud,X,FileText} from 'lucide-react';
import './CommonApplicationForm.css';
import {getStudentToken,useAuth} from '../context/AuthContext';
import {startUpecProcessing} from '../lib/upecProcessing';
const normalizeSignatureName=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
export default function CommonApplicationForm({selectedProgrammeCode='',onPaymentVerified}:{selectedProgrammeCode?:string;onPaymentVerified?:()=>void}={}){
 const {refreshStudent,currentUser}=useAuth();
 // Ensure every opened application form is represented in the student's progress,
 // even when the wizard was opened from another entry point or older local state is absent.
 useEffect(()=>{
  if(!currentUser?.id||typeof window==='undefined')return;
  const key=`upec_application_progress:${currentUser.id}`;
  try{
   const parsed=JSON.parse(window.localStorage.getItem(key)||'[]');
   const progress=Array.isArray(parsed)?parsed:[];
   let activeId=window.sessionStorage.getItem('upec_active_application_draft');
   let active=activeId?progress.find((item:any)=>item?.id===activeId&&item?.status==='not_completed'):null;
   if(!active){
    active=[...progress].reverse().find((item:any)=>item?.status==='not_completed');
    activeId=active?.id||'';
   }
   if(!activeId){
    activeId=typeof crypto!=='undefined'&&'randomUUID'in crypto?crypto.randomUUID():String(Date.now())+'-'+Math.random().toString(36).slice(2);
    active={id:activeId,status:'not_completed',startedAt:new Date().toISOString()};
    progress.push(active);
   }
   window.sessionStorage.setItem('upec_active_application_draft',activeId);
   window.localStorage.setItem(key,JSON.stringify(progress));
   window.dispatchEvent(new Event('upec:application-progress-changed'));
  }catch(error){console.warn('Application progress could not be synchronized locally:',error);}
 },[currentUser?.id]);
 const applicantFullName=[currentUser?.biodata.firstName,currentUser?.biodata.otherNames,currentUser?.biodata.surname].filter(Boolean).join(' ').trim()||currentUser?.fullName||'';
 const [programme,setProgramme]=useState(selectedProgrammeCode),[session,setSession]=useState('');
 const [selectedJourney] = useState(() => typeof window === 'undefined' ? '' : window.sessionStorage.getItem('upec_selected_programme') || '');
 const [paymentEvidenceId,setPaymentEvidenceId]=useState(''),[paymentReceipt,setPaymentReceipt]=useState<File|null>(null),[uploadingReceipt,setUploadingReceipt]=useState(false);
 const [paymentVerified,setPaymentVerified]=useState(false),[paymentReviewStatus,setPaymentReviewStatus]=useState('');
 const [paymentReceiptPreview,setPaymentReceiptPreview]=useState('');
 useEffect(()=>{if(!paymentReceipt){setPaymentReceiptPreview('');return;}const url=URL.createObjectURL(paymentReceipt);setPaymentReceiptPreview(url);return()=>URL.revokeObjectURL(url);},[paymentReceipt]);
 const [coachingMode,setCoachingMode]=useState<'physical'|'online'>('physical');
 const [programmes,setProgrammes]=useState<{code:string;name:string}[]>([]);
 const [programmesLoading,setProgrammesLoading]=useState(true);
 const [subjectsLoading,setSubjectsLoading]=useState(false);
 const programmeName=programmes.find(p=>p.code===programme)?.name||programme;
 const programmeIdentity=(programme+' '+programmeName).toUpperCase();
 const applicationCategory=programmeIdentity.includes('JAMB')||programmeIdentity.includes('UTME')?'UTME':programmeIdentity.includes('JSSCE')?'JSSCE':programmeIdentity.includes('WAEC')||programmeIdentity.includes('NECO')||programmeIdentity.includes('NABTEB')||programmeIdentity.includes('SSCE')||programmeIdentity.includes('OLEVEL')?'SSCE':programmeIdentity.includes('PRIVATE')||programmeIdentity.includes('TUTOR')?'PRIVATE_TUTOR':'OTHER';
 const canDeferSubjects=['IJMB','WAEC','OLEVEL','JAMB','UTME'].includes(programme.toUpperCase());
 const [availableSubjects,setAvailableSubjects]=useState<{code:string;name:string}[]>([]);
 const [programmesError,setProgrammesError]=useState('');
 const [programmeLoadAttempt,setProgrammeLoadAttempt]=useState(0);
 const [subjectsError,setSubjectsError]=useState('');
 useEffect(()=>{
  const token=getStudentToken();
  if(!token){setProgrammes([]);setProgrammesError('Please sign in again to load the available programmes.');setProgrammesLoading(false);return;}
  const controller=new AbortController();
  let active=true;
  const timeout=window.setTimeout(()=>controller.abort(),15000);
  setProgrammesLoading(true);setProgrammesError('');
  const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
  void fetch(base+'/api/student/admissions/programmes',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
   .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'The available programmes could not be loaded.');return data;})
   .then(data=>{
    if(!active)return;
    const rows=Array.isArray(data.programmes)?data.programmes:[];
    const normalized=rows.filter((row:any)=>typeof row?.code==='string'&&typeof row?.name==='string').map((row:any)=>({code:row.code.trim(),name:row.name.trim()})).filter((row:any)=>row.code&&row.name);
    setProgrammes(normalized);
    if(!normalized.length)setProgrammesError('No programme options are currently available. Please contact Admissions.');
    else if(selectedProgrammeCode&&!normalized.some((row:any)=>row.code===selectedProgrammeCode))setProgrammesError('The selected programme is no longer available. Please choose an available option.');
   })
   .catch(error=>{
    if(!active)return;
    if(controller.signal.aborted){setProgrammesError('Programme loading timed out. Check your connection and retry.');return;}
    setProgrammes([]);
    setProgrammesError(error instanceof Error?error.message:'Unable to load programmes. Please try again.');
   })
   .finally(()=>{window.clearTimeout(timeout);if(active)setProgrammesLoading(false);});
  return()=>{active=false;window.clearTimeout(timeout);controller.abort();};
 },[currentUser?.id,programmeLoadAttempt,selectedProgrammeCode]);
 useEffect(()=>{
  if(!programme||!programmes.some(item=>item.code===programme)){
   setAvailableSubjects([]);setSubjectsError('');setSubjectsLoading(false);return;
  }
  const token=getStudentToken();
  if(!token){setAvailableSubjects([]);setSubjectsError('Sign in again to load subject options.');return;}
  const controller=new AbortController();
  setSubjectsLoading(true);setSubjectsError('');
  const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
  void fetch(base+'/api/student/admissions/subjects?programme='+encodeURIComponent(programme),{headers:{Authorization:'Bearer '+token},signal:controller.signal})
   .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Approved subject options could not be loaded.');return data;})
   .then(data=>{if(!controller.signal.aborted){const rows=Array.isArray(data.subjects)?data.subjects:[];setAvailableSubjects(rows.filter((row:any)=>typeof row?.code==='string'&&typeof row?.name==='string'));}})
   .catch(error=>{if(!controller.signal.aborted){setAvailableSubjects([]);setSubjectsError(error instanceof Error?error.message:'Unable to load subject options.');}})
   .finally(()=>{if(!controller.signal.aborted)setSubjectsLoading(false);});
  return()=>controller.abort();
 },[currentUser?.id,programme,programmes]);

 const [guardianName,setGuardianName]=useState(''),[guardianPhone,setGuardianPhone]=useState('');
 const [guardianRelationship,setGuardianRelationship]=useState('');
 const [guardianOccupation,setGuardianOccupation]=useState('');
 const [guardianWorkplace,setGuardianWorkplace]=useState('');
 const [guardianEmail,setGuardianEmail]=useState('');
 const [guardianAlternatePhone,setGuardianAlternatePhone]=useState('');
 const [guardianAddress,setGuardianAddress]=useState('');
 const [emergencyRelationship,setEmergencyRelationship]=useState('');
 const [emergencyAlternatePhone,setEmergencyAlternatePhone]=useState('');
 const [emergencyWorkplace,setEmergencyWorkplace]=useState('');
 const [emergencyAddress,setEmergencyAddress]=useState('');
 const [emergencyContactName,setEmergencyContactName]=useState(''),[emergencyContactPhone,setEmergencyContactPhone]=useState('');
 const [sponsorName,setSponsorName]=useState(''),[sponsorPhone,setSponsorPhone]=useState('');
 const [educationHistory,setEducationHistory]=useState([{school:'',qualification:'',completionYear:''}]);
 const [hasGraduatedSecondary,setHasGraduatedSecondary]=useState(false);
 const [currentSchool,setCurrentSchool]=useState('');
 const [currentClass,setCurrentClass]=useState('');
 const [currentSchoolAddress,setCurrentSchoolAddress]=useState('');
 const [duration,setDuration]=useState('');
 const [utmeDepartment,setUtmeDepartment]=useState('');
 const [ssceDepartment,setSsceDepartment]=useState('');
 const [ijmbDepartment,setIjmbDepartment]=useState('');
 const [guardianConsent,setGuardianConsent]=useState(false);
 const [guardianSignature,setGuardianSignature]=useState('');
 const [guardianSignatureDate,setGuardianSignatureDate]=useState('');
 const [applicantSignature,setApplicantSignature]=useState('');
 const guardianSignatureMatches=Boolean(guardianName.trim())&&normalizeSignatureName(guardianSignature)===normalizeSignatureName(guardianName);
 const applicantSignatureMatches=Boolean(applicantFullName.trim())&&normalizeSignatureName(applicantSignature)===normalizeSignatureName(applicantFullName);
 const [applicantSignatureDate,setApplicantSignatureDate]=useState('');
 const [declarationChecks,setDeclarationChecks]=useState([false,false,false,false,false]);
 const [draftRestored,setDraftRestored]=useState(false);
 // Application workflow state (kept explicit for every rendered step).
 const [reviewing,setReviewing]=useState(false);
 const [paymentStep,setPaymentStep]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [reference,setReference]=useState('');
 const [draftSavedAt,setDraftSavedAt]=useState('');
 const [validationIssues,setValidationIssues]=useState<string[]>([]);
 const [universityPreferences,setUniversityPreferences]=useState<any[]>([]);
 const [selectedSubjects,setSelectedSubjects]=useState<string[]>(['']);
 const restoredSubjectChoices=useRef(false);
 const [hostelInterest,setHostelInterest]=useState('');
 const [applicationFee,setApplicationFee]=useState<{amount_ngn:number;effective_month:string}|null>(null);
 const [applicationFeeError,setApplicationFeeError]=useState('');
 const [applicationFeeLoading,setApplicationFeeLoading]=useState(true);
 const declarationAccepted=guardianConsent&&guardianSignatureMatches&&applicantSignatureMatches&&Boolean(guardianSignatureDate&&applicantSignatureDate)&&declarationChecks.every(Boolean);
 useEffect(()=>{if(!draftRestored)return;const token=getStudentToken();if(!token)return;let active=true;setPaymentVerified(false);setPaymentStep(true);void fetch((import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/student/application-payment/receipts',{headers:{Authorization:'Bearer '+token}}).then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Unable to retrieve previous application payments.');return data;}).then(data=>{if(!active)return;const receipts=Array.isArray(data.receipts)?data.receipts:[];const reusable=receipts.find((item:any)=>item?.review_status==='verified'&&!item?.application_id);if(reusable){setPaymentEvidenceId(reusable.id);setPaymentVerified(true);setPaymentReviewStatus('verified');setPaymentStep(false);onPaymentVerified?.();return;}setPaymentEvidenceId('');const pending=receipts.find((item:any)=>item?.review_status==='pending'&&!item?.application_id);if(pending){setPaymentReviewStatus('pending');}else setPaymentReviewStatus('');setPaymentStep(true);}).catch(error=>{if(active){setPaymentVerified(false);setPaymentStep(true);console.warn('Previous application payment status could not be loaded:',error);}});return()=>{active=false;};},[currentUser?.id,draftRestored]);
 useEffect(()=>{if(!currentUser)return;const b=currentUser.biodata;setGuardianName(v=>v||b.guardianName||'');setGuardianPhone(v=>v||b.guardianPhone||'');setGuardianRelationship(v=>v||b.guardianRelationship||'');setGuardianAddress(v=>v||b.guardianAddress||'');setEmergencyContactName(v=>v||b.guardianName||'');setEmergencyContactPhone(v=>v||b.guardianPhone||'');let hasSavedDraft=false;try{const activeId=window.sessionStorage.getItem('upec_active_application_draft');hasSavedDraft=Boolean(activeId&&window.localStorage.getItem(`upec_application_draft:${currentUser.id}:${activeId}`));}catch{}if(!hasSavedDraft){setHasGraduatedSecondary(Boolean(b.previousSchool));setCurrentSchool(v=>v||b.previousSchool||'');setEducationHistory(rows=>rows.length===1&&!rows[0].school&&b.previousSchool?[{school:b.previousSchool,qualification:'',completionYear:''}]:rows);}},[currentUser]);
 useEffect(()=>{const token=getStudentToken();if(!token){setApplicationFeeLoading(false);setApplicationFeeError('Sign in to view the current application fee.');return;}const controller=new AbortController();void fetch((import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/student/application-payment/fee',{headers:{Authorization:'Bearer '+token},signal:controller.signal})
   .then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'The current application fee could not be loaded.');return data;})
   .then(data=>{if(!controller.signal.aborted)setApplicationFee(data.fee||null);})
   .catch(error=>{if(!controller.signal.aborted)setApplicationFeeError(error instanceof Error?error.message:'The current application fee could not be loaded.');})
   .finally(()=>{if(!controller.signal.aborted)setApplicationFeeLoading(false);});
  return()=>controller.abort();
 },[currentUser?.id]);
 // Restore the exact in-progress wizard, including the last step, after reload or modal close.
 useEffect(()=>{
  if(!currentUser?.id||typeof window==='undefined')return;
  const activeId=window.sessionStorage.getItem('upec_active_application_draft');
  if(!activeId){setDraftRestored(true);return;}
  const key=`upec_application_draft:${currentUser.id}:${activeId}`;
  try{
   const raw=window.localStorage.getItem(key);
   if(raw){
    const d=JSON.parse(raw);
    if(d&&typeof d==='object'){
     if(typeof d.programme==='string')setProgramme(d.programme);
     if(typeof d.session==='string')setSession(d.session);
     if(typeof d.coachingMode==='string')setCoachingMode(d.coachingMode);
     for(const [field,setter] of [
      ['guardianName',setGuardianName],['guardianPhone',setGuardianPhone],['guardianRelationship',setGuardianRelationship],
      ['guardianOccupation',setGuardianOccupation],['guardianWorkplace',setGuardianWorkplace],['guardianEmail',setGuardianEmail],
      ['guardianAlternatePhone',setGuardianAlternatePhone],['guardianAddress',setGuardianAddress],
      ['emergencyRelationship',setEmergencyRelationship],['emergencyAlternatePhone',setEmergencyAlternatePhone],
      ['emergencyWorkplace',setEmergencyWorkplace],['emergencyAddress',setEmergencyAddress],
      ['emergencyContactName',setEmergencyContactName],['emergencyContactPhone',setEmergencyContactPhone],
      ['sponsorName',setSponsorName],['sponsorPhone',setSponsorPhone],['currentSchool',setCurrentSchool],
      ['currentClass',setCurrentClass],['currentSchoolAddress',setCurrentSchoolAddress],['duration',setDuration],
      ['utmeDepartment',setUtmeDepartment],['ssceDepartment',setSsceDepartment],['ijmbDepartment',setIjmbDepartment],['guardianSignature',setGuardianSignature],
      ['guardianSignatureDate',setGuardianSignatureDate],['applicantSignature',setApplicantSignature],
      ['applicantSignatureDate',setApplicantSignatureDate],['hostelInterest',setHostelInterest]
     ] as Array<[string,(value:any)=>void]>){if(typeof d[field]==='string')setter(d[field]);}
     if(typeof d.hasGraduatedSecondary==='boolean')setHasGraduatedSecondary(d.hasGraduatedSecondary);
     if(typeof d.guardianConsent==='boolean')setGuardianConsent(d.guardianConsent);
     if(Array.isArray(d.declarationChecks))setDeclarationChecks(d.declarationChecks.slice(0,5).map(Boolean));
     if(Array.isArray(d.educationHistory)&&d.educationHistory.length)setEducationHistory(d.educationHistory);
     if(Array.isArray(d.universityPreferences)&&d.universityPreferences.length)setUniversityPreferences(d.universityPreferences);
     if(Array.isArray(d.selectedSubjects)){setSelectedSubjects(d.selectedSubjects);restoredSubjectChoices.current=true;}
     if(typeof d.paymentEvidenceId==='string')setPaymentEvidenceId(d.paymentEvidenceId);
     if(typeof d.reviewing==='boolean')setReviewing(d.reviewing);
     setPaymentStep(true); // Never trust a locally saved step to unlock the application.
     if(typeof d.savedAt==='string')setDraftSavedAt(d.savedAt);
    }
   }
  }catch(error){console.warn('Saved application draft could not be restored:',error);}
  finally{setDraftRestored(true);}
 },[currentUser?.id]);
 // Persist on every field/state change, not only when Next or Submit is clicked.
 useEffect(()=>{
  if(!draftRestored||!currentUser?.id||typeof window==='undefined')return;
  const activeId=window.sessionStorage.getItem('upec_active_application_draft');
  if(!activeId)return;
  const savedAt=new Date().toISOString();
  const payload={
   programme,session,coachingMode,guardianName,guardianPhone,guardianRelationship,guardianOccupation,guardianWorkplace,
   guardianEmail,guardianAlternatePhone,guardianAddress,emergencyRelationship,emergencyAlternatePhone,emergencyWorkplace,
   emergencyAddress,emergencyContactName,emergencyContactPhone,sponsorName,sponsorPhone,educationHistory,hasGraduatedSecondary,
   currentSchool,currentClass,currentSchoolAddress,duration,utmeDepartment,ssceDepartment,ijmbDepartment,guardianConsent,guardianSignature,
   guardianSignatureDate,applicantSignature,applicantSignatureDate,declarationChecks,universityPreferences,selectedSubjects,
   hostelInterest,paymentEvidenceId,reviewing,paymentStep,savedAt
  };
  try{
   window.localStorage.setItem(`upec_application_draft:${currentUser.id}:${activeId}`,JSON.stringify(payload));
   setDraftSavedAt(savedAt);
   const progressKey=`upec_application_progress:${currentUser.id}`;
   const progress=JSON.parse(window.localStorage.getItem(progressKey)||'[]');
   const entry=Array.isArray(progress)?progress.find((item:any)=>item?.id===activeId):null;
   if(entry){entry.status='not_completed';entry.updatedAt=savedAt;window.localStorage.setItem(progressKey,JSON.stringify(progress));}
   window.dispatchEvent(new Event('upec:application-progress-changed'));
  }catch(error){console.warn('Application draft could not be saved locally:',error);}
 },[draftRestored,currentUser?.id,programme,session,coachingMode,guardianName,guardianPhone,guardianRelationship,guardianOccupation,guardianWorkplace,guardianEmail,guardianAlternatePhone,guardianAddress,emergencyRelationship,emergencyAlternatePhone,emergencyWorkplace,emergencyAddress,emergencyContactName,emergencyContactPhone,sponsorName,sponsorPhone,educationHistory,hasGraduatedSecondary,currentSchool,currentClass,currentSchoolAddress,duration,utmeDepartment,ssceDepartment,ijmbDepartment,guardianConsent,guardianSignature,guardianSignatureDate,applicantSignature,applicantSignatureDate,declarationChecks,universityPreferences,selectedSubjects,hostelInterest,paymentEvidenceId,reviewing,paymentStep]);
 const uploadPaymentReceipt=async()=>{if(!paymentReceipt)return;const processing=startUpecProcessing('Securely uploading and verifying your application payment proof…');setUploadingReceipt(true);setError('');try{
 if(!['application/pdf','image/png','image/jpeg'].includes(paymentReceipt.type)||paymentReceipt.size>5242880||!paymentReceipt.size)throw Error('Choose a PDF, PNG or JPG receipt under 5 MB.');
 const token=getStudentToken();if(!token)throw Error('Sign in again.');
 const base=(import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'');
 const call=async(path:string,payload:object)=>{const response=await fetch(base+'/api/student/application-payment/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});const data=await response.json();if(!response.ok)throw Error(data.error||'Receipt upload failed.');return data;};
 const signed=await call('upload-url',{mimeType:paymentReceipt.type,sizeBytes:paymentReceipt.size});
 const transferred=await fetch(signed.signedUrl,{method:'PUT',headers:{'Content-Type':paymentReceipt.type},body:paymentReceipt});if(!transferred.ok)throw Error('Could not upload payment receipt.');
 const confirmation=await call('confirm',{path:signed.path,mimeType:paymentReceipt.type});
 if(!confirmation?.receipt?.id)throw Error('The server did not confirm the uploaded proof.');
 setPaymentEvidenceId(confirmation.receipt.id);
 notifyPortal('success','Payment proof uploaded successfully. It is pending finance verification.');
 }catch(e){const message=e instanceof Error?e.message:'Receipt upload failed.';setError(message);notifyPortal('error',message,7000);}finally{setUploadingReceipt(false);processing.end();}};
 const checkApplicationPayment=async()=>{if(!paymentEvidenceId){setError('Upload your application payment receipt first.');return;}const token=getStudentToken();if(!token){setError('Sign in again to check your payment.');return;}setBusy(true);setError('');try{const response=await fetch((import.meta.env.VITE_API_URL||'').replace(/\/$/,'')+'/api/student/application-payment/status/'+paymentEvidenceId,{headers:{Authorization:'Bearer '+token}});const data=await response.json();if(!response.ok)throw Error(data.error||'Unable to check payment status.');const status=String(data.receipt?.status||'pending');setPaymentReviewStatus(status);if(status==='verified'&&!data.receipt?.application_id){setPaymentVerified(true);setPaymentStep(false);setReviewing(false);onPaymentVerified?.();notifyPortal('success','Your application payment has been verified. The application form is now unlocked.');}else if(status==='rejected'){setPaymentVerified(false);setError('Your payment receipt was rejected. Please contact Finance or upload a corrected receipt.');}else{setPaymentVerified(false);setError('Your receipt is still awaiting Finance verification. The application form remains locked.');}}catch(e){setError(e instanceof Error?e.message:'Unable to check payment status.');}finally{setBusy(false);}};
 const validateBeforeReview=(form:HTMLFormElement)=>{const issues:string[]=[];const invalidFields=Array.from(form.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('input,select,textarea')).filter(field=>!field.disabled&&!field.checkValidity());for(const field of invalidFields){const label=field.closest('label')?.innerText.replace(/\\s+/g,' ').trim()||field.getAttribute('aria-label')||field.name||'This field';issues.push(`${label}: ${field.validationMessage||'Please complete this field.'}`);}if(!programme.trim())issues.push('Choose a programme.');if(!session.trim())issues.push('Choose or enter your preferred academic session.');if(!guardianName.trim())issues.push('Enter the parent or guardian full name.');if(!guardianSignatureMatches)issues.push('The guardian signature must match the parent / guardian name exactly.');if(!applicantFullName.trim())issues.push('Complete your applicant name in Student Biodata before signing.');if(!applicantSignatureMatches)issues.push('The applicant signature must match your registered biodata name exactly.');if(!guardianConsent)issues.push('Confirm parent / guardian consent.');if(!guardianSignatureDate||!applicantSignatureDate)issues.push('Enter both declaration dates.');if(!declarationChecks.every(Boolean))issues.push('Acknowledge every declaration before continuing.');if(!hostelInterest)issues.push('Indicate whether you are interested in hostel accommodation.');if(hasGraduatedSecondary&&(!educationHistory.length||educationHistory.some(row=>!row.school.trim()||!row.qualification.trim())))issues.push('Complete the school and qualification details in your education history.');const subjectCount=selectedSubjects.filter(Boolean).length;if(applicationCategory==='UTME'&&subjectCount>0&&subjectCount!==4)issues.push('If selecting UTME subjects now, select all four including Use of English. You may leave them blank and add them later.');if(issues.length){const uniqueIssues=Array.from(new Set(issues));setValidationIssues(uniqueIssues);const message=uniqueIssues[0];setError(message);notifyPortal('warning',`${uniqueIssues.length} item(s) need attention. Review the highlighted checklist in the form.`,7000);return false;}setValidationIssues([]);setError('');return true;};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();if(!reviewing){const form=e.currentTarget as HTMLFormElement;if(!validateBeforeReview(form))return;setReviewing(true);setError('');return;}if(!paymentVerified){setError('Your application payment must be verified before you can submit.');setPaymentStep(true);setReviewing(false);return;}const processing=startUpecProcessing('Submitting your programme application and preparing your admissions record…');setBusy(true);setError('');
 try{const token=getStudentToken();if(!token)throw Error('Sign in to continue.');
 const formData={programmeCategory:programme.trim(),applicationCategory,preferredSession:session.trim(),duration,currentSchool,currentClass,currentSchoolAddress,hasGraduatedSecondary,utmeDepartment,ssceDepartment,ijmbDepartment,coachingMode,guardianName,guardianPhone,guardianRelationship,guardianOccupation,guardianWorkplace,guardianEmail,guardianAlternatePhone,guardianAddress,emergencyContactName,emergencyContactPhone,emergencyRelationship,emergencyAlternatePhone,emergencyWorkplace,emergencyAddress,sponsorName,sponsorPhone,hostelInterest,educationHistory:hasGraduatedSecondary?educationHistory:[],guardianConsent,guardianSignature,guardianSignatureDate,applicantSignature,applicantSignatureDate,declarationChecks,selectedSubjects:selectedSubjects.filter(Boolean),declarationAccepted};
 const response=await fetch((import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/student/applications',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({formData,paymentEvidenceId})});
 const json=await response.json();if(!response.ok)throw Error(json.error||'Unable to submit application');setReference(json.application.reference_number);
 try {
  const draftKey=`upec_application_progress:${currentUser?.id||''}`;
  const activeId=window.sessionStorage.getItem('upec_active_application_draft');
  const progress=JSON.parse(window.localStorage.getItem(draftKey)||'[]') as Array<{id:string;status:'not_completed'|'completed';reference?:string;startedAt:string}>;
  const index=progress.findIndex(item=>item.id===activeId);
  if(index>=0)progress[index]={...progress[index],status:'completed',reference:json.application.reference_number};
  else progress.push({id:json.application.id||json.application.reference_number,status:'completed',reference:json.application.reference_number,startedAt:new Date().toISOString()});
  window.localStorage.setItem(draftKey,JSON.stringify(progress));
  window.sessionStorage.removeItem('upec_active_application_draft');
  window.dispatchEvent(new Event('upec:application-progress-changed'));
 } catch { /* Server application remains submitted even if local progress display cannot update. */ }
 if(json.warning)notifyPortal('warning',json.warning,10000);window.sessionStorage.removeItem('upec_selected_programme');window.dispatchEvent(new Event('upec:application-submitted'));await refreshStudent();notifyPortal('success','Application submitted successfully. Reference: '+json.application.reference_number,8000);
 }catch(e){const message=e instanceof Error?e.message:'Submission failed';setError(message);notifyPortal('error',message,7000);}finally{setBusy(false);processing.end();}};

 return programme==='EXTRAMURAL' ? <section className="space-y-4"><div className="flex items-center justify-between gap-3"><div><h2 className="text-xl font-bold text-[#111A43]">Extramural Lessons</h2><p className="mt-1 text-sm text-slate-600">This is a separate service enrolment, not an admission application.</p></div><button type="button" onClick={()=>setProgramme('')} className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-[#111A43]">Back to programme types</button></div><AdditionalServices/></section> : <section className="upec-application-form space-y-4 sm:space-y-5 rounded-2xl sm:rounded-[26px] border border-[#dce4ef] bg-white p-3 sm:p-6 lg:p-7 shadow-[0_15px_40px_rgba(17,26,67,.07)]" aria-labelledby="application-form-title"><div><span className="upec-application-form__eyebrow">UNIVERSITY PATHWAY · ADMISSIONS</span><h2 id="application-form-title" className="mt-2 font-serif text-2xl font-bold text-[#111A43]">Programme Application</h2><p className="mt-1 text-sm text-slate-600">Your application form is unlocked because your application fee has been verified.</p><p className="mt-2 text-xs font-medium text-emerald-700" role="status">{!draftRestored?'Restoring your saved application…':draftSavedAt?'Draft saved automatically':'Your application draft is being saved as you type.'}</p>{selectedJourney&&!reference&&<p role="status" className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-[#111A43]">You came from: <strong>{selectedJourney}</strong>. Confirm the exact approved programme below before continuing.</p>}</div>
 {reference?<p className="rounded-xl bg-emerald-50 p-4 text-emerald-900" role="status">Application submitted. Reference: <strong>{reference}</strong>. Your programme registration number will be issued only if admission is approved.</p>:reviewing?<form className="upec-application-form__review grid gap-5" onSubmit={submit}><div className="rounded-2xl bg-[#111A43] p-5 text-white"><p className="text-xs font-bold uppercase tracking-wider text-[#d5a75b]">Final step</p><h3 className="mt-2 text-xl font-bold">Review Your Application</h3><p className="mt-2 text-sm text-slate-200">Check the information below carefully. Your form was unlocked after Finance verified your application fee.</p></div><dl className="grid gap-3 rounded-xl border border-slate-200 p-5 text-sm">{[
 ['Programme',programmes.find(x=>x.code===programme)?.name||programme],['Academic session',session],['Coaching mode',coachingMode==='online'?'Online':'Physical (in person)'],['Payment receipt',paymentVerified?'Verified by Finance':'Verification required'],['Guardian',guardianName+' · '+guardianPhone],['Emergency contact',emergencyContactName+' · '+emergencyContactPhone],['Financial sponsor',sponsorName+' · '+sponsorPhone],['Previous schools',educationHistory.map(x=>x.school+' ('+x.qualification+')').join('; ')],['Subjects',selectedSubjects.filter(Boolean).map(x=>availableSubjects.find(y=>y.code===x)?.name||x).join(', ')||'Deferred (IJMB/WAEC only)'],['Accommodation',hostelInterest==='yes'?'Interested — subject to availability':'Not requested']
 ].map(([key,value])=><div key={key} className="grid gap-1 border-b border-slate-100 pb-2 sm:grid-cols-3"><dt className="font-semibold text-[#111A43]">{key}</dt><dd className="sm:col-span-2">{value}</dd></div>)}</dl><p className="text-sm text-slate-700">By confirming, you declare that the information is accurate. The current UPEC Students’ Code of Conduct must also be acknowledged in your Student Portal before submission.</p>{error&&<p role="alert" className="text-red-700">{error}</p>}<div className="flex flex-wrap gap-3"><button type="button" onClick={()=>setReviewing(false)} disabled={busy} className="rounded-xl border border-[#111A43] px-5 py-3 font-semibold text-[#111A43]">Back to Edit</button><button type="submit" disabled={busy||!declarationAccepted} className="rounded-xl bg-[#c62839] px-5 py-3 font-bold text-white disabled:opacity-50">{'Submit Programme Application'}</button></div></form>:<form className="upec-application-form__fields grid gap-5" onSubmit={submit}>
 <label>Programme<select className="mt-1 w-full rounded-lg border p-3" required value={programme} disabled={Boolean(selectedProgrammeCode)||programmesLoading} onChange={e=>{const next=e.target.value;if(next!==programme){setSession('');setDuration('');setUtmeDepartment('');setSsceDepartment('');setIjmbDepartment('');setSelectedSubjects(['']);restoredSubjectChoices.current=false;}setProgramme(next);}}><option value="">{programmesLoading?"Loading programmes…":programmesError?"Programme options unavailable":"Choose a programme type"}</option>{programmes.map(p=><option key={p.code} value={p.code}>{p.name}</option>)}<option value="EXTRAMURAL">Extramural Lessons</option></select>{programmesError&&<div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-red-700" role="alert"><span>{programmesError}</span><button type="button" onClick={()=>setProgrammeLoadAttempt(value=>value+1)} className="font-bold underline underline-offset-2">Retry</button></div>}</label>
 {applicationCategory==='UTME'||applicationCategory==='SSCE'?<label>Preferred lecture session<select className="mt-1 w-full rounded-lg border p-3" required value={session} onChange={e=>setSession(e.target.value)}><option value="">Choose preferred session</option><option value="Regular Programme (8:00 am - 6:00 pm)">Regular Programme (8:00 am - 6:00 pm)</option><option value="After-School Programme (4:00 pm - 6:00 pm)">After-School Programme (4:00 pm - 6:00 pm)</option><option value="Either Sessions">Either Sessions</option></select></label>:<label>Academic session<input required className="mt-1 w-full rounded-lg border p-3" maxLength={50} placeholder="e.g. 2026/2027" value={session} onChange={e=>setSession(e.target.value)}/></label>}
 <div className="grid gap-4 sm:grid-cols-2"><label>Current school attending<input required={!hasGraduatedSecondary} className="mt-1 w-full rounded-lg border p-3" value={currentSchool} onChange={e=>setCurrentSchool(e.target.value)}/></label><label>Current class<input className="mt-1 w-full rounded-lg border p-3" value={currentClass} onChange={e=>setCurrentClass(e.target.value)}/></label><label className="sm:col-span-2">Current school address<input className="mt-1 w-full rounded-lg border p-3" value={currentSchoolAddress} onChange={e=>setCurrentSchoolAddress(e.target.value)}/></label></div>
 {applicationCategory==='UTME'&&<label>UTME duration<select className="mt-1 w-full rounded-lg border p-3" required value={duration} onChange={e=>setDuration(e.target.value)}><option value="">Choose duration</option>{['1 MONTH','2 MONTHS','3 MONTHS','4 MONTHS'].map(x=><option key={x}>{x}</option>)}</select></label>}
 {applicationCategory==='SSCE'&&<><label>SSCE department<select className="mt-1 w-full rounded-lg border p-3" required value={ssceDepartment} onChange={e=>setSsceDepartment(e.target.value)}><option value="">Choose department</option><option value="Science">Science</option><option value="Social Science">Social Science</option><option value="Arts">Arts</option></select></label><label>SSCE duration<select className="mt-1 w-full rounded-lg border p-3" required value={duration} onChange={e=>setDuration(e.target.value)}><option value="">Choose duration</option>{['1 MONTH','3 MONTHS','6 MONTHS','1 YEAR','1 YEAR PLUS'].map(x=><option key={x}>{x}</option>)}</select></label></>}
 {applicationCategory==='UTME'&&<label>UTME department<select className="mt-1 w-full rounded-lg border p-3" required value={utmeDepartment} onChange={e=>setUtmeDepartment(e.target.value)}><option value="">Choose department</option><option value="Science">Science</option><option value="Arts">Arts</option><option value="Social Science">Social Science</option></select></label>}
 <fieldset className="rounded-xl border border-[#dce4ef] p-4"><legend className="px-1 font-bold text-[#111A43]">Preferred coaching mode</legend><div className="flex flex-wrap gap-3">{[{id:'physical',name:'Physical classes'},{id:'online',name:'Online classes'}].map(option=><label key={option.id} className={'flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold '+(coachingMode===option.id?'border-[#c62839] bg-red-50 text-[#111A43]':'border-slate-200 text-slate-700')}><input type="radio" name="coachingMode" value={option.id} checked={coachingMode===option.id} onChange={()=>setCoachingMode(option.id as 'physical'|'online')}/>{option.name}</label>)}</div><p className="mt-2 text-xs text-slate-500">Availability depends on the programme and the centre's approved arrangements.</p></fieldset>

 <div className="grid gap-4 sm:grid-cols-2"><label>Parent/guardian relationship<select className="mt-1 w-full rounded-lg border p-3" value={guardianRelationship} onChange={e=>setGuardianRelationship(e.target.value)}><option value="">Choose relationship</option>{['Father','Mother','Step-Father','Step-Mother','Uncle','Aunt','Foster Parents','Legal Guardian','Others'].map(x=><option key={x}>{x}</option>)}</select></label><label>Parent/guardian full name<input className="mt-1 w-full rounded-lg border p-3" required minLength={2} maxLength={200} value={guardianName} onChange={e=>setGuardianName(e.target.value)}/></label><label>Parent/guardian phone<input className="mt-1 w-full rounded-lg border p-3" required value={guardianPhone} onChange={e=>setGuardianPhone(e.target.value)}/></label><label>Alternative phone<input className="mt-1 w-full rounded-lg border p-3" value={guardianAlternatePhone} onChange={e=>setGuardianAlternatePhone(e.target.value)}/></label><label>Occupation<input className="mt-1 w-full rounded-lg border p-3" value={guardianOccupation} onChange={e=>setGuardianOccupation(e.target.value)}/></label><label>Place of work<input className="mt-1 w-full rounded-lg border p-3" value={guardianWorkplace} onChange={e=>setGuardianWorkplace(e.target.value)}/></label><label>Email address<input type="email" className="mt-1 w-full rounded-lg border p-3" value={guardianEmail} onChange={e=>setGuardianEmail(e.target.value)}/></label><label className="sm:col-span-2">Current home address<textarea className="mt-1 w-full rounded-lg border p-3" rows={2} value={guardianAddress} onChange={e=>setGuardianAddress(e.target.value)}/></label>
 <label>Emergency contact full name<input className="mt-1 w-full rounded-lg border p-3" required minLength={2} maxLength={200} value={emergencyContactName} onChange={e=>setEmergencyContactName(e.target.value)}/></label><label>Emergency contact phone<input className="mt-1 w-full rounded-lg border p-3" required value={emergencyContactPhone} onChange={e=>setEmergencyContactPhone(e.target.value)}/></label><label>Relationship<input className="mt-1 w-full rounded-lg border p-3" value={emergencyRelationship} onChange={e=>setEmergencyRelationship(e.target.value)}/></label><label>Alternative phone<input className="mt-1 w-full rounded-lg border p-3" value={emergencyAlternatePhone} onChange={e=>setEmergencyAlternatePhone(e.target.value)}/></label><label>Place of work<input className="mt-1 w-full rounded-lg border p-3" value={emergencyWorkplace} onChange={e=>setEmergencyWorkplace(e.target.value)}/></label><label className="sm:col-span-2">Current home address<textarea className="mt-1 w-full rounded-lg border p-3" rows={2} value={emergencyAddress} onChange={e=>setEmergencyAddress(e.target.value)}/></label>
 <label>Financial sponsor full name<input className="mt-1 w-full rounded-lg border p-3" required minLength={2} maxLength={200} value={sponsorName} onChange={e=>setSponsorName(e.target.value)}/></label><label>Sponsor phone<input className="mt-1 w-full rounded-lg border p-3" required value={sponsorPhone} onChange={e=>setSponsorPhone(e.target.value)}/></label>
 </div><fieldset className="grid gap-3 rounded-xl border p-4"><legend className="font-bold text-[#111A43]">Education history</legend><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={hasGraduatedSecondary} onChange={e=>setHasGraduatedSecondary(e.target.checked)}/> I have graduated from secondary school.</label>{hasGraduatedSecondary&&<>{educationHistory.map((row,index)=><div key={index} className="rounded-xl border border-slate-200 p-3"><div className="mb-3 flex items-center justify-between gap-3"><span className="text-xs font-bold text-[#111A43]">School {index+1}</span>{educationHistory.length>1&&<button type="button" onClick={()=>setEducationHistory(old=>old.filter((_,i)=>i!==index))} className="rounded-lg px-3 py-1.5 text-xs font-bold text-[#c62839] hover:bg-red-50">Remove</button>}</div><div className="grid gap-3 sm:grid-cols-3"><label>School<input required className="mt-1 w-full rounded-lg border p-3" value={row.school} onChange={e=>setEducationHistory(old=>old.map((x,i)=>i===index?{...x,school:e.target.value}:x))}/></label><label>Qualification<input required className="mt-1 w-full rounded-lg border p-3" value={row.qualification} onChange={e=>setEducationHistory(old=>old.map((x,i)=>i===index?{...x,qualification:e.target.value}:x))}/></label><label>Completion year<input className="mt-1 w-full rounded-lg border p-3" inputMode="numeric" pattern="[0-9]{4}" value={row.completionYear} onChange={e=>setEducationHistory(old=>old.map((x,i)=>i===index?{...x,completionYear:e.target.value}:x))}/></label></div></div>)}<button type="button" disabled={educationHistory.length>=8} onClick={()=>setEducationHistory(old=>[...old,{school:'',qualification:'',completionYear:''}])} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Add another school</button></>}</fieldset>

 {programme&&programme!=='EXTRAMURAL'&&<fieldset className="grid gap-3 rounded-xl border p-4"><legend className="font-bold text-[#111A43]">{applicationCategory==='UTME'?'JAMB subject choices (optional for now)':applicationCategory==='SSCE'?'O’Level subject choices (optional)':programme.toUpperCase()==='IJMB'?'IJMB subject choices (optional)':applicationCategory==='JSSCE'?'JSSCE subject choices (optional)':'Subject choices (optional)'}</legend><p className="text-sm text-slate-600">You can skip subject selection now. Your subjects can be added or updated later through your student portal.</p>{subjectsLoading?<p role="status" className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">Loading approved subject options…</p>:availableSubjects.length===0?<p className="text-sm text-slate-500">{subjectsError||"No subject options are currently available. You can add your subjects later."}</p>:<>{selectedSubjects.map((value,index)=><div key={index} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2"><label className="min-w-0 flex-1">Subject {index+1}<select className="mt-1 w-full rounded-lg border p-3" value={value} onChange={e=>setSelectedSubjects(old=>old.map((x,i)=>i===index?e.target.value:x))}><option value="">Select approved subject</option>{availableSubjects.filter(x=>!selectedSubjects.some((selected,selectedIndex)=>selectedIndex!==index&&selected===x.code)||x.code===value).map(x=><option key={x.code} value={x.code}>{x.name}</option>)}</select></label><button type="button" aria-label={"Remove subject "+(index+1)} onClick={()=>setSelectedSubjects(old=>old.length<=1?['']:old.filter((_,i)=>i!==index))} className="mb-1 shrink-0 rounded-lg border border-red-200 px-3 py-3 text-xs font-bold text-[#c62839] hover:bg-red-50">Remove</button></div>)}<button type="button" disabled={subjectsLoading||selectedSubjects.length>=(applicationCategory==='UTME'?4:8)||availableSubjects.length===0} onClick={()=>setSelectedSubjects(old=>[...old,''])} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#111A43]/20 bg-[#f8faff] px-4 py-3 text-sm font-bold text-[#111A43] hover:border-[#C62839] hover:bg-rose-50 sm:w-auto">+ Add another subject</button>{applicationCategory==='UTME'&&<p className="text-xs text-slate-500">If you choose to add JAMB subjects now, complete all four including compulsory English Language. You may also leave them for later.</p>}</>}</fieldset>}
 {programme.toUpperCase()==='IJMB'&&<label className="block">IJMB department<select className="mt-1 w-full rounded-lg border p-3" required value={ijmbDepartment} onChange={e=>setIjmbDepartment(e.target.value)}><option value="">Choose your IJMB department</option><option value="Science">Science</option><option value="Arts">Arts</option><option value="Commercial">Commercial</option></select><span className="mt-1 block text-xs text-slate-500">Choose your study department. You can select or update your subjects later.</span></label>}
 <label>Interested in hostel accommodation?<select className="mt-1 w-full rounded-lg border p-3" required value={hostelInterest} onChange={e=>setHostelInterest(e.target.value)}><option value="">Select an option</option><option value="yes">Yes</option><option value="no">No</option></select></label>
 <p className="text-sm text-slate-600">Accommodation requests are expressions of interest, not confirmed room reservations.</p>
 
 <fieldset className="grid gap-3 rounded-xl border p-4"><legend className="font-bold text-[#111A43]">Parent / guardian consent</legend><p className="text-sm text-slate-600">I give consent for the applicant to undertake the selected programme and agree to the centre's policies, procedures and applicable fees.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={guardianConsent} onChange={e=>setGuardianConsent(e.target.checked)}/> Parent / guardian consent is confirmed.</label><div className="grid gap-3 sm:grid-cols-2"><label>Guardian signature — type <strong>{guardianName.trim()||'the parent / guardian name above'}</strong><input required aria-invalid={Boolean(guardianSignature.trim())&&!guardianSignatureMatches} aria-describedby="guardian-signature-feedback" className={'mt-1 w-full rounded-lg border p-3 '+(guardianSignatureMatches?'border-emerald-500 bg-emerald-50':guardianSignature.trim()?'border-red-500 bg-red-50':'')} value={guardianSignature} onChange={e=>setGuardianSignature(e.target.value)}/><span id="guardian-signature-feedback" className={'mt-1 flex items-center gap-1 text-xs '+(guardianSignatureMatches?'text-emerald-700':guardianSignature.trim()?'text-red-700':'text-slate-500')}>{guardianSignatureMatches?'✓ Guardian name matches':guardianSignature.trim()?'Guardian signature does not match the parent / guardian name above.':'Type the parent / guardian name exactly as entered above.'}</span></label><label>Consent date<input type="date" className="mt-1 w-full rounded-lg border p-3" value={guardianSignatureDate} onChange={e=>setGuardianSignatureDate(e.target.value)}/></label></div></fieldset>
 <fieldset className="grid gap-3 rounded-xl border p-4"><legend className="font-bold text-[#111A43]">Applicant declaration</legend>{['I declare that the information provided is true and correct to the best of my knowledge.','I understand that false or incomplete information may lead to refusal or cancellation of enrolment.','I have read and agree to the centre’s terms, conditions and fee schedule.','I understand that programme fees must be paid as they become due.','I acknowledge that documents submitted become the property of the centre and will not be returned.'].map((label,index)=><label key={index} className="flex items-start gap-2 text-sm"><input className="mt-1" type="checkbox" checked={declarationChecks[index]} onChange={e=>setDeclarationChecks(old=>old.map((v,i)=>i===index?e.target.checked:v))}/>{label}</label>)}<div className="grid gap-3 sm:grid-cols-2"><label>Applicant signature — type <strong>{applicantFullName||'your registered biodata name'}</strong><input required aria-invalid={Boolean(applicantSignature.trim())&&!applicantSignatureMatches} aria-describedby="applicant-signature-feedback" className={'mt-1 w-full rounded-lg border p-3 '+(applicantSignatureMatches?'border-emerald-500 bg-emerald-50':applicantSignature.trim()?'border-red-500 bg-red-50':'')} value={applicantSignature} onChange={e=>setApplicantSignature(e.target.value)}/><span id="applicant-signature-feedback" className={'mt-1 flex items-center gap-1 text-xs '+(applicantSignatureMatches?'text-emerald-700':applicantSignature.trim()?'text-red-700':'text-slate-500')}>{applicantSignatureMatches?'✓ Applicant name matches your biodata':applicantSignature.trim()?'Applicant signature does not match your registered biodata name.':'Type your registered name exactly as shown above.'}</span></label><label>Declaration date<input required type="date" className="mt-1 w-full rounded-lg border p-3" value={applicantSignatureDate} onChange={e=>setApplicantSignatureDate(e.target.value)}/></label></div></fieldset>
 {(validationIssues.length>0||error)&&<div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert"><p className="font-bold">Please correct these items before reviewing your application.</p><ul className="mt-2 list-disc space-y-1 pl-5">{(validationIssues.length?validationIssues:[error]).filter(Boolean).map((issue,index)=><li key={index}>{issue}</li>)}</ul></div>}<button disabled={busy||!guardianConsent||!guardianSignature.trim()||!guardianSignatureDate||!declarationChecks.every(Boolean)||!applicantSignature.trim()||!applicantSignatureDate} type="submit" className="rounded-xl bg-[#C62839] px-5 py-3 font-bold text-white disabled:opacity-50">Review Application Details</button></form>}</section>;
}
