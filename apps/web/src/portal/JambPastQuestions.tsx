import React,{useEffect,useState} from 'react';
import {getStudentToken} from '../context/AuthContext';
import {upecAuthApi} from '../lib/upecAuthApi';

type RawQuestion={id:string;text?:string;questionHtml?:string;options?:Record<string,string>;correctAnswer?:string;year?:number};
// Match the UPEC backend allowlist. Each subject/year still depends on actual provider availability.
const subjects=[
 ['english','Use of English'],['mathematics','Mathematics'],['physics','Physics'],
 ['chemistry','Chemistry'],['biology','Biology'],['government','Government'],
 ['economics','Economics'],['literature-in-english','Literature in English'],
 ['commerce','Commerce'],['accounting','Principles of Accounts'],
 ['geography','Geography'],['history','History'],
 ['crs','Christian Religious Studies'],['irs','Islamic Religious Studies'],
 ['agricultural-science','Agricultural Science']
] as const;
const plain=(text:string)=>text.replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').trim();
function formatRequirementLines(value:any,kind:'olevel'|'direct'):string[]{
 if(!value||typeof value!=='object')return [];
 const lines:string[]=[];
 const required=Array.isArray(value.requiredSubjects)?value.requiredSubjects.filter((item:any)=>typeof item==='string'&&item.trim()):[];
 if(required.length)lines.push(kind==='olevel'?'Credit passes are required in: '+required.join(', '):'Required subjects include: '+required.join(', '));
 const groups=Array.isArray(value.subjectGroups)?value.subjectGroups:[];
 for(const group of groups){if(group&&Array.isArray(group.subjects)&&group.subjects.length)lines.push('Choose '+group.choose+' from '+group.subjects.join(', ')+(group.name?' ('+group.name+')':''));}
 const accepted=Array.isArray(value.acceptedQualifications)?value.acceptedQualifications.filter((item:any)=>typeof item==='string'&&item.trim()):[];
 if(accepted.length)lines.push('Accepted qualifications: '+accepted.join(', '));
 return lines;
}

