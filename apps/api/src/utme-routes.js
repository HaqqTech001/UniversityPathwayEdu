import crypto from 'node:crypto';
import {Router} from 'express';
import {requireRole} from './security.js';
import {supabaseAdmin as db} from './db.js';
import {deduplicateQuestions,questionFingerprint} from './question-identity.js';

const router=Router();
router.use(requireRole('student'));

const ALOC_BASE='https://dev.aloc.com.ng/api/v1';
const SDASH_BASE='https://www.sdashapi.com/api';
const EDUVATE_BASE='https://www.eduvate.com.ng/api/v1';
const ALLCBTAPI_BASE='https://www.allcbtapi.com/api/v1';
const subjects=new Set(['english','use-of-english','mathematics','physics','chemistry','biology','government','economics','literature-in-english','commerce','accounting','geography','history','crs','irs','agricultural-science']);
const sdashSubjectAliases={'use-of-english':'english','literature-in-english':'englishlit','agricultural-science':'agriculture','crs':'crk','irs':'irk'};
const alocSubjectAliases={
 'use-of-english':['english','english-language','use-of-english'],
 'agricultural-science':['agricultural-science','agriculture'],
 'literature-in-english':['literature-in-english','english-literature'],
 'crs':['crs','christian-religious-studies','christian-religious-knowledge'],
 'irs':['irs','islamic-religious-studies','islamic-religious-knowledge']
};
let alocSubjectCatalog={expiresAt:0,subjects:[]};
let alocSubjectCatalogPromise=null;
const eduvateCatalogCache=new Map();
const eduvateCatalogPromises=new Map();
const eduvateSubjectAliases={
 english:['english','english language','use of english'],
 mathematics:['mathematics','maths'],
 accounting:['accounting','financial accounting','principles of accounts'],
 'literature-in-english':['literature in english','literature-in-english'],
 'agricultural-science':['agricultural science','agriculture']
};
const eduvateExamAliases={utme:'JAMB',jamb:'JAMB',waec:'WAEC',wassce:'WAEC',neco:'NECO'};
const normalizeSubjectToken=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
async function getAlocSubjectCatalog(){
 if(alocSubjectCatalog.expiresAt>Date.now()&&alocSubjectCatalog.subjects.length)return alocSubjectCatalog.subjects;
 if(alocSubjectCatalogPromise)return alocSubjectCatalogPromise;
 alocSubjectCatalogPromise=(async()=>{
  const result=await requestAloc('/subjects');
  if(result.unconfigured)return [];
  const rows=asArray(result.data);
  alocSubjectCatalog={subjects:rows,expiresAt:Date.now()+10*60*1000};
  return rows;
 })();
 try{return await alocSubjectCatalogPromise;}finally{alocSubjectCatalogPromise=null;}
}
async function resolveAlocSubject(subject){
 const rows=await getAlocSubjectCatalog();
 const aliases=[subject,...(alocSubjectAliases[subject]||[])].map(normalizeSubjectToken);
 const match=rows.find(row=>{
  const candidates=[row.name,row.displayName,row.code,...(Array.isArray(row.aliases)?row.aliases:[])].map(normalizeSubjectToken);
  return candidates.some(candidate=>candidate&&aliases.includes(candidate));
 });
 return match?(match.name||match.code||null):null;
}
const timeoutMs=10000;
const YEAR_MIN=1990;
const YEAR_MAX=2030;
const exams={utme:{aloc:'jamb',sdash:'utme'},jamb:{aloc:'jamb',sdash:'utme'},waec:{aloc:'waec',sdash:'wassce'},wassce:{aloc:'waec',sdash:'wassce'},neco:{aloc:'neco',sdash:'neco'},'post-utme':{aloc:'post_utme',sdash:'post-utme'}};

const safeProviderErrorDetails=body=>{
 const value=body&&typeof body==='object'?body:{};
 const nested=value.error&&typeof value.error==='object'?value.error:{};
 const pick=(...items)=>{
  for(const item of items)if(typeof item==='string'&&item.trim())return item.trim().slice(0,240);
  return undefined;
 };
 return {
  providerCode:pick(value.code,value.errorCode,value.diagnosticCode,nested.code,nested.error),
  providerMessage:pick(value.message,typeof value.error==='string'?value.error:undefined,nested.message, value.detail),
  requestId:pick(value.requestId,value.request_id,nested.requestId),
  fundUrl:pick(value.fund_url,value.fundUrl),
  upgradeUrl:pick(value.upgrade_url,value.upgradeUrl)
 };
};
async function fetchJson(url,headers){
 let lastError=null;
 // Never retry quota/rate-limit responses: a second request can worsen the
 // provider limit and consume additional credits. Retry only transient gateways.
 for(let attempt=0;attempt<2;attempt++){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
   const response=await fetch(url,{headers:{Accept:'application/json',...headers},signal:controller.signal});
   if(!response.ok){
    const bodyText=await response.text().catch(()=> '');
    let body={};
    try{body=bodyText?JSON.parse(bodyText):{};}catch{}
    const error=new Error('Past-question provider request failed');
    error.status=response.status;
    error.providerDetails=safeProviderErrorDetails(body);
    error.retryAfter=response.headers.get('retry-after')||undefined;
    if(attempt===0&&[500,502,503,504].includes(response.status)){
     lastError=error;
     await new Promise(resolve=>setTimeout(resolve,350));
     continue;
    }
    throw error;
   }
   return await response.json();
  }catch(error){
   lastError=error;
   if(attempt===0&&(error.name==='AbortError'||!Number.isInteger(error.status))){
    await new Promise(resolve=>setTimeout(resolve,350));
    continue;
   }
   throw error;
  }finally{clearTimeout(timer);}
 }
 throw lastError||new Error('Past-question provider request failed');
}
const requestAloc=async(path)=>{
 const key=process.env.ALOC_API_KEY;
 if(!key)return {unconfigured:true};
 return fetchJson(ALOC_BASE+path,{'X-API-Key':key});
};
const requestSdash=async(path)=>{
 const key=process.env.SDASH_API_TOKEN;
 if(!key)return {unconfigured:true};
 return fetchJson(SDASH_BASE+path,{AccessToken:key});
};
const requestAllCbtApi=async(path)=>{
 const key=process.env.ALLCBTAPI_API_KEY;
 if(!key)return {unconfigured:true};
 return fetchJson(ALLCBTAPI_BASE+path,{'X-API-Key':key});
};
const requestEduvate=async(path)=>{
 const key=process.env.EDUVATE_API_KEY;
 if(!key)return {unconfigured:true};
 const result=await fetchJson(EDUVATE_BASE+path,{Authorization:'Bearer '+key});
 if(result?.ok!==true) {
  const error=new Error(result?.error?.message||result?.message||'EDUVATE returned an invalid response.');
  error.status=502;
  error.providerDetails=safeProviderErrorDetails(result);
  throw error;
 }
 return result;
};
const getEduvateCatalog=async(examType='JAMB')=>{
 if(!process.env.EDUVATE_API_KEY)return [];
 const cacheKey=String(examType).toUpperCase();
 const cached=eduvateCatalogCache.get(cacheKey);
 if(cached&&cached.expiresAt>Date.now())return cached.rows;
 if(eduvateCatalogPromises.has(cacheKey))return eduvateCatalogPromises.get(cacheKey);
 const pending=(async()=>{
  const rows=[];let offset=0;
  for(let page=0;page<10;page++){
   const query=new URLSearchParams({format:'objective',exam_type:cacheKey,limit:'100',offset:String(offset)});
   const result=await requestEduvate('/catalog.php?'+query.toString());
   rows.push(...asArray(result.data));
   const next=result.meta?.next_offset;
   if(next===null||next===undefined)break;
   const parsed=Number(next);
   if(!Number.isInteger(parsed)||parsed<=offset)break;
   offset=parsed;
  }
  eduvateCatalogCache.set(cacheKey,{rows,expiresAt:Date.now()+5*60*1000});
  return rows;
 })();
 eduvateCatalogPromises.set(cacheKey,pending);
 try{return await pending;}finally{eduvateCatalogPromises.delete(cacheKey);}
};
const eduvateSubjectMatches=(row,subject)=>{
 const aliases=[subject,...(eduvateSubjectAliases[subject]||[])].map(normalizeSubjectToken);
 return aliases.includes(normalizeSubjectToken(row?.subject));
};
const findEduvatePaper=async(subject,year,exam)=>{
 const examType=eduvateExamAliases[exam];
 if(!examType)return null;
 const rows=await getEduvateCatalog(examType);
 return rows.find(row=>Number(row.year)===Number(year)&&row.format==='objective'&&
  (row.school_id===null||row.school_id===undefined)&&eduvateSubjectMatches(row,subject))||null;
};
const providerStatus=()=>({
 aloc:{name:'ALOC Station',configured:Boolean(process.env.ALOC_API_KEY)},
 sdashapi:{name:'SdashAPI',configured:Boolean(process.env.SDASH_API_TOKEN)},
 eduvate:{name:'EDUVATE',configured:Boolean(process.env.EDUVATE_API_KEY)},
 allcbtapi:{name:'AllCBTAPI',configured:Boolean(process.env.ALLCBTAPI_API_KEY)},

});
const asArray=value=>Array.isArray(value)?value:value&&typeof value==='object'?[value]:[];
const normalizeSdashQuestion=q=>({
 id:String(q.id),
 text:q.question||'',
 questionHtml:q.question||'',
 section:q.section||null,
 options:Object.fromEntries(Object.entries(q.option||{}).map(([key,value])=>[key.toLowerCase(),value])),
 correctAnswer:String(q.answer||'').toLowerCase(),
 explanation:q.explanation||q.solution||q.answer_explanation||'',
 solutionSteps:q.solution_steps||q.worked_solution||q.solution||'',
 imageUrl:q.image||q.imageUrl||null,
 examType:q.examtype||'UTME',
 examYear:q.examyear||null,
 sourceProvider:'SdashAPI'
});
const normalizeAlocQuestion=q=>({...q,id:String(q.id),sourceProvider:'ALOC Station'});

async function fetchQuestions(provider,subject,year,limit,cursor,reqExam){
 if(provider==='allcbtapi'){
  const offset=cursor?Math.max(0,Number.parseInt(cursor,10)||0):0;
  const exam=reqExam.aloc;
  const query=new URLSearchParams({subject,year:String(year),exam,limit:String(Math.min(50,limit)),offset:String(offset)});
  const result=await requestAllCbtApi('/questions?'+query.toString());
  if(result.unconfigured)return result;
  const rows=asArray(result.data);
  const questions=rows.map((q,index)=>({
   id:String(q.id??q.question_id??`allcbtapi-${subject}-${year}-${offset+index}`),
   text:q.question||q.text||'',questionHtml:q.question||q.text||'',
   options:q.options||{},correctAnswer:q.correct_answer??q.answer??'',
   explanation:q.explanation||q.solution||q.answer_explanation||'',solutionSteps:q.solution_steps||q.worked_solution||q.solution||'',
   topic:q.topic||q.topic_name||q.section||null,subtopic:q.subtopic||q.sub_topic||null,
   imageUrl:q.image_url||q.image||null,examType:q.exam_type||exam,
   examYear:q.year??year,sourceProvider:'AllCBTAPI'
  }));
  const nextOffset=offset+rows.length;
  return {provider:'AllCBTAPI',questions,pagination:rows.length===Math.min(50,limit)?{nextCursor:String(nextOffset)}:null};
 }
 if(provider==='aloc'){
  const exam=reqExam.aloc;
  const alocSubject=await resolveAlocSubject(subject);
  if(!alocSubject)return {unsupportedSubject:true,questions:[],pagination:null};
  const result=await requestAloc('/questions?subject='+encodeURIComponent(alocSubject)+'&examType='+encodeURIComponent(exam)+'&year='+year+'&limit='+Math.min(15,limit)+(cursor?'&cursor='+encodeURIComponent(cursor):''));
  if(result.unconfigured)return result;
  return {provider:'ALOC Station',questions:asArray(result.data).map(normalizeAlocQuestion),pagination:result.pagination||null};
 }
 if(provider==='eduvate'){
  const examKey=reqExam.aloc==='waec'?'waec':reqExam.aloc==='neco'?'neco':reqExam.aloc==='jamb'?'utme':null;
  if(!examKey)return {provider:'EDUVATE',unsupportedSubject:true,questions:[],pagination:null};
  const paper=await findEduvatePaper(subject,year,examKey);
  if(!paper)return {provider:'EDUVATE',unsupportedSubject:true,questions:[],pagination:null};
  const offset=cursor?Math.max(0,Number.parseInt(cursor,10)||0):0;
  const query=new URLSearchParams({
   format:'objective',exam_type:String(paper.exam_type||eduvateExamAliases[examKey]),
   year:String(year),subject:String(paper.subject),subject_id:String(paper.subject_id),
   school_id:'0',limit:String(Math.min(100,Math.max(1,limit))),offset:String(offset)
  });
  const result=await requestEduvate('/questions.php?'+query.toString());
  return {
   provider:'EDUVATE',
   questions:asArray(result.data).map(question=>({
    ...question,id:String(question.id),text:question.question||'',
    question:question.question||'',options:Object.fromEntries(Object.entries(question.options_map||{}).filter(([key,value])=>['A','B','C','D'].includes(key)&&String(value||'').trim())),
    correctAnswer:question.answer||'',explanation:question.explanation||question.solution||'',
    solutionSteps:question.solution_steps||question.worked_solution||question.solution||'',
    topic:question.topic||question.topic_name||question.section||null,subtopic:question.subtopic||question.sub_topic||null,
    imageUrl:Array.isArray(question.images)&&question.images[0]?.url?question.images[0].url:null,
    sourceProvider:'EDUVATE',examYear:question.year||year
   })),
   pagination:result.meta?.next_offset===null||result.meta?.next_offset===undefined
    ?null:{nextCursor:String(result.meta.next_offset)}
  };
 }
 if(provider==='sdashapi'){
  // SdashAPI uses 1-indexed page pagination, not opaque cursors. This matters
  // for a full JAMB paper: English needs 60 questions, beyond one 50-item page.
  const page=cursor?Math.max(1,Number.parseInt(cursor,10)||1):1;
  const sdashSubject=sdashSubjectAliases[subject]||subject;
  // Use V1 for the baseline question bank: it is the lightweight endpoint
  // available to Sandbox accounts. V2 requires an upgraded plan and can
  // reject otherwise valid keys with HTTP 403. V1 supports the same core
  // subject/type/year filters, 1-indexed pagination and batches up to 50.
  const result=await requestSdash('/v1/q?subject='+encodeURIComponent(sdashSubject)+'&type='+encodeURIComponent(reqExam.sdash)+'&year='+year+'&limit='+Math.min(50,limit)+'&page='+page+'&sort=year&order=desc');
  if(result.unconfigured)return result;
  const pagination=result.pagination||null;
  return {
   provider:'SdashAPI',
   questions:asArray(result.data).map(normalizeSdashQuestion),
   pagination:pagination?{...pagination,nextCursor:pagination.has_more?String((Number(pagination.current_page)||page)+1):null}:null
  };
 }
 return {unconfigured:true};
}