export default function JambPastQuestions(){
 const [subject,setSubject]=useState('mathematics');
 const [year,setYear]=useState(2026);
 const [questions,setQuestions]=useState<RawQuestion[]>([]);
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const [revealed,setRevealed]=useState<Record<string,boolean>>({});
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [loaded,setLoaded]=useState(false);
 const [nextCursor,setNextCursor]=useState<string|null>(null);
 const [availableYears,setAvailableYears]=useState<number[]>([]);
 const [catalogueWarning,setCatalogueWarning]=useState('');
 const [eligibilityInstitution,setEligibilityInstitution]=useState('');
 const [eligibilityProgramme,setEligibilityProgramme]=useState('');
 const [eligibilityInstitutionSearch,setEligibilityInstitutionSearch]=useState('');
 const [eligibilityProgrammeSearch,setEligibilityProgrammeSearch]=useState('');
 const [eligibilityYear,setEligibilityYear]=useState(2026);
 const [eligibilityInstitutions,setEligibilityInstitutions]=useState<any[]>([]);
 const [eligibilityInstitutionPage,setEligibilityInstitutionPage]=useState(1);
 const [eligibilityInstitutionLastPage,setEligibilityInstitutionLastPage]=useState(1);
 const [eligibilityInstitutionSearchLoading,setEligibilityInstitutionSearchLoading]=useState(false);
 const [eligibilityProgrammePage,setEligibilityProgrammePage]=useState(1);
 const [eligibilityProgrammeLastPage,setEligibilityProgrammeLastPage]=useState(1);
 const [eligibilityProgrammes,setEligibilityProgrammes]=useState<any[]>([]);
 const [eligibilityResult,setEligibilityResult]=useState<any|null>(null);
 const [eligibilityLoading,setEligibilityLoading]=useState(false);
 const [eligibilityDirectoryLoading,setEligibilityDirectoryLoading]=useState(false);
 const [eligibilityError,setEligibilityError]=useState('');
 const [eligibilityChecked,setEligibilityChecked]=useState(false);
 const [eligibilityLiveSource,setEligibilityLiveSource]=useState(false);
 const [eligibilityLiveInstitution,setEligibilityLiveInstitution]=useState<any|null>(null);
 useEffect(()=>{let current=true;const token=getStudentToken();if(!token)return;const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');fetch(base+'/api/student/practice/utme/subjects/'+encodeURIComponent(subject)+'/years',{headers:{Authorization:'Bearer '+token}}).then(async r=>{if(!r.ok)throw Error('Provider year catalogue unavailable');return r.json()}).then(result=>{if(!current)return;const years=(Array.isArray(result.years)?result.years:[]).map((row:any)=>{if(typeof row==='number'||typeof row==='string')return Number(row);if(row&&typeof row==='object'&&(row.examTypes?.includes('jamb')||Number(row.breakdown?.jamb)>0))return Number(row.year);return Number.NaN;}).filter((value:number)=>Number.isInteger(value)&&value>=1990&&value<=2030).sort((a:number,b:number)=>b-a);const supported=[...new Set([2026,...years])].sort((a,b)=>b-a);setAvailableYears(supported);if(supported.length)setYear(current=>supported.includes(current)?current:supported[0]);setCatalogueWarning(years.length?'2026 is included as the latest examination year. If questions are not yet available for a selected year, try an earlier year.':'Question availability for 2026 has not yet been confirmed. You can still check the year, or choose an earlier available year.');}).catch(()=>{if(current){setAvailableYears([]);setCatalogueWarning('Unable to check provider year coverage. Availability is not confirmed.');}});return()=>{current=false;};},[subject]);
 const loadEligibilityDirectory=async(year:number,institutionId='',query='',page=1)=>{
  const token=getStudentToken();if(!token)throw Error('Sign in again to check JAMB eligibility.');
  const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
  if(!institutionId){
   const liveParams=new URLSearchParams({page:String(page)});if(query.trim())liveParams.set('query',query.trim()); 
   const liveResponse=await fetch(base+'/api/student/admissions/jamb/live-institutions?'+liveParams.toString(),{headers:{Authorization:'Bearer '+token}});
   if(liveResponse.ok){const live=await liveResponse.json();setEligibilityLiveSource(true);return {institutions:(live.data||[]).map((row:any)=>({id:row.id,institution_name:row.name,institution_type:row.institutionType===4?'university':row.institutionType===2?'polytechnic':'college_of_education',state_name:row.state,ownership_type:row.ownership,identity_source:'jamb_ibass',jamb_listing_verified:true,official_source_reference:row.sourceReference,official_website:null,live:true})),programmes:[],pagination:live.pagination,live:true};}
   if(liveResponse.status!==503){const liveError=await liveResponse.json().catch(()=>({}));throw Error(liveError.error||'Unable to search the JAMB institution directory.');}
   setEligibilityLiveSource(false);
  }
  if(institutionId&&eligibilityLiveSource){
   const liveParams=new URLSearchParams({institutionId,page:String(page)});if(query.trim())liveParams.set('query',query.trim());
   const liveResponse=await fetch(base+'/api/student/admissions/jamb/live-programmes?'+liveParams.toString(),{headers:{Authorization:'Bearer '+token}});
   const live=await liveResponse.json();if(!liveResponse.ok)throw Error(live.error||'Unable to load JAMB courses for this institution.');
   return {programmes:(live.data||[]).map((row:any)=>({id:row.id,name:row.name,category:row.category,programmeVerified:Boolean(row.sourceVerified),sourceReference:row.sourceReference,entryRequirementsVerified:Boolean(row.olevelRequirements||row.directEntryRequirements),olevelRequirements:row.olevelRequirements,directEntryRequirements:row.directEntryRequirements,utmeSubjectsText:row.utmeSubjects,remarks:row.remarks,live:true})),pagination:live.pagination,live:true};
  }
  const params=new URLSearchParams({year:String(year)});if(institutionId)params.set('institutionId',institutionId);
  const response=await fetch(base+'/api/student/admissions/jamb/directory?'+params.toString(),{headers:{Authorization:'Bearer '+token}});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to load the verified JAMB directory.');return result;
 };
 useEffect(()=>{let active=true;setEligibilityDirectoryLoading(true);loadEligibilityDirectory(eligibilityYear).then(result=>{if(active){setEligibilityInstitutions(Array.isArray(result.institutions)?result.institutions:[]);setEligibilityInstitutionPage(Number(result.pagination?.currentPage)||1);setEligibilityInstitutionLastPage(Number(result.pagination?.lastPage)||1);}}).catch(err=>{if(active)setEligibilityError(err instanceof Error?err.message:'Unable to load JAMB institutions.');}).finally(()=>{if(active)setEligibilityDirectoryLoading(false);});return()=>{active=false;};},[eligibilityYear]);
 useEffect(()=>{if(!eligibilityLiveSource)return;let active=true;const timer=window.setTimeout(async()=>{setEligibilityInstitutionSearchLoading(true);try{const result=await loadEligibilityDirectory(eligibilityYear,'',eligibilityInstitutionSearch,1);if(active){setEligibilityInstitutions(Array.isArray(result.institutions)?result.institutions:[]);setEligibilityInstitutionPage(Number(result.pagination?.currentPage)||1);setEligibilityInstitutionLastPage(Number(result.pagination?.lastPage)||1);setEligibilityInstitution('');setEligibilityProgrammes([]);setEligibilityProgramme('');setEligibilityResult(null);setEligibilityChecked(false);}}catch(err){if(active)setEligibilityError(err instanceof Error?err.message:'Unable to search the JAMB directory.');}finally{if(active)setEligibilityInstitutionSearchLoading(false);}},350);return()=>{active=false;window.clearTimeout(timer);};},[eligibilityInstitutionSearch,eligibilityLiveSource,eligibilityYear]);
 useEffect(()=>{if(!eligibilityLiveSource||!eligibilityInstitution||!eligibilityProgrammeSearch.trim())return;let active=true;const timer=window.setTimeout(async()=>{setEligibilityDirectoryLoading(true);try{const result=await loadEligibilityDirectory(eligibilityYear,eligibilityInstitution,eligibilityProgrammeSearch,1);if(active){setEligibilityProgrammes(Array.isArray(result.programmes)?result.programmes:[]);setEligibilityProgrammePage(Number(result.pagination?.currentPage)||1);setEligibilityProgrammeLastPage(Number(result.pagination?.lastPage)||1);setEligibilityProgramme('');setEligibilityResult(null);setEligibilityChecked(false);}}catch(err){if(active)setEligibilityError(err instanceof Error?err.message:'Unable to search this institution’s courses.');}finally{if(active)setEligibilityDirectoryLoading(false);}},350);return()=>{active=false;window.clearTimeout(timer);};},[eligibilityProgrammeSearch,eligibilityInstitution,eligibilityLiveSource,eligibilityYear]);
 const loadMoreInstitutions=async()=>{const next=eligibilityInstitutionPage+1;setEligibilityInstitutionSearchLoading(true);try{const result=await loadEligibilityDirectory(eligibilityYear,'',eligibilityInstitutionSearch,next);setEligibilityInstitutions(previous=>[...previous,...(result.institutions||[]).filter((row:any)=>!previous.some((item:any)=>String(item.id)===String(row.id)))]);setEligibilityInstitutionPage(Number(result.pagination?.currentPage)||next);setEligibilityInstitutionLastPage(Number(result.pagination?.lastPage)||eligibilityInstitutionLastPage);}catch(err){setEligibilityError(err instanceof Error?err.message:'Unable to load more institutions.');}finally{setEligibilityInstitutionSearchLoading(false);}};
 const loadMoreProgrammes=async()=>{if(!eligibilityInstitution)return;const next=eligibilityProgrammePage+1;setEligibilityDirectoryLoading(true);try{const result=await loadEligibilityDirectory(eligibilityYear,eligibilityInstitution,eligibilityProgrammeSearch,next);setEligibilityProgrammes(previous=>[...previous,...(result.programmes||[]).filter((row:any)=>!previous.some((item:any)=>String(item.id)===String(row.id)))]);setEligibilityProgrammePage(Number(result.pagination?.currentPage)||next);setEligibilityProgrammeLastPage(Number(result.pagination?.lastPage)||eligibilityProgrammeLastPage);}catch(err){setEligibilityError(err instanceof Error?err.message:'Unable to load more courses.');}finally{setEligibilityDirectoryLoading(false);}};
 const changeEligibilityInstitution=async(institutionId:string)=>{
  setEligibilityInstitution(institutionId);setEligibilityProgramme('');setEligibilityProgrammeSearch('');setEligibilityProgrammes([]);setEligibilityResult(null);setEligibilityChecked(false);setEligibilityError('');
  if(!institutionId)return;
  setEligibilityDirectoryLoading(true);
  try{const result=await loadEligibilityDirectory(eligibilityYear,institutionId);setEligibilityLiveInstitution(eligibilityInstitutions.find(row=>String(row.id)===String(institutionId))||null);setEligibilityProgrammes(Array.isArray(result.programmes)?result.programmes:[]);setEligibilityProgrammePage(Number(result.pagination?.currentPage)||1);setEligibilityProgrammeLastPage(Number(result.pagination?.lastPage)||1);}
  catch(err){setEligibilityError(err instanceof Error?err.message:'Unable to load verified programmes.');}
  finally{setEligibilityDirectoryLoading(false);}
 };
 const checkEligibility=async(event:React.FormEvent)=>{
  event.preventDefault();setEligibilityLoading(true);setEligibilityError('');setEligibilityResult(null);setEligibilityChecked(false);
  try{
   if(!eligibilityInstitution||!eligibilityProgramme)throw Error('Select an institution and its exact programme.');
   if(eligibilityLiveSource){
    const selected=eligibilityProgrammes.find(row=>String(row.id)===String(eligibilityProgramme));
    if(!selected)throw Error('Choose a course from this institution’s JAMB brochure.');
    setEligibilityResult(selected);setEligibilityChecked(true);
   }else{
    const token=getStudentToken();if(!token)throw Error('Sign in again to check JAMB eligibility.');
    const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
    const params=new URLSearchParams({year:String(eligibilityYear),institutionId:eligibilityInstitution,programmeId:eligibilityProgramme});
    const response=await fetch(base+'/api/student/admissions/jamb/directory?'+params.toString(),{headers:{Authorization:'Bearer '+token}});
    const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to check the verified JAMB directory.');
    setEligibilityResult(result.programmes?.[0]||null);setEligibilityChecked(true);
   }
  }catch(err){setEligibilityError(err instanceof Error?err.message:'Unable to check JAMB eligibility.');}
  finally{setEligibilityLoading(false);}
 };
 const fetchQuestions=async(event:React.FormEvent)=>{
  event.preventDefault();setLoading(true);setError('');setQuestions([]);setAnswers({});setRevealed({});setLoaded(false);setNextCursor(null);
  try{
   const token=getStudentToken();
   if(!token)throw new Error('Sign in again to access past questions.');
   const result=await upecAuthApi.utmePracticeQuestions(token,subject,year);
   if(!Array.isArray(result.questions))throw new Error('Unexpected response from the question provider.');
   setQuestions(result.questions);
   setNextCursor(typeof result.pagination?.nextCursor==='string'?result.pagination.nextCursor:null);
   setLoaded(true);
  }catch(err){setError(err instanceof Error&&err.message.includes('Sign in')?err.message:'We could not load questions for that subject and year. Please try another year or try again shortly.');}
  finally{setLoading(false);}
 };
 const loadMore=async()=>{
  const token=getStudentToken();
  if(!token||!nextCursor)return;
  setLoading(true);setError('');
  try{
   const result=await upecAuthApi.utmePracticeQuestions(token,subject,year,nextCursor);
   if(!Array.isArray(result.questions))throw Error('Unexpected provider response.');
   setQuestions(previous=>[...previous,...result.questions.filter((item:any)=>!previous.some(q=>q.id===item.id))]);
   setNextCursor(typeof result.pagination?.nextCursor==='string'?result.pagination.nextCursor:null);
  }catch{setError('We could not load more questions right now. Please try again shortly.');}
  finally{setLoading(false);}
 };
 return <div className="space-y-5">
  <section aria-labelledby="jamb-eligibility-title" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
   <h3 id="jamb-eligibility-title" className="font-serif text-lg font-bold text-[#111a43]">JAMB UTME eligibility checker</h3>
   <p className="mt-2 text-xs leading-6 text-slate-600">Search the JAMB institution directory, then choose a course to see its brochure requirements. Course information is taken from JAMB IBASS; always confirm the latest admission details before applying.</p>
   <form onSubmit={checkEligibility} className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
    <label className="flex min-w-0 flex-col gap-2 text-xs font-bold text-[#111a43]">Examination year<select value={eligibilityYear} onChange={e=>{setEligibilityYear(Number(e.target.value));setEligibilityInstitution('');setEligibilityProgramme('');setEligibilityLiveSource(false);setEligibilityLiveInstitution(null);setEligibilityInstitutionSearch('');setEligibilityProgrammeSearch('');setEligibilityProgrammes([]);setEligibilityResult(null);setEligibilityChecked(false);}} className="w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white p-3"><option value={2026}>2026</option><option value={2027}>2027</option></select></label>
    <label className="flex min-w-0 flex-col gap-2 text-xs font-bold text-[#111a43]">Search institution<input value={eligibilityInstitutionSearch} onChange={e=>setEligibilityInstitutionSearch(e.target.value)} placeholder="Type a university name" className="w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white p-3" /></label>
    <label className="flex min-w-0 flex-col gap-2 text-xs font-bold text-[#111a43] sm:col-span-2">Institution<select required value={eligibilityInstitution} onChange={e=>void changeEligibilityInstitution(e.target.value)} className="w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white p-3" disabled={eligibilityDirectoryLoading}><option value="">Select institution</option>{eligibilityInstitutions.filter(row=>String(row.institution_name||'').toLowerCase().includes(eligibilityInstitutionSearch.trim().toLowerCase())).map(row=><option key={row.id} value={row.id}>{row.institution_name}{row.jamb_listing_verified?'':' · JAMB course page not matched'}</option>)}</select></label>
    {eligibilityLiveSource&&eligibilityInstitutionPage<eligibilityInstitutionLastPage&&<button type="button" onClick={()=>void loadMoreInstitutions()} disabled={eligibilityInstitutionSearchLoading||eligibilityDirectoryLoading} className="w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-[#111a43] disabled:opacity-50 sm:col-span-2">{eligibilityInstitutionSearchLoading?'Loading…':'Load more institutions'}</button>}
    {eligibilityInstitution&&(()=>{const selected=eligibilityInstitutions.find(row=>row.id===eligibilityInstitution);if(!selected)return null;return <p className="sm:col-span-2 -mt-2 text-xs leading-5 text-slate-600">{selected.identity_source==='nuc_nus'?'This university is listed by the National Universities Commission. Its JAMB course page is shown separately when it has been matched.':'This institution is listed in the JAMB directory.'} {selected.ownership_type?selected.ownership_type+' institution. ':''}{selected.state_name||''} {selected.official_website&&<a className="font-semibold underline" href={selected.official_website} target="_blank" rel="noopener noreferrer">Visit institution website</a>}</p>})()}
    <label className="flex min-w-0 flex-col gap-2 text-xs font-bold text-[#111a43] sm:col-span-2">Search course<input value={eligibilityProgrammeSearch} onChange={e=>setEligibilityProgrammeSearch(e.target.value)} placeholder="Type a course name" disabled={!eligibilityInstitution} className="w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white p-3 disabled:bg-slate-100" /></label>
    <label className="flex min-w-0 flex-col gap-2 text-xs font-bold text-[#111a43] sm:col-span-2">Programme / course<select required value={eligibilityProgramme} onChange={e=>{setEligibilityProgramme(e.target.value);setEligibilityResult(null);setEligibilityChecked(false);}} disabled={!eligibilityInstitution||eligibilityDirectoryLoading} className="w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white p-3"><option value="">Select course</option>{eligibilityProgrammes.filter(row=>String(row.name||'').toLowerCase().includes(eligibilityProgrammeSearch.trim().toLowerCase())).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
    {eligibilityLiveSource&&eligibilityInstitution&&eligibilityProgrammePage<eligibilityProgrammeLastPage&&<button type="button" onClick={()=>void loadMoreProgrammes()} disabled={eligibilityDirectoryLoading} className="w-full rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-[#111a43] disabled:opacity-50 sm:col-span-2">Load more courses</button>}
    <button disabled={eligibilityLoading||eligibilityDirectoryLoading||!eligibilityProgramme} className="w-full min-w-0 rounded-xl bg-[#c62839] px-5 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">{eligibilityLoading?'Checking…':'View admission requirements'}</button>
   </form>
   {eligibilityDirectoryLoading&&<p role="status" className="mt-3 text-xs text-slate-500">Loading institution and course information…</p>}
   {eligibilityError&&<p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{eligibilityError}</p>}
   {eligibilityChecked&&eligibilityResult&&<article className="mt-4 min-w-0 space-y-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-4">
    <div><p className="break-words font-bold text-[#111a43]">{eligibilityResult.name}</p><p className="text-xs text-slate-500">{eligibilityYear} · {eligibilityResult.category||'Programme'}</p><p className="mt-2 text-xs leading-5 text-slate-600">{eligibilityResult.programmeVerified?'This course listing has been checked against the official JAMB brochure.':`This course listing was returned by the live JAMB IBASS directory. Its availability for the ${eligibilityYear} admission cycle has not been independently confirmed.`}</p></div>
    <section className="rounded-lg border border-slate-200 bg-white p-3"><h4 className="text-sm font-bold text-[#111a43]">UTME score guide</h4><p className="mt-2 text-sm text-slate-700">{(()=>{const type=String(eligibilityInstitutions.find(row=>row.id===eligibilityInstitution)?.institution_type||'').toLowerCase();return type==='university'?'The 2026/2027 national minimum UTME score for universities is 150.':type==='polytechnic'?'The 2026/2027 national minimum UTME score for polytechnics and monotechnics is 100.':type.includes('nursing')||String(eligibilityInstitutions.find(row=>row.id===eligibilityInstitution)?.institution_name||'').toLowerCase().includes('nursing')?'The 2026/2027 national minimum UTME score for Colleges of Nursing is 150.':type==='college_of_education'?'Candidates seeking NCE admission are exempt from UTME under the 2026 policy; check the college’s O’Level entry requirements.':'The national minimum depends on the type of institution. Check JAMB’s current admission guidance for this institution.';})()}</p><p className="mt-2 text-sm text-slate-700">This is the national minimum, not a promise of admission. Your chosen institution may set a higher score for this course. We will show a course-specific cut-off only when it has been confirmed.</p><a className="mt-2 inline-block text-xs font-semibold text-[#c62839] underline" href="https://www.jamb.gov.ng/Bulletin/2026/JAMBulletin_18-05-2026.pdf" target="_blank" rel="noopener noreferrer">Read JAMB's 2026 admission score announcement</a></section>
    <section className="rounded-lg border border-slate-200 bg-white p-3"><h4 className="text-sm font-bold text-[#111a43]">UTME subject combination</h4>{eligibilityResult.utmeSubjectsText?<p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{eligibilityResult.utmeSubjectsText}</p>:eligibilityResult.utmeCombinations?.length?eligibilityResult.utmeCombinations.map((row:any)=><div key={row.id} className="mt-2 text-sm text-slate-800"><p>English Language{row.english_language_required?' (compulsory)':''} + {row.required_subjects.join(', ')}{row.alternative_subject_count?' · Choose '+row.alternative_subject_count+' from '+row.alternative_subjects.join(', '):''}</p>{row.subject_group_rules?.map((group:any)=><p key={group.name} className="mt-1">{group.name}: choose {group.choose} from {group.subjects.join(', ')}</p>)}<p className="mt-2 text-xs text-slate-500">Verified {row.source_checked_at?new Date(row.source_checked_at).toLocaleDateString():'date unavailable'} · <a href={row.source_reference} target="_blank" rel="noopener noreferrer" className="underline">JAMB source</a></p></div>):<p className="mt-2 text-sm text-amber-800">We have not yet confirmed the UTME subject combination for this exact course and year. Please check it directly with <a className="font-bold underline" href="https://ibass.jamb.gov.ng/" target="_blank" rel="noopener noreferrer">JAMB IBASS</a>.</p>}</section>
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3"><h4 className="text-sm font-bold text-[#111a43]">O'Level requirements</h4>{eligibilityResult.entryRequirementsVerified&&eligibilityResult.olevelRequirements?(typeof eligibilityResult.olevelRequirements==='string'?<p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{eligibilityResult.olevelRequirements}</p>:<ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-700">{formatRequirementLines(eligibilityResult.olevelRequirements,'olevel').map((line:string,index:number)=><li key={index}>{line}</li>)}</ul>):<p className="mt-2 text-sm leading-6 text-amber-800">We have not yet confirmed the O'Level subject requirements for this course. Please check the official JAMB eligibility checker before applying.</p>}</section>
    <section className="min-w-0 rounded-lg border border-slate-200 bg-white p-3"><h4 className="text-sm font-bold text-[#111a43]">Direct Entry requirements</h4>{eligibilityResult.entryRequirementsVerified&&eligibilityResult.directEntryRequirements?(typeof eligibilityResult.directEntryRequirements==='string'?<p className="mt-2 whitespace-pre-line break-words text-sm leading-6 text-slate-700">{eligibilityResult.directEntryRequirements}</p>:<ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-700">{formatRequirementLines(eligibilityResult.directEntryRequirements,'direct').map((line:string,index:number)=><li key={index}>{line}</li>)}</ul>):<p className="mt-2 text-sm leading-6 text-amber-800">We have not yet confirmed the Direct Entry requirements for this course. Please check the official JAMB eligibility checker.</p>}</section>
    <div className="flex flex-wrap gap-3 text-xs"><a href="https://eligibility.jamb.gov.ng/" target="_blank" rel="noopener noreferrer" className="font-bold text-[#c62839] underline">Check your details on JAMB's official eligibility checker</a>{eligibilityResult.sourceReference&&<a href={eligibilityResult.sourceReference} target="_blank" rel="noopener noreferrer" className="font-bold text-[#c62839] underline">View this course in the JAMB brochure</a>}</div>
   </article>}
   {eligibilityChecked&&!eligibilityResult&&<p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">We could not find confirmed requirements for this exact selection. Please confirm with the official <a className="font-bold underline" href="https://ibass.jamb.gov.ng/" target="_blank" rel="noopener noreferrer">JAMB IBASS checker</a>.</p>}
   {!eligibilityDirectoryLoading&&!eligibilityInstitutions.length&&<div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"><p>Our in-app list does not yet contain verified records for every Nigerian institution. You can search the complete official JAMB directory and see its available courses here:</p><a className="mt-2 inline-block font-bold underline" href="https://ibass.jamb.gov.ng/brochure-by-institution" target="_blank" rel="noopener noreferrer">Search all institutions and courses on JAMB IBASS</a></div>}
   {eligibilityInstitution&&!eligibilityDirectoryLoading&&!eligibilityProgrammes.length&&<div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900"><p>{eligibilityInstitutions.find(row=>row.id===eligibilityInstitution)?.identity_source==='nuc_nus'?'This university is listed by the National Universities Commission, but its JAMB course page has not yet been matched in our directory. We will not guess its available courses, subject combinations or O\'Level rules.':'We have not yet loaded a course list for this institution and year.'} Open the official JAMB brochure for this institution to see its available courses and admission requirements:</p><a className="mt-2 inline-block font-bold underline" href={eligibilityInstitutions.find(row=>row.id===eligibilityInstitution)?.jamb_listing_verified?eligibilityInstitutions.find(row=>row.id===eligibilityInstitution)?.official_source_reference||'https://ibass.jamb.gov.ng/brochure-by-institution':'https://ibass.jamb.gov.ng/brochure-by-institution'} target="_blank" rel="noopener noreferrer">View this institution on JAMB IBASS</a></div>}
  </section>
 <section aria-labelledby="past-questions-title" className="mt-7 min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
  <div><h3 id="past-questions-title" className="font-serif text-lg font-bold text-[#111a43]">Historical JAMB past questions</h3><p className="mt-2 text-xs leading-6 text-slate-600">Third-party historical JAMB question bank. Choose any listed UTME subject and a year; availability depends on the provider's verified subject/year coverage. Available examination years are fetched for each subject from the provider. Do not assume a year has questions until its coverage is confirmed. This is separate from the official examination. Answers are revealed only when you choose to check your response.</p></div>
  <form onSubmit={fetchQuestions} className="mt-5 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
   <label className="flex min-w-0 flex-col gap-2 text-xs font-bold text-[#111a43]">Subject<select value={subject} onChange={e=>setSubject(e.target.value)} className="w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white p-3">{subjects.map(([code,label])=><option value={code} key={code}>{label}</option>)}</select></label>
   <label className="flex min-w-0 flex-col gap-2 text-xs font-bold text-[#111a43]">Examination year<select value={year} onChange={e=>setYear(Number(e.target.value))} className="w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white p-3">{(availableYears.length?availableYears:[2026]).map(y=><option key={y} value={y}>{y}</option>)}</select></label>
   <button disabled={loading} type="submit" className="w-full min-w-0 rounded-xl bg-[#c62839] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{loading?'Loading...':'Load questions'}</button>
  </form>
  {catalogueWarning&&<p className="mt-3 text-xs text-amber-800" role="status">{catalogueWarning}</p>}
  {error&&<p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  {loaded&&!questions.length&&<p className="mt-4 text-sm text-slate-600">No questions were returned for this subject and year. Try another combination.</p>}
  <ol className="mt-6 space-y-5">{questions.map((q,i)=>{
   const key=q.id||String(i), selected=answers[key],options=Object.entries(q.options||{}),correct=String(q.correctAnswer||'').toLowerCase();
   return <li key={key} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <p className="break-words text-sm font-bold leading-7 text-[#111a43]">{i+1}. {plain(q.text||q.questionHtml||'Question text unavailable')}</p>
    <div className="mt-4 space-y-2">{options.map(([letter,value])=><label key={letter} className="flex min-w-0 items-start gap-3 overflow-hidden rounded-xl border border-slate-200 p-3 text-sm text-slate-700"><input type="radio" className="mt-1 shrink-0" name={'jamb-'+key} checked={selected===letter} onChange={()=>{setAnswers(a=>({...a,[key]:letter}));setRevealed(v=>({...v,[key]:false}));}}/><span className="min-w-0 break-words"><strong>{letter.toUpperCase()}.</strong> {plain(String(value))}</span></label>)}</div>
    <button type="button" disabled={!selected} onClick={()=>setRevealed(v=>({...v,[key]:true}))} className="mt-4 rounded-lg bg-[#111a43] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">Check answer</button>
    {revealed[key]&&<p role="status" className={'mt-3 rounded-xl p-3 text-sm '+(selected.toLowerCase()===correct?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-900')}>{correct?'Correct option: '+correct.toUpperCase()+' — '+(selected.toLowerCase()===correct?'Well done.':'Review your selection.'):'Answer key unavailable from the provider.'} Detailed worked explanations require additional licensed provider access.</p>}
   </li>;
  })}</ol>
  {nextCursor&&<div className="mt-5 text-center"><button type="button" onClick={()=>void loadMore()} disabled={loading} className="rounded-xl bg-[#111a43] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{loading?'Loading...':'Load more questions'}</button></div>}
  <p className="mt-6 text-xs leading-5 text-slate-500">These are revision questions and are separate from the official JAMB examination.</p>
 </section></div>;
}