router.get('/utme/subjects',async(_req,res)=>{
 const status=providerStatus();
 try{
  if(status.aloc.configured){
   const subjects=await getAlocSubjectCatalog();
   if(subjects.length)return res.json({provider:'ALOC Station',subjects,source:'provider-catalogue'});
  }
  if(status.sdashapi.configured){
   const result=await requestSdash('/v1/subjects');
   return res.json({provider:'SdashAPI',subjects:Array.isArray(result.data)?result.data:[],source:'provider-catalogue'});
  }
  if(status.eduvate.configured){
   const rows=await getEduvateCatalog('JAMB');
   const unique=[...new Map(rows.map(row=>[normalizeSubjectToken(row.subject),row.subject])).values()];
   return res.json({provider:'EDUVATE',subjects:unique,source:'provider-catalogue'});
  }
  return res.status(503).json({error:'No past-question provider is configured.'});
 }catch(error){res.status(error.name==='AbortError'?504:error.status||502).json({error:'Could not load provider subject catalogue.'});}
});
router.get('/utme/subjects/:subject/years',async(req,res)=>{
 const subject=String(req.params.subject||'').toLowerCase();
 if(!subjects.has(subject))return res.status(400).json({error:'Unsupported subject.'});
 const status=providerStatus();
 const sources=[];
 const errors=[];
 // Query every configured provider. A year available from either source must
 // remain selectable; question retrieval separately uses provider fallback.
 if(status.aloc.configured){
  try{
   const alocSubject=await resolveAlocSubject(subject);
   if(alocSubject){
    const result=await requestAloc('/subjects/'+encodeURIComponent(alocSubject)+'/years');
    if(!result.unconfigured)sources.push({provider:'ALOC Station',years:asArray(result.data)});
   }
  }catch(error){errors.push({provider:'ALOC Station',status:error.status||502});}
 }
 if(status.eduvate.configured){
  try{
   const rows=await getEduvateCatalog('JAMB');
   const matching=rows.filter(row=>eduvateSubjectMatches(row,subject));
   if(matching.length)sources.push({provider:'EDUVATE',years:matching.map(row=>({year:Number(row.year),examTypes:['jamb'],breakdown:{[subject]:Number(row.question_count)||0}}))});
  }catch(error){errors.push({provider:'EDUVATE',status:error.status||502});}
 }
 if(status.sdashapi.configured){
  try{
   const result=await requestSdash('/v1/years');
   if(!result.unconfigured)sources.push({provider:'SdashAPI',years:asArray(result.data)});
  }catch(error){errors.push({provider:'SdashAPI',status:error.status||502});}
 }
 // Include years from approved/published UPEC questions as a no-cost source.
 try{
  const subjectName=practiceBankSubjectNames[subject];
  if(subjectName){
   const {data:subjectRows,error:subjectError}=await db.from('upec_academic_subjects').select('id').ilike('name',subjectName).eq('active',true).limit(100);
   if(subjectError)throw subjectError;
   const ids=(subjectRows||[]).map(row=>row.id).filter(Boolean);
   if(ids.length){
    const {data:bankRows,error:bankError}=await db.from('upec_teacher_questions').select('exam_year,exam_type').in('subject_id',ids).eq('status','published').not('exam_year','is',null).limit(1000);
    if(bankError)throw bankError;
    const years=(bankRows||[]).filter(row=>{
     const examType=String(row.exam_type||'').trim().toLowerCase().replaceAll('_','-');
     return examType===''||examType==='utme'||examType==='jamb';
    }).map(row=>({year:Number(row.exam_year),examTypes:['jamb'],breakdown:{[subject]:1}}));
    if(years.length)sources.push({provider:'UPEC Question Bank',years});
   }
  }
 }catch(error){errors.push({provider:'UPEC Question Bank',status:500});}
 if(!sources.length){
  const failure=errors.find(item=>item.status===429)||errors[0];
  return res.json({subject,years:[],providers:[],providerErrors:errors,...(failure?{message:'No question year is currently available. Publish approved questions in the UPEC Question Bank or restore an external provider.'}:{})});
 }
 const byYear=new Map();
 for(const source of sources){
  for(const raw of source.years){
   const row=typeof raw==='number'?{year:raw}:raw;
   const year=Number(row?.year);
   if(!Number.isInteger(year)||year<YEAR_MIN||year>2026)continue;
   const current=byYear.get(year)||{year,examTypes:[],breakdown:{},providers:[]};
   const types=Array.isArray(row.examTypes)?row.examTypes:[];
   current.examTypes=[...new Set([...current.examTypes,...types])];
   if(row.breakdown&&typeof row.breakdown==='object')current.breakdown={...current.breakdown,...row.breakdown};
   if(!current.providers.includes(source.provider))current.providers.push(source.provider);
   byYear.set(year,current);
  }
 }
 const years=[...byYear.values()].sort((left,right)=>right.year-left.year);
 res.json({subject,years,providers:sources.map(source=>source.provider),providerErrors:errors});
});
router.get('/utme/format',(_req,res)=>res.json({exam:'UTME',subjectsPerExam:4,compulsorySubject:'Use of English',englishQuestions:60,otherSubjectQuestions:40,totalQuestions:180,durationMinutes:120,options:['A','B','C','D'],scoringMaximum:400,source:'UTME simulation configuration; verify against latest JAMB guidance',simulation:true}));
router.get('/utme/provider-status',(_req,res)=>{
 const providers=providerStatus();
 res.json({provider:providers.allcbtapi.configured?'AllCBTAPI':providers.eduvate.configured?'EDUVATE':providers.aloc.configured?'ALOC Station':providers.sdashapi.configured?'SdashAPI':null,configured:providers.aloc.configured||providers.sdashapi.configured||providers.eduvate.configured||providers.allcbtapi.configured,providers,source:'third-party',officialJambApi:false,answersAvailable:providers.aloc.configured||providers.sdashapi.configured||providers.eduvate.configured||providers.allcbtapi.configured,workedSolutionsAvailable:providers.sdashapi.configured||providers.eduvate.configured||providers.allcbtapi.configured});
});
router.get('/utme/questions',async(req,res)=>{
 const subject=String(req.query.subject||'').toLowerCase();
 const year=Number(req.query.year);
 const cursor=typeof req.query.cursor==='string'?req.query.cursor:'';
 const limit=req.query.limit===undefined?10:Number(req.query.limit);
 const requestedProvider=String(req.query.provider||'auto').toLowerCase();
 const examKey=String(req.query.exam||'utme').toLowerCase();
 const reqExam=exams[examKey];
 if(!Number.isInteger(limit)||limit<1||limit>50)return res.status(400).json({error:'Question page size must be between 1 and 50.'});
 if(cursor.length>512)return res.status(400).json({error:'Invalid pagination cursor.'});
 if(!subjects.has(subject)||!Number.isInteger(year)||year<YEAR_MIN||year>YEAR_MAX||!reqExam)return res.status(400).json({error:'Choose a valid examination, subject and year.'});
 if(!['auto','aloc','sdashapi','eduvate','allcbtapi'].includes(requestedProvider))return res.status(400).json({error:'Choose a configured question provider.'});
 const status=providerStatus();
 const order=requestedProvider==='auto'
  ?['allcbtapi','eduvate','aloc','sdashapi'].filter(provider=>status[provider].configured)
  :[requestedProvider];
 let lastError=null;
 for(const provider of order){
  if(!status[provider].configured)continue;
  try{
   const result=await fetchQuestions(provider,subject,year,limit,cursor,reqExam);
   if(result.unconfigured||result.unsupportedCursor||result.unsupportedSubject)continue;
   if(!result.questions.length){lastError=new Error('No questions returned by '+result.provider);continue;}
   const deduplicated=deduplicateQuestions(result.questions);
   if(!deduplicated.questions.length){lastError=new Error('No unique questions returned by '+result.provider);continue;}
   return res.json({provider:result.provider,mode:'practice',source:'third-party',officialJambApi:false,questions:deduplicated.questions,duplicatesRemoved:deduplicated.duplicates.length,pagination:result.pagination,requestedYear:year,requestedExam:examKey,solutionsEnabled:provider==='sdashapi'});
  }catch(error){lastError=error;}
 }
 if(!status.aloc.configured&&!status.sdashapi.configured&&!status.eduvate.configured&&!status.allcbtapi.configured)return res.status(503).json({error:'Configure a supported past-question provider in the API environment.'});
 const statusCode=lastError?.status||(lastError?.name==='AbortError'?504:502);
 res.status(statusCode).json({error:'The configured past-question providers could not return questions. Please try another year or provider.'});
});

const practiceExamAliases={utme:{aloc:'jamb',sdash:'utme'},jamb:{aloc:'jamb',sdash:'utme'},waec:{aloc:'waec',sdash:'wassce'},wassce:{aloc:'waec',sdash:'wassce'},neco:{aloc:'neco',sdash:'neco'},'post-utme':{aloc:'post_utme',sdash:'post-utme'}};
const practiceUuid=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value);
const practiceAnswer=value=>{
 const answer=String(value??'').trim().toUpperCase().replace(/[()]/g,'').replace(/^OPTION[_\s-]*/,'');
 return ['A','B','C','D'].includes(answer)?answer:null;
};
const practiceOptions=value=>{
 const source=value&&typeof value==='object'?value:{};
 const entries=Array.isArray(source)?source.map((item,index)=>[String.fromCharCode(65+index),item]):Object.entries(source);
 const result={};
 for(const [rawKey,rawValue] of entries){
  const key=String(rawKey).toUpperCase().replace(/^OPTION[_\s-]*/,'').replace(/[()]/g,'');
  const text=typeof rawValue==='object'&&rawValue!==null?String(rawValue.text??rawValue.value??''):String(rawValue??'');
  if(['A','B','C','D'].includes(key)&&text.trim())result[key]=text.trim();
 }
 return result;
};
const practiceCanonicalQuestion=(question,subject,year)=>{
 const prompt=String(question.text??question.question??question.questionHtml??question.prompt??'').trim();
 const options=practiceOptions(question.options??question.option??question.answers);
 const correctAnswer=practiceAnswer(question.correctAnswer??question.answer??question.correct_answer??question.correct_option??question.correctOption);
 if(!prompt||!['A','B','C','D'].every(key=>options[key])||!correctAnswer)return null;
 const fingerprint=questionFingerprint({text:prompt,options});
 if(!fingerprint)return null;
 return {
  id:fingerprint,contentFingerprint:fingerprint,prompt,options,correctAnswer,
  explanation:String(question.explanation??question.solution??question.answer_explanation??''),
  solutionSteps:String(question.solutionSteps??question.solution_steps??question.worked_solution??''),
  topic:String(question.topic??question.topic_name??question.section??'').trim()||null,
  subtopic:String(question.subtopic??question.sub_topic??'').trim()||null,
  explanationSource:(question.explanation||question.solution||question.answer_explanation)?'question_provider':null,
  imageUrl:question.imageUrl??question.image??null,
  subject,examYear:year,
  providerSources:Array.isArray(question.sources)?question.sources:(question.sourceProvider?[question.sourceProvider]:[]),
  providerIds:Array.isArray(question.providerIds)?question.providerIds.map(String).filter(Boolean):[question.id==null?'':String(question.id)].filter(Boolean)
 };
};
const practiceBankSubjectNames={
 english:'Use of English',mathematics:'Mathematics',physics:'Physics',chemistry:'Chemistry',biology:'Biology',
 government:'Government',economics:'Economics','literature-in-english':'Literature in English',commerce:'Commerce',
 accounting:'Principles of Accounts',geography:'Geography',history:'History',crs:'Christian Religious Studies',
 irs:'Islamic Religious Studies','agricultural-science':'Agricultural Science'
};
const fetchPublishedPracticeBankQuestions=async({subject,year,exam})=>{
 const subjectName=practiceBankSubjectNames[subject];
 if(!subjectName)return [];
 const {data:subjectRows,error:subjectError}=await db.from('upec_academic_subjects')
  .select('id,name').ilike('name',subjectName).eq('active',true).limit(100);
 if(subjectError)throw subjectError;
 const subjectIds=(subjectRows||[]).map(row=>row.id).filter(Boolean);
 if(!subjectIds.length)return [];
 const {data:rows,error}=await db.from('upec_teacher_questions')
  .select('id,subject_id,prompt,options,correct_option,explanation,question_type,topic,subtopic,difficulty,exam_type,exam_year,solution_steps')
  .in('subject_id',subjectIds).eq('status','published').order('created_at',{ascending:false}).limit(1000);
 if(error)throw error;
 const acceptedExamTypes=exam==='utme'?['','utme','jamb']:exam==='waec'?['','waec','wassce']:exam==='neco'?['','neco']:exam==='post-utme'?['','post-utme','post_utme']:[exam,''];
 return (rows||[]).filter(row=>{
  const rowExam=String(row.exam_type||'').trim().toLowerCase().replaceAll('_','-');
  const rowYear=row.exam_year===null||row.exam_year===undefined||row.exam_year===''?null:Number(row.exam_year);
  return acceptedExamTypes.includes(rowExam)&&(rowYear===null||rowYear===Number(year));
 }).map(row=>({
  id:String(row.id),text:row.prompt,options:row.options,correctAnswer:row.correct_option,
  explanation:row.explanation||'',solutionSteps:row.solution_steps||'',topic:row.topic||null,subtopic:row.subtopic||null,difficulty:row.difficulty||'medium',
  sourceProvider:'UPEC Question Bank'
 }));
};
const fetchPracticeSubjectQuestions=async({subject,year,exam,needed})=>{
 const reqExam=practiceExamAliases[exam];
 const status=providerStatus();
 const collected=[],providerErrors=[];
 for(const provider of ['allcbtapi','eduvate','aloc','sdashapi']){
  if(!status[provider].configured)continue;
  let cursor='';
  const providerQuestions=[];
  try{
   for(let page=0;page<5&&providerQuestions.length<needed;page++){
    const result=await fetchQuestions(provider,subject,year,Math.min(50,Math.max(needed,15)),cursor,reqExam);
    if(result.unconfigured||!result.questions?.length)break;
    providerQuestions.push(...result.questions);
    cursor=typeof result.pagination?.nextCursor==='string'?result.pagination.nextCursor:'';
    if(!cursor)break;
   }
   const providerCanonical=deduplicateQuestions(providerQuestions)
    .questions.map(question=>practiceCanonicalQuestion(question,subject,year)).filter(Boolean);
   collected.push(...providerCanonical);
   // Prefer one complete provider response. Only query the fallback provider
   // when this source cannot supply enough valid, unique questions.
   const unique=deduplicateQuestions(collected).questions;
   if(unique.length>=needed)return unique.slice(0,needed);
  }catch(error){
   providerErrors.push({
    provider,
    status:Number.isInteger(error?.status)?error.status:null,
    category:error?.name==='AbortError'?'timeout':Number.isInteger(error?.status)?'http_error':'network_or_response_error',
    ...(error?.providerDetails||{}),
    ...(error?.retryAfter?{retryAfter:error.retryAfter.slice(0,40)}:{})
   });
  }
 }
 let bankQuestions=[];
 try{
  bankQuestions=(await fetchPublishedPracticeBankQuestions({subject,year,exam}))
   .map(question=>practiceCanonicalQuestion(question,subject,year)).filter(Boolean);
 }catch(error){
  providerErrors.push({provider:'UPEC Question Bank',category:'database_error',message:String(error?.message||'Question bank lookup failed').slice(0,180)});
 }
 const canonical=deduplicateQuestions([...collected,...bankQuestions]).questions;
 if(!canonical.length&&providerErrors.length){
  const error=new Error('External providers and the published UPEC Question Bank could not supply questions for '+subject+'.');
  error.code='QUESTION_PROVIDER_UNAVAILABLE';
  error.status=502;
  error.providerErrors=providerErrors;
  throw error;
 }
 return canonical.slice(0,needed);
};
export const fetchExternalCbtPaper=async({subject,year,exam,questionCount})=>{
 const canonicalExam=String(exam||'utme').toLowerCase();
 if(!practiceExamAliases[canonicalExam]||!subjects.has(String(subject||'').toLowerCase())||
    !Number.isInteger(Number(year))||Number(year)<YEAR_MIN||Number(year)>YEAR_MAX||
    !Number.isInteger(Number(questionCount))||Number(questionCount)<1||Number(questionCount)>100)
  throw new Error('Invalid external examination paper request.');
 const questions=await fetchPracticeSubjectQuestions({
  subject:String(subject).toLowerCase(),year:Number(year),exam:canonicalExam,needed:Number(questionCount)
 });
 if(questions.length<Number(questionCount)){
  const error=new Error('Not enough unique provider questions are available for '+subject+'.');
  error.code='INSUFFICIENT_QUESTIONS';error.available=questions.length;error.requested=Number(questionCount);throw error;
 }
 return questions.slice(0,Number(questionCount));
};

const practiceScore=(snapshot,answers)=>{
 const bySubject={};
 for(const question of snapshot){
  const key=question.subject;
  bySubject[key]??={subject:key,total:0,correct:0,answered:0};
  bySubject[key].total++;
  const answer=answers?.[question.id];
  if(answer)bySubject[key].answered++;
  if(answer===question.correctAnswer)bySubject[key].correct++;
 }
 const subjects=Object.values(bySubject).map(row=>({...row,score:row.total?Math.round(row.correct/row.total*100):0}));
 const total=subjects.reduce((sum,row)=>sum+row.total,0);
 const correct=subjects.reduce((sum,row)=>sum+row.correct,0);
 const isFullJamb=snapshot.length===180&&subjects.length===4&&subjects.some(row=>row.subject==='english'&&row.total===60)&&subjects.filter(row=>row.subject!=='english').every(row=>row.total===40);
 return {subjects,totalQuestions:total,correct,answered:subjects.reduce((sum,row)=>sum+row.answered,0),score:total?Math.round(correct/total*100):0,...(isFullJamb?{jambScore:Math.round(correct/180*400)}:{})};
};
const practiceReview=(snapshot,answers)=>snapshot.map(question=>({
 id:question.id,subject:question.subject,topic:question.topic||null,subtopic:question.subtopic||null,
 prompt:question.prompt,options:question.options,correctAnswer:question.correctAnswer,
 chosenAnswer:answers?.[question.id]||null,isCorrect:answers?.[question.id]===question.correctAnswer,
 explanation:question.explanation||'',solutionSteps:question.solutionSteps||'',
 explanationSource:question.explanationSource||null,solutionSource:question.solutionSource||null,
 answerVerification:question.answerVerification||(question.explanationSource==='question_provider'?'verified_by_source':'unverified'),imageUrl:question.imageUrl
}));
const explanationCacheKey=question=>{
 const options=question.options&&typeof question.options==='object'?question.options:{};
 const ordered=['A','B','C','D'].map(letter=>String(options[letter]??''));
 const canonical=JSON.stringify({content:question.contentFingerprint||question.id||'',orderedOptions:ordered,correctAnswer:String(question.correctAnswer||'')});
 return 'sha256:'+crypto.createHash('sha256').update(canonical,'utf8').digest('hex');
};
const enrichPracticeQuestionsWithGemini=async(snapshot)=>{
 if(!Array.isArray(snapshot)||!snapshot.length)return snapshot;
 const enriched=snapshot.map(question=>({...question}));
 const fingerprints=enriched.map(explanationCacheKey).filter(Boolean);
 const cachedByFingerprint=new Map();
 if(fingerprints.length){
  try{
   const {data:cached,error}=await db.from('upec_cbt_question_explanations')
    .select('content_fingerprint,options,topic,subtopic,explanation,solution_steps,answer_verification,explanation_source,solution_source,topic_source')
    .in('content_fingerprint',[...new Set(fingerprints)]);
   if(error)throw error;
   for(const row of cached||[])cachedByFingerprint.set(row.content_fingerprint,row);
   const now=new Date().toISOString();
   for(const row of cached||[]){
    await db.from('upec_cbt_question_explanations').update({last_used_at:now})
     .eq('content_fingerprint',row.content_fingerprint);
   }
  }catch(error){
   console.warn('CBT shared explanation cache read failed:',String(error?.message||'database error').slice(0,180));
  }
 }
 for(const question of enriched){
  const cached=cachedByFingerprint.get(explanationCacheKey(question));
  if(!cached)continue;
  if(!question.topic&&cached.topic)question.topic=cached.topic;
  if(!question.subtopic&&cached.subtopic)question.subtopic=cached.subtopic;
  if(!question.explanation&&cached.explanation)question.explanation=cached.explanation;
  if(!question.solutionSteps&&cached.solution_steps)question.solutionSteps=cached.solution_steps;
  question.explanationSource=question.explanationSource||cached.explanation_source||null;
  question.solutionSource=question.solutionSource||cached.solution_source||null;
  question.topicSource=question.topicSource||cached.topic_source||null;
  // Only reuse cached answer verification when the exact option-letter mapping matches.
  const sameOptionMapping=JSON.stringify(question.options||{})===JSON.stringify(cached.options||{});
  question.answerVerification=sameOptionMapping
   ?(cached.answer_verification||question.answerVerification||'unverified')
   :(question.answerVerification||'unverified');
 }
 const apiKey=process.env.GEMINI_API_KEY;
 const pending=enriched.map((question,index)=>({question,index}))
  .filter(({question})=>!question.topic||!question.explanation||!question.solutionSteps);
 if(apiKey&&pending.length){
 if(!pending.length)return enriched;
 const model=process.env.GEMINI_CBT_MODEL||'gemini-2.5-flash';
 const batches=[];
 for(let i=0;i<pending.length;i+=15)batches.push(pending.slice(i,i+15));
 const generateBatch=async(batch)=>{
  const questions=batch.map(({question,index})=>({
   index,prompt:String(question.prompt||'').slice(0,3500),options:question.options,
   providedCorrectAnswer:question.correctAnswer,suppliedExplanation:question.explanation||null,
   needsTopic:!question.topic,needsExplanation:!question.explanation,needsSteps:!question.solutionSteps
  }));
  const prompt=[
   'You are an experienced Nigerian secondary-school and entrance-exam teacher preparing student feedback.',
   'For each multiple-choice question, identify its precise curriculum topic and subtopic where possible.',
   'Independently check whether the supplied answer letter matches the question and options. Never change the supplied answer.',
   'If the supplied answer is wrong, ambiguous, or cannot be verified from the question, set answerVerified to false and do not invent an explanation.',
   'When explanation is needed and answerVerified is true, explain why the supplied answer is correct in clear student-friendly language.',
   'When solution steps are needed, provide a concise numbered worked solution. For calculations show formulas, substitutions, units and final result. For conceptual questions explain the relevant principle.',
   'Do not invent facts, formulas, topic names or missing details. If uncertain, use empty topic/subtopic and set answerVerified false.',
   'Return only valid JSON: an array of objects with index, topic, subtopic, answerVerified, explanation and solutionSteps.',
   'Questions: '+JSON.stringify(questions)
  ].join('\n\n');
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),25000);
  try{
   const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
    method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},
    body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',temperature:0.2,maxOutputTokens:12000}}),
    signal:controller.signal
   });
   if(!response.ok)throw new Error('Gemini returned HTTP '+response.status);
   const payload=await response.json();
   const raw=payload.candidates?.[0]?.content?.parts?.map(part=>part.text||'').join('')||'';
   const parsed=JSON.parse(raw);if(!Array.isArray(parsed))throw new Error('Invalid Gemini explanation payload');
   for(const item of parsed){
    const index=Number(item.index),target=enriched[index];
    if(!target||!batch.some(entry=>entry.index===index))continue;
    const original=pending.find(entry=>entry.index===index)?.question;if(!original)continue;
    if(!target.topic&&typeof item.topic==='string'&&item.topic.trim())target.topic=item.topic.trim().slice(0,120);
    if(!target.subtopic&&typeof item.subtopic==='string'&&item.subtopic.trim())target.subtopic=item.subtopic.trim().slice(0,120);
    if(item.answerVerified===true){
     target.answerVerification='verified_by_ai';
     if(!target.explanation&&typeof item.explanation==='string'&&item.explanation.trim()){target.explanation=item.explanation.trim().slice(0,5000);target.explanationSource='gemini_generated';}
     if(!target.solutionSteps&&typeof item.solutionSteps==='string'&&item.solutionSteps.trim()){target.solutionSteps=item.solutionSteps.trim().slice(0,5000);target.solutionSource='gemini_generated';}
    }else if(item.answerVerified===false)target.answerVerification='needs_review';
    if(target.topic&&!original.topic)target.topicSource='gemini_generated';
   }
  }finally{clearTimeout(timer);}
 };
 for(let i=0;i<batches.length;i+=2){
  await Promise.all(batches.slice(i,i+2).map(async batch=>{
   try{await generateBatch(batch);}
   catch(error){console.warn('CBT learning explanation generation skipped:',String(error?.message||'Gemini request failed').slice(0,180));}
  }));
 }
 }
 const cacheRows=enriched.filter(question=>question.contentFingerprint||question.id).map(question=>({
  content_fingerprint:explanationCacheKey(question),
  question_prompt:String(question.prompt||'').slice(0,5000),
  options:question.options||{},
  correct_answer:String(question.correctAnswer||''),
  topic:String(question.topic||'').slice(0,120),
  subtopic:String(question.subtopic||'').slice(0,120),
  explanation:String(question.explanation||'').slice(0,5000),
  solution_steps:String(question.solutionSteps||'').slice(0,5000),
  answer_verification:question.answerVerification||((question.explanationSource==='question_provider')?'verified_by_source':'unverified'),
  explanation_source:question.explanationSource||'',
  solution_source:question.solutionSource||'',
  topic_source:question.topicSource||'',
  source_provider:Array.isArray(question.sources)?question.sources.join(', ').slice(0,300):String(question.sourceProvider||'').slice(0,300),
  updated_at:new Date().toISOString(),
  last_used_at:new Date().toISOString()
 })).filter(row=>row.topic||row.subtopic||row.explanation||row.solution_steps);
 for(const row of cacheRows){
  try{
   const exists=cachedByFingerprint.has(row.content_fingerprint);
   if(exists){
    // Update only non-empty fields so a provider response without an explanation
    // can never erase a previously saved explanation.
    const update={updated_at:row.updated_at,last_used_at:row.last_used_at};
    for(const field of ['topic','subtopic','explanation','solution_steps','explanation_source','solution_source','topic_source']){
     if(row[field])update[field]=row[field];
    }
    if(row.answer_verification&&row.answer_verification!=='unverified')update.answer_verification=row.answer_verification;
    await db.from('upec_cbt_question_explanations').update(update).eq('content_fingerprint',row.content_fingerprint);
   }else{
    const {error}=await db.from('upec_cbt_question_explanations').insert(row);
    if(error&&error.code!=='23505')throw error;
   }
  }catch(error){
   console.error('CBT shared explanation cache write failed:',String(error?.message||'database error').slice(0,200));
  }
 }
 return enriched;
};
const buildTopicAnalysis=(snapshot,answers,previousSessions=[])=>{
 const grouped=new Map();
 for(const question of snapshot){
  const subject=String(question.subject||'unknown');
  const topic=String(question.topic||question.subtopic||'').trim()||'Topic not classified';
  const key=subject+'::'+topic.toLowerCase();
  if(!grouped.has(key))grouped.set(key,{subject,topic,total:0,correct:0,answered:0});
  const row=grouped.get(key);row.total++;
  const answer=answers?.[question.id];if(answer)row.answered++;
  if(answer===question.correctAnswer)row.correct++;
 }
 const previous=new Map();
 const comparedSubjects=new Set();
 for(const session of previousSessions){
  if(session.status!=='submitted')continue;
  const sessionQuestions=Array.isArray(session.question_snapshot)?session.question_snapshot:[];
  const subjectsInSession=new Set(sessionQuestions.map(question=>String(question.subject||'unknown')));
  for(const subject of subjectsInSession){
   if(comparedSubjects.has(subject))continue;
   comparedSubjects.add(subject);
   for(const question of sessionQuestions.filter(item=>String(item.subject||'unknown')===subject)){
    const topic=String(question.topic||question.subtopic||'').trim()||'Topic not classified';
    const key=subject+'::'+topic.toLowerCase();
    if(!previous.has(key))previous.set(key,{total:0,correct:0});
    const row=previous.get(key);row.total++;
    if(session.answers?.[question.id]===question.correctAnswer)row.correct++;
   }
  }
 }
 const topics=[...grouped.entries()].map(([key,row])=>{
  const percentage=row.total?Math.round(row.correct/row.total*100):0;
  const prior=previous.get(key);
  const previousPercentage=prior?.total?Math.round(prior.correct/prior.total*100):null;
  return {...row,percentage,previousPercentage,change:previousPercentage===null?null:percentage-previousPercentage,
   status:percentage>=75?'strong':percentage>=50?'improve':'weak',
   comparison:previousPercentage===null?'first_attempt':percentage>previousPercentage?'improved':percentage<previousPercentage?'declined':'unchanged'};
 });
 const subjects=[...new Set(topics.map(row=>row.subject))];
 return subjects.map(subject=>({subject,topics:topics.filter(row=>row.subject===subject)}));
};
const publicPracticeQuestion=({correctAnswer,providerIds,providerSources,...question})=>question;
const loadOwnedPracticeSession=async(id,studentId)=>{
 const {data,error}=await db.from('upec_cbt_practice_sessions').select('*').eq('id',id).eq('student_account_id',studentId).maybeSingle();
 if(error)throw error;
 return data;
};
const finalizePracticeSession=async(session,status='submitted',topicAnalysis=[],questionSnapshot=session.question_snapshot)=>{
 const answers=session.answers&&typeof session.answers==='object'?session.answers:{};
 const snapshot=Array.isArray(questionSnapshot)?questionSnapshot:[];
 const scoreSummary={...practiceScore(snapshot,answers),topicAnalysis};
 const submittedAt=new Date().toISOString();
 const {data,error}=await db.from('upec_cbt_practice_sessions').update({
  status,score_summary:scoreSummary,question_snapshot:snapshot,submitted_at:submittedAt,
  last_saved_at:submittedAt,updated_at:submittedAt
 }).eq('id',session.id).eq('student_account_id',session.student_account_id).eq('status','active').select('*').maybeSingle();
 if(error)throw error;
 return data||{...session,status,score_summary:scoreSummary,submitted_at:submittedAt};
};

router.post('/sessions',async(req,res)=>{
 try{
  // A student may have only one unsubmitted personal practice session at a time.
  // Enforce this on the server so direct API calls cannot bypass the UI.
  const {data:openSessions,error:openSessionError}=await db.from('upec_cbt_practice_sessions')
   .select('id,status,mode,question_count,timed,started_at')
   .eq('student_account_id',req.actor.sub).in('status',['active','paused'])
   .order('created_at',{ascending:false}).limit(1);
  if(openSessionError)throw openSessionError;
  if(openSessions?.length){
   const openSession=openSessions[0];
   return res.status(409).json({
    code:'UNSUBMITTED_SESSION_EXISTS',
    error:'You already have an unsubmitted practice session. Resume and submit it before starting another session.',
    session:{id:openSession.id,status:openSession.status,mode:openSession.mode,questionCount:openSession.question_count,timed:openSession.timed,startedAt:openSession.started_at}
   });
  }
  const body=req.body||{};
  const selectedSubjects=Array.isArray(body.subjects)?[...new Set(body.subjects.map(value=>String(value).toLowerCase()))]:[];
  const exam=String(body.exam||'utme').toLowerCase();
  const year=Number(body.year);
  const mode=body.mode==='revision'?'revision':'practice';
  const timed=body.timed===true;
  const durationMinutes=body.durationMinutes===undefined?null:Number(body.durationMinutes);
  if(exam==='utme'){
   if(year<YEAR_MIN||year>2026)return res.status(400).json({error:'Choose an available JAMB question year from the historical catalogue (up to 2026).'});
   if(selectedSubjects.length<1||selectedSubjects.length>4)return res.status(400).json({error:'Choose between one and four subjects for a practice session.'});
   if(timed&&selectedSubjects.length===4&&!selectedSubjects.includes('english'))return res.status(400).json({error:'A four-subject timed JAMB simulation must include Use of English.'});
   if(timed&&selectedSubjects.length===4&&durationMinutes!==120)return res.status(400).json({error:'The standard JAMB simulation uses 180 questions in 120 minutes.'});
  }else if(selectedSubjects.length<1||selectedSubjects.length>4){
   return res.status(400).json({error:'Choose between one and four subjects for this examination.'});
  }
  let questionCount=Number(body.questionCount);
  if(timed&&durationMinutes!==null){
   if(!Number.isInteger(durationMinutes)||durationMinutes<2||durationMinutes>480)return res.status(400).json({error:'Choose a duration between 2 minutes and 8 hours.'});
   questionCount=Math.floor(durationMinutes);
  }
  if(exam==='utme'&&timed)questionCount=selectedSubjects.length===4?180:(selectedSubjects[0]==='english'?60:40);
  if(!selectedSubjects.length||selectedSubjects.length>4||selectedSubjects.some(subject=>!subjects.has(subject))||
    !practiceExamAliases[exam]||!Number.isInteger(year)||year<YEAR_MIN||year>YEAR_MAX||
    !Number.isInteger(questionCount)||questionCount<1||questionCount>200)
   return res.status(400).json({error:'Choose at least one question for every selected subject, plus a valid examination year and question count.'});
  if(timed&&durationMinutes===null)questionCount=Number(body.questionCount);
  const standardJamb=exam==='utme'&&timed&&selectedSubjects.length===4&&durationMinutes===120;
  const durationSeconds=timed?(durationMinutes!==null?durationMinutes*60:(exam==='utme'?(standardJamb?120:selectedSubjects.reduce((sum,subject)=>sum+(subject==='english'?40:27),0))*60:questionCount*60)):null;
  const requested=exam==='utme'&&timed
   ?selectedSubjects.map(subject=>({subject,count:subject==='english'?60:40}))
   :selectedSubjects.map(subject=>({subject,count:questionCount}));
  const expectedTotalQuestionCount=requested.reduce((total,row)=>total+row.count,0);
  // Keep provider traffic sequential across subjects. The published UPEC
  // Question Bank remains available as a no-extra-cost fallback when providers fail. A full UTME paper can
  // require several paginated ALOC calls per subject; parallel fan-out was
  // triggering provider 429s and then making every subject appear unavailable.
  const fetched=[];
  for(const row of requested){
   const questions=await fetchPracticeSubjectQuestions({subject:row.subject,year,exam,needed:row.count});
   fetched.push({...row,questions});
  }
  const allQuestions=fetched.flatMap(row=>row.questions);
  const unique=deduplicateQuestions(allQuestions).questions;
  const {data:used,error:usageError}=await db.from('upec_cbt_question_usage')
   .select('content_fingerprint,last_attempted_at,reservation_expires_at').eq('student_account_id',req.actor.sub).limit(10000);
  if(usageError)throw usageError;
  const nowMs=Date.now();
  const previouslySeen=new Set((used||[]).filter(row=>row.last_attempted_at||(row.reservation_expires_at&&Date.parse(row.reservation_expires_at)>nowMs)).map(row=>row.content_fingerprint));
  const eligible=mode==='revision'?unique:unique.filter(question=>!previouslySeen.has(question.contentFingerprint));
  const selected=[];
  for(const request of requested){
   const candidates=eligible.filter(question=>question.subject===request.subject);
   selected.push(...candidates.slice(0,request.count));
  }
  if(selected.length!==expectedTotalQuestionCount){
   return res.status(409).json({
    code:'INSUFFICIENT_UNIQUE_QUESTIONS',
    error:'There are not enough new questions for this practice session. Choose another year or use Revision Mode.',
    requested:questionCount,available:selected.length,
    subjects:fetched.map(row=>({subject:row.subject,requested:row.count,available:eligible.filter(q=>q.subject===row.subject).length}))
   });
  }
  const sessionId=crypto.randomUUID();
  const now=new Date().toISOString();
  const subjectProgress=Object.fromEntries(requested.map(row=>[row.subject,{total:row.count,answered:0,completed:false}]));
  const {data:session,error:sessionError}=await db.from('upec_cbt_practice_sessions').insert({
   id:sessionId,student_account_id:req.actor.sub,mode,status:'active',timed,
   question_count:expectedTotalQuestionCount,duration_seconds:durationSeconds,
   deadline_at:timed?new Date(Date.now()+durationSeconds*1000).toISOString():null,
   question_snapshot:selected,answers:{},subject_progress:subjectProgress,current_question_index:0,
   started_at:now,last_saved_at:now,updated_at:now
  }).select('*').single();
  if(sessionError)throw sessionError;
  if(mode==='practice'){
   const {data:reservedCount,error:reserveError}=await db.rpc('upec_reserve_practice_questions',{
    p_student:req.actor.sub,p_session:sessionId,
    p_questions:selected.map(question=>({content_fingerprint:question.contentFingerprint,provider_ids:question.providerIds}))
   });
   if(reserveError||reservedCount!==selected.length){
    await db.from('upec_cbt_practice_sessions').delete().eq('id',sessionId).eq('student_account_id',req.actor.sub);
    if(reserveError)throw reserveError;
    return res.status(409).json({code:'QUESTIONS_ALREADY_USED',error:'Some questions were just used in another session. Please start again to receive a fresh set.'});
   }
  }
  res.status(201).json({session:{id:session.id,status:session.status,timed:session.timed,deadlineAt:session.deadline_at,questionCount:session.question_count,currentQuestionIndex:0,answers:{},subjectProgress:session.subject_progress,questions:selected.map(publicPracticeQuestion)}});
 }catch(error){
  console.error('CBT practice session creation failed:',error.message,JSON.stringify(error.providerErrors||[]));
  if(error.code==='QUESTION_PROVIDER_UNAVAILABLE'){
   const providerErrors=Array.isArray(error.providerErrors)?error.providerErrors:[];
   return res.status(502).json({
    code:error.code,
    error:'Unable to load questions. Please try again later or choose another subject or year.'
   });
  }
  res.status(error.status||503).json({error:error.status?error.message:'Could not start practice right now. Please try again.'});
 }
});
router.get('/sessions',async(req,res)=>{
 try{
  const limit=Math.min(50,Math.max(1,Number.parseInt(req.query.limit,10)||20));
  const {data,error}=await db.from('upec_cbt_practice_sessions')
   .select('id,mode,status,timed,question_count,duration_seconds,score_summary,subject_progress,started_at,submitted_at,last_saved_at')
   .eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(limit);
  if(error)throw error;
  res.json({sessions:data||[]});
 }catch(error){console.error('CBT practice history load failed:',error.message);res.status(503).json({error:'Could not load practice history right now.'});}
});
router.get('/sessions/:id',async(req,res)=>{
 try{
  if(!practiceUuid(req.params.id))return res.status(400).json({error:'Invalid practice session.'});
  const session=await loadOwnedPracticeSession(req.params.id,req.actor.sub);
  if(!session)return res.status(404).json({error:'Practice session not found.'});
  if(!['active','paused'].includes(session.status))return res.status(409).json({error:'This practice draft is no longer available to resume.'});
  const snapshot=Array.isArray(session.question_snapshot)?session.question_snapshot:[];
  res.json({session:{
   id:session.id,status:session.status,timed:session.timed,deadlineAt:session.deadline_at||null,
   questionCount:session.question_count,currentQuestionIndex:session.current_question_index||0,
   answers:session.answers&&typeof session.answers==='object'?session.answers:{},
   subjectProgress:session.subject_progress||{},lastSavedAt:session.last_saved_at||null,
   timedExpired:Boolean(session.timed&&session.deadline_at&&Date.parse(session.deadline_at)<=Date.now()),
   questions:snapshot.map(publicPracticeQuestion)
  }});
 }catch(error){console.error('CBT practice draft load failed:',error.message);res.status(503).json({error:'Could not restore this practice draft right now.'});}
});
router.put('/sessions/:id/save',async(req,res)=>{
 try{
  if(!practiceUuid(req.params.id))return res.status(400).json({error:'Invalid practice session.'});
  const {questionId,answer,currentQuestionIndex}=req.body||{};
  if(typeof questionId!=='string'||(answer!==null&&answer!==undefined&&!['A','B','C','D'].includes(answer)))return res.status(400).json({error:'Choose a valid question and answer.'});
  const index=currentQuestionIndex===undefined?0:Number(currentQuestionIndex);
  if(!Number.isInteger(index)||index<0||index>=500)return res.status(400).json({error:'Invalid question position.'});
  const {data,error}=await db.rpc('upec_save_practice_progress',{
   p_student:req.actor.sub,p_session:req.params.id,p_question_id:questionId,
   p_answer:['A','B','C','D'].includes(answer)?answer:null,p_question_index:index
  });
  if(error){
   if(/not found/i.test(error.message))return res.status(404).json({error:'Practice session not found.'});
   if(/expired/i.test(error.message))return res.status(409).json({error:'Practice time has ended. Your saved answers are safe.'});
   if(/not active|already submitted/i.test(error.message))return res.status(409).json({error:'This practice session is no longer active.'});
   if(/question|answer|option|position/i.test(error.message))return res.status(400).json({error:'This answer or question position is not valid.'});
   throw error;
  }
  res.json({saved:true,savedAt:data.savedAt,answers:data.answers});
 }catch(error){console.error('Practice autosave failed:',error.message);res.status(503).json({error:'Your answer could not be saved. Please keep this page open and reconnect.'});}
});
router.post('/sessions/:id/submit',async(req,res)=>{
 try{
  if(!practiceUuid(req.params.id))return res.status(400).json({error:'Invalid practice session.'});
  let session=await loadOwnedPracticeSession(req.params.id,req.actor.sub);
  if(!session)return res.status(404).json({error:'Practice session not found.'});
  if(session.status!=='active')return res.status(409).json({error:'This practice session has already been submitted.'});
  // Once a timed session reaches its server deadline, grade only answers
  // already persisted by autosave. Never accept a late client payload.
  const timedDeadlinePassed=Boolean(session.timed&&session.deadline_at&&Date.parse(session.deadline_at)<=Date.now());
  const submittedAnswers=timedDeadlinePassed?undefined:req.body?.answers;
  if(submittedAnswers!==undefined){
   if(!submittedAnswers||typeof submittedAnswers!=='object'||Array.isArray(submittedAnswers)||Object.keys(submittedAnswers).length>500)
    return res.status(400).json({error:'Invalid saved answers.'});
   const snapshot=Array.isArray(session.question_snapshot)?session.question_snapshot:[];
   const questionMap=new Map(snapshot.map(question=>[question.id,question]));
   for(const [questionId,answer] of Object.entries(submittedAnswers)){
    const question=questionMap.get(questionId);
    if(!question||!['A','B','C','D'].includes(answer)||!question.options?.[answer])
     return res.status(400).json({error:'One or more submitted answers do not belong to this practice session.'});
   }
   const subjectProgress={};
   for(const question of snapshot){
    const key=question.subject;
    subjectProgress[key]??={total:0,answered:0,completed:false};
    subjectProgress[key].total++;
    if(Object.prototype.hasOwnProperty.call(submittedAnswers,question.id))subjectProgress[key].answered++;
   }
   for(const row of Object.values(subjectProgress))row.completed=row.answered>=row.total;
   const {data:updated,error:updateError}=await db.from('upec_cbt_practice_sessions').update({
    answers:submittedAnswers,subject_progress:subjectProgress,
    current_question_index:Math.min(499,Math.max(0,Number(req.body?.currentQuestionIndex)||0)),
    last_saved_at:new Date().toISOString(),updated_at:new Date().toISOString()
   }).eq('id',session.id).eq('student_account_id',req.actor.sub).eq('status','active').select('*').maybeSingle();
   if(updateError)throw updateError;
   if(!updated)return res.status(409).json({error:'This practice session is no longer active.'});
   session=updated;
   const usageWrites=Object.entries(submittedAnswers).map(async([questionId])=>{
    const question=questionMap.get(questionId);
    const {error}=await db.rpc('upec_record_practice_answer',{
     p_student:req.actor.sub,p_session:session.id,
     p_fingerprint:question.contentFingerprint||question.id,
     p_provider_ids:Array.isArray(question.providerIds)?question.providerIds:[]
    });
    if(error)throw error;
   });
   await Promise.all(usageWrites);
  }
  const {data:previousSessions,error:previousError}=await db.from('upec_cbt_practice_sessions')
   .select('status,question_snapshot,answers,submitted_at')
   .eq('student_account_id',req.actor.sub).eq('status','submitted')
   .neq('id',session.id).order('submitted_at',{ascending:false}).limit(50);
  if(previousError)throw previousError;
  // Enrich missing explanations and topic labels once, then persist them with the attempt.
  const enrichedSnapshot=await enrichPracticeQuestionsWithGemini(session.question_snapshot||[]);
  const topicAnalysis=buildTopicAnalysis(enrichedSnapshot,session.answers,previousSessions||[]);
  session=await finalizePracticeSession(session,'submitted',topicAnalysis,enrichedSnapshot);
  await db.from('upec_cbt_question_usage').update({reservation_expires_at:new Date().toISOString()}).eq('student_account_id',req.actor.sub).eq('last_session_id',session.id).is('last_attempted_at',null);
  res.json({session:{id:session.id,status:session.status,submittedAt:session.submitted_at,score:session.score_summary,review:practiceReview(session.question_snapshot,session.answers)}});
 }catch(error){res.status(503).json({error:'Could not submit practice right now.'});}
});

export default router;
