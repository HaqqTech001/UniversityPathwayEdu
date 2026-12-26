import {studentBachsPayments} from './bachs-payments.js';
import {createStudentPaymentReceiptNumber} from './student-payment-receipt.js';
import crypto from 'node:crypto';
import utmeRoutes from './utme-routes.js';
import guardianRoutes from './guardian-routes.js';
import {Router} from 'express';
import {supabaseAdmin as db} from './db.js';
import {requireRole} from './security.js';
import {buildStudentJambProgramme} from './jamb-catalogue.js';
import {searchJambIbassInstitutions,getJambIbassProgrammes,jambIbassProviderConfigured} from './jamb-ibass-provider.js';
import {queueEmail,queuePush} from './notification-worker.js';
const router=Router();
router.use(requireRole('student'));
router.use(async(req,res,next)=>{
 try {
  const {data,error}=await db.from('local_accounts').select('verified_at').eq('id',req.actor.sub).maybeSingle();
  if(error)throw error;
  if(!data?.verified_at)return res.status(403).json({error:'Please verify your email before accessing your student account.'});
  next();
 } catch(error){next(error);}
});
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
router.get('/access',wrap(async(req,res)=>{
 const {data,error}=await db.from('local_student_applications').select('id').eq('account_id',req.actor.sub).eq('status','approved').limit(1);
 if(error)throw error;
 res.json({approved:Boolean(data?.length)});
}));
const attendanceDateInLagos=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const attendanceWeekday=(date)=>{const [y,m,d]=date.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).getUTCDay()||7;};
const attendanceDistanceMeters=(lat1,lon1,lat2,lon2)=>{const rad=v=>v*Math.PI/180,R=6371000,dLat=rad(lat2-lat1),dLon=rad(lon2-lon1),a=Math.sin(dLat/2)**2+Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(dLon/2)**2;return 2*R*Math.asin(Math.sqrt(a));};
const attendanceSchedule=async(accountId)=>{
 const {data:apps,error}=await db.from('local_student_applications').select('id,programme,submitted_at,form_data').eq('account_id',accountId).eq('status','approved').order('submitted_at',{ascending:false}).limit(20);
 if(error)throw error;
 if(!apps?.length)return {approved:false,programmeIds:[],approvedSince:null};
 const physicalApps=apps.filter(app=>app.form_data?.coachingMode!=='online');
 if(!physicalApps.length)return {approved:false,programmeIds:[],approvedSince:null};
 const programmeCodes=[...new Set(physicalApps.map(a=>a.programme).filter(Boolean))];
 const {data:programmes,error:programmeError}=await db.from('upec_academic_programmes').select('id,code,name').in('code',programmeCodes);
 if(programmeError)throw programmeError;
 // The application row has no updated_at column. Use the immutable approval
 // transition timestamp from the review audit so absences never predate approval.
 const applicationIds=physicalApps.map(app=>app.id);
 const {data:approvals,error:approvalError}=await db.from('local_application_reviews')
  .select('application_id,created_at')
  .in('application_id',applicationIds)
  .eq('new_status','approved')
  .order('created_at',{ascending:true});
 if(approvalError)throw approvalError;
 const approvedAtByApplication=new Map();
 for(const approval of approvals||[])if(!approvedAtByApplication.has(approval.application_id))approvedAtByApplication.set(approval.application_id,approval.created_at);
 const approvalDates=physicalApps.map(app=>approvedAtByApplication.get(app.id)).filter(Boolean).sort();
 // Legacy approvals without an audit timestamp begin counting from today (fail-safe).
 const approvedSince=approvalDates[0]||new Date().toISOString();
 return {approved:true,programmeIds:(programmes||[]).map(p=>p.id),approvedSince};
};
const attendanceDateAtUTC=(value)=>value.toISOString().slice(0,10);
const attendanceDateOffset=(date,offset)=>{const [y,m,d]=date.split('-').map(Number);return attendanceDateAtUTC(new Date(Date.UTC(y,m-1,d+offset)));};
const attendanceDateRange=(start,end)=>{
 const dates=[];const [sy,sm,sd]=start.split('-').map(Number),[ey,em,ed]=end.split('-').map(Number);
 for(let t=Date.UTC(sy,sm-1,sd),last=Date.UTC(ey,em-1,ed);t<=last;t+=86400000)dates.push(attendanceDateAtUTC(new Date(t)));
 return dates;
};
const attendanceCountsFor=(dates,records,today)=>{
 const byDate=new Map(records.map(row=>[row.attendance_date,row]));
 return dates.map(date=>{
  const weekday=attendanceWeekday(date),row=byDate.get(date),past=date<today;
  const present=Boolean(row&&['present','late'].includes(row.status));
  const absent=weekday>=1&&weekday<=5&&Boolean(row?.status==='absent'||(!row&&past));
  return {date,present:present?1:0,absent:absent?1:0};
 });
};
router.get('/attendance',wrap(async(req,res)=>{
 const date=attendanceDateInLagos(),weekday=attendanceWeekday(date);
 const schedule=await attendanceSchedule(req.actor.sub);
 if(!schedule.approved)return res.status(403).json({code:'ADMISSION_REQUIRED',error:'Attendance becomes available after your programme application is approved for an on-campus programme.'});
 const {data:records,error:recordsError}=await db.from('upec_academic_attendance').select('id,attendance_date,status,created_at,check_in_source,location_verified,location_accuracy_m,notes,programme_id,learning_mode').eq('student_id',req.actor.sub).order('attendance_date',{ascending:false}).limit(20000);
 if(recordsError)throw recordsError;
 const own=records||[];
 const configuredLatitude=process.env.ATTENDANCE_LATITUDE?.trim()||'',configuredLongitude=process.env.ATTENDANCE_LONGITUDE?.trim()||'';
 const configuredRadius=Number(process.env.ATTENDANCE_GEOFENCE_RADIUS_METERS||100),configuredAccuracy=Number(process.env.ATTENDANCE_MAX_ACCURACY_METERS||50);
 const locationConfigured=Boolean(configuredLatitude&&configuredLongitude&&Number.isFinite(Number(configuredLatitude))&&Number.isFinite(Number(configuredLongitude))&&Math.abs(Number(configuredLatitude))<=90&&Math.abs(Number(configuredLongitude))<=180&&Number.isFinite(configuredRadius)&&configuredRadius>0&&Number.isFinite(configuredAccuracy)&&configuredAccuracy>0);
 const configuredStart=process.env.ATTENDANCE_START_DATE?.trim()||'';
 const validStart=/^\d{4}-\d{2}-\d{2}$/.test(configuredStart)&&!Number.isNaN(Date.parse(configuredStart+'T00:00:00Z'));
 const trackingStart=validStart?configuredStart:null;
 const attendanceEnabled=process.env.ATTENDANCE_GEOFENCE_ENABLED==='true'&&locationConfigured&&trackingStart!==null&&date>=trackingStart;
 const earliest=schedule.approvedSince?String(schedule.approvedSince).slice(0,10):date;
 const attendanceStart=trackingStart&&trackingStart>earliest?trackingStart:earliest;
 const weekdaysToClose=attendanceEnabled&&trackingStart?attendanceDateRange(attendanceStart,attendanceDateOffset(date,-1)).filter(day=>{const d=attendanceWeekday(day);return d>=1&&d<=5&&!own.some(row=>row.attendance_date===day);}):[];
 if(weekdaysToClose.length&&schedule.programmeIds[0]){
  const absenceRows=weekdaysToClose.map(day=>({class_id:null,programme_id:schedule.programmeIds[0],learning_mode:'physical',student_id:req.actor.sub,attendance_date:day,status:'absent',notes:'Automatically marked absent because no attendance check-in was recorded before the day ended.'}));
  const inserted=await db.from('upec_academic_attendance').insert(absenceRows).select('id,attendance_date,status,created_at,check_in_source,location_verified,location_accuracy_m,notes,programme_id,learning_mode');
  if(inserted.error&&inserted.error.code!=='23505')throw inserted.error;
  if(inserted.data?.length){
   own.push(...inserted.data);
   const auditRows=inserted.data.map(row=>({attendance_id:row.id,actor_account_id:req.actor.sub,actor_role:'system',action:'created',new_status:'absent',reason:'Automatically closed a missed weekday attendance check-in.'}));
   const audit=await db.from('upec_academic_attendance_audit').insert(auditRows);
   if(audit.error)console.error('Automatic absence audit write failed:',audit.error.message);
  }
 }
 const todayRecord=own.find(row=>row.attendance_date===date)||null;
 const calendarStart=attendanceEnabled&&trackingStart?(attendanceStart<=date?attendanceStart:date):date;
 const allDates=attendanceDateRange(calendarStart,date);
 const countedDates=allDates.filter(day=>attendanceWeekday(day)>=1&&attendanceWeekday(day)<=6);
 const effective=attendanceCountsFor(countedDates,own,date);
 const present=effective.reduce((sum,item)=>sum+item.present,0),absent=effective.reduce((sum,item)=>sum+item.absent,0);
 const late=own.filter(row=>row.status==='late'&&countedDates.includes(row.attendance_date)).length;
 const [year,month]=date.split('-').map(Number);
 const monthStart=year+'-'+String(month).padStart(2,'0')+'-01',monthEnd=attendanceDateAtUTC(new Date(Date.UTC(year,month,0)));
 const monthDates=attendanceDateRange(monthStart,monthEnd).filter(day=>day>=calendarStart&&day<=date&&attendanceWeekday(day)!==7);
 const monthStats=attendanceCountsFor(monthDates,own,date).map(item=>({label:String(Number(item.date.slice(8,10))),present:item.present,absent:item.absent}));
 const mondayOffset=weekday===7?-6:1-weekday,weekStart=attendanceDateOffset(date,mondayOffset);
 const weekDates=attendanceDateRange(weekStart,attendanceDateOffset(weekStart,5)).filter(day=>day>=calendarStart),weekLabels=['Mon','Tue','Wed','Thu','Fri','Sat'];
 const weekStats=attendanceCountsFor(weekDates,own,date).map(item=>({label:weekLabels[(attendanceWeekday(item.date)+6)%7],present:item.present,absent:item.absent}));
 const yearStats=Array.from({length:12},(_,index)=>{
  const m=index+1,start=year+'-'+String(m).padStart(2,'0')+'-01',end=attendanceDateAtUTC(new Date(Date.UTC(year,m,0)));
  const days=attendanceDateRange(start,end).filter(day=>day>=calendarStart&&day<=date&&attendanceWeekday(day)!==7),counts=attendanceCountsFor(days,own,date);
  return {label:new Date(Date.UTC(year,index,1)).toLocaleDateString('en-NG',{month:'short',timeZone:'UTC'}),present:counts.reduce((sum,item)=>sum+item.present,0),absent:counts.reduce((sum,item)=>sum+item.absent,0)};
 });
 const nextAttendanceDate=attendanceDateOffset(date,weekday===6?2:1);
 res.json({date,weekday,todayScheduled:weekday>=1&&weekday<=6,todayRecord,attendanceEnabled,locationConfigured,locationName:'University Pathway Educational Consult',locationAddress:'FG9J+3C5, Oko Erin, Ilorin, Kwara State, Nigeria',geofenceRadiusMeters:configuredRadius,maxLocationAccuracyMeters:configuredAccuracy,scheduleDays:[1,2,3,4,5,6],todaySchedule:[],nextAttendanceDate,punctualityCutoff:'08:30',metrics:{present,late,absent,percentage:present+absent?Math.round(present/(present+absent)*100):0,eligibleDays:present+absent},analytics:{week:weekStats,month:monthStats,year:yearStats},history:own.filter(row=>attendanceWeekday(row.attendance_date)!==7)});
}));
router.post('/attendance/check-in',wrap(async(req,res)=>{
 const date=attendanceDateInLagos(),weekday=attendanceWeekday(date),{latitude,longitude,accuracy}=req.body||{};
 const schedule=await attendanceSchedule(req.actor.sub);
 if(!schedule.approved)return res.status(403).json({code:'ADMISSION_REQUIRED',error:'Attendance becomes available after your programme application is approved.'});
 if(weekday===7)return res.status(409).json({code:'SUNDAY_CLOSED',error:'Sunday is a rest day. Attendance resumes on Monday.'});
 if(weekday<1||weekday>6)return res.status(409).json({code:'NOT_SCHEDULED',error:'Attendance is not available today.'});
 if(!schedule.programmeIds[0])return res.status(409).json({code:'PROGRAMME_NOT_READY',error:'Your approved programme record is not ready for attendance. Please contact the school office.'});
 const lat=Number(process.env.ATTENDANCE_LATITUDE),lon=Number(process.env.ATTENDANCE_LONGITUDE);
 const radius=Number(process.env.ATTENDANCE_GEOFENCE_RADIUS_METERS||100),maxAccuracy=Number(process.env.ATTENDANCE_MAX_ACCURACY_METERS||50),configuredStart=process.env.ATTENDANCE_START_DATE?.trim()||'';
 const validStart=/^\d{4}-\d{2}-\d{2}$/.test(configuredStart)&&!Number.isNaN(Date.parse(configuredStart+'T00:00:00Z'))&&new Date(configuredStart+'T00:00:00Z').toISOString().slice(0,10)===configuredStart;
 if(process.env.ATTENDANCE_GEOFENCE_ENABLED!=='true'||!validStart||date<configuredStart||!process.env.ATTENDANCE_LATITUDE?.trim()||!process.env.ATTENDANCE_LONGITUDE?.trim()||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||!Number.isFinite(radius)||radius<=0||!Number.isFinite(maxAccuracy)||maxAccuracy<=0)return res.status(503).json({code:'LOCATION_NOT_CONFIGURED',error:'On-campus attendance is being prepared. Location verification will be available once the school pin and attendance start date have been configured.'});
 if(typeof latitude!=='number'||typeof longitude!=='number'||typeof accuracy!=='number'||!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy)||latitude< -90||latitude>90||longitude< -180||longitude>180||accuracy<=0||accuracy>maxAccuracy)return res.status(400).json({code:'LOCATION_ACCURACY',error:'We could not get a reliable location. Please enable precise location and try again.'});
 const distance=attendanceDistanceMeters(lat,lon,latitude,longitude);
 if(distance+accuracy>radius)return res.status(403).json({code:'OUTSIDE_CAMPUS',error:'You need to be at Pathway before you can mark today’s attendance.'});
 const existing=await db.from('upec_academic_attendance').select('id,attendance_date,status,created_at').eq('student_id',req.actor.sub).eq('attendance_date',date).maybeSingle();
 if(existing.error)throw existing.error;
 if(existing.data)return res.status(409).json({code:'ALREADY_MARKED',error:'Your attendance has already been marked for today.',attendance:existing.data});
 const localTimeParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const localHour=Number(localTimeParts.find(part=>part.type==='hour')?.value||0),localMinute=Number(localTimeParts.find(part=>part.type==='minute')?.value||0);
 const status=localHour*60+localMinute<510?'present':'late';
 const {data:record,error}=await db.from('upec_academic_attendance').insert({
  class_id:null,programme_id:schedule.programmeIds[0],learning_mode:'physical',
  student_id:req.actor.sub,attendance_date:date,status,notes:'Student self check-in; on-campus location verified. Punctuality: '+(status==='present'?'on time':'late')+'.',
  check_in_source:'student',location_verified:true,latitude,longitude,location_accuracy_m:accuracy
 }).select('id,attendance_date,status,created_at,location_verified,location_accuracy_m').single();
 if(error?.code==='23505')return res.status(409).json({code:'ALREADY_MARKED',error:'Your attendance has already been marked for today.'});
 if(error)throw error;
 const audit=await db.from('upec_academic_attendance_audit').insert({attendance_id:record.id,actor_account_id:req.actor.sub,actor_role:'student',action:'created',new_status:status,reason:'Verified student self check-in; punctuality status: '+status+'.'});
 if(audit.error)console.error('Attendance audit write failed:',audit.error.message);
 res.status(201).json({message:status==='present'?'Attendance marked successfully. You’re present and punctual! Great job showing up today.':'Attendance marked successfully. You’re present, but your check-in was after 8:30 a.m. and is recorded as late.',attendance:record});
}));

// An account holder is an applicant until at least one programme application is approved.
// Restrict learning, examinations and accommodation to admitted students at API level.
const admissionOnly=/^\/(?:practice(?:\/|$)|assessments(?:\/|$)|assessment-results(?:\/|$)|learning\/resources(?:\/|$)|hostel(?:\/|$)|documents(?:\/|$)|documents\/[^/]+\/view(?:\/|$)|applications\/[^/]+\/documents(?:\/|$))/;
router.use(async(req,res,next)=>{
 if(!admissionOnly.test(req.path))return next();
 try{
  const {data,error}=await db.from('local_student_applications').select('id').eq('account_id',req.actor.sub).eq('status','approved').limit(1);
  if(error)throw error;
  if(!data?.length)return res.status(403).json({code:'ADMISSION_REQUIRED',error:'This feature becomes available after UPEC approves your programme application.'});
  next();
 }catch(error){next(error);}
});

router.get('/finance/bank-account',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_bank_accounts').select('bank_name,account_number,account_name').eq('is_active',true).maybeSingle();
 if(error)throw error;res.json({account:data||null});
}));
router.use('/finance/bachs',studentBachsPayments);
router.use('/practice',utmeRoutes);
router.use('/guardian',guardianRoutes);
// Published institutional assessments: never send answer keys or explanations.
router.get('/assessments',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_assessments').select('id,subject_id,title,duration_minutes,status,created_at,opens_at,closes_at,restricted').eq('status','published').order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 const now=Date.now();
 const {data:eligible,error:eligibleError}=await db.from('upec_assessment_eligibility').select('assessment_id').eq('student_account_id',req.actor.sub);
 if(eligibleError)throw eligibleError;
 const assigned=new Set((eligible||[]).map(row=>row.assessment_id));
 res.json({assessments:(data||[]).filter(a=>(!a.opens_at||Date.parse(a.opens_at)<=now)&&(!a.closes_at||Date.parse(a.closes_at)>now)&&(!a.restricted||assigned.has(a.id))).map(({restricted,...a})=>a)});
}));
const validUuid=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value);
const stableAssessmentHash=value=>crypto.createHash('sha256').update(String(value)).digest('hex');
const assessmentOptionPermutation=(attemptId,questionId,options)=>{
 const letters=['A','B','C','D'];
 const canonical=letters.filter(letter=>Object.prototype.hasOwnProperty.call(options||{},letter));
 const randomized=[...canonical].sort((a,b)=>stableAssessmentHash(attemptId+':'+questionId+':option:'+a).localeCompare(stableAssessmentHash(attemptId+':'+questionId+':option:'+b)));
 const displayToCanonical={},canonicalToDisplay={},displayOptions={};
 randomized.forEach((original,index)=>{
  const display=letters[index];
  displayToCanonical[display]=original;
  canonicalToDisplay[original]=display;
  displayOptions[display]=options[original];
 });
 return {displayToCanonical,canonicalToDisplay,displayOptions};
};
const orderAssessmentQuestions=(links,attemptId,shuffle)=>shuffle?[...links].sort((a,b)=>stableAssessmentHash(attemptId+':question:'+a.question_id).localeCompare(stableAssessmentHash(attemptId+':question:'+b.question_id))):links;
const normalizeAssessmentAnswers=({answers,attemptId,questions,shuffleOptions})=>{
 if(!shuffleOptions)return answers;
 const byId=new Map((questions||[]).map(question=>[question.id,question]));
 return Object.fromEntries(Object.entries(answers).map(([questionId,displayLetter])=>{
  const question=byId.get(questionId);
  if(!question)return [questionId,displayLetter];
  const permutation=assessmentOptionPermutation(attemptId,questionId,question.options||{});
  return [questionId,permutation.displayToCanonical[displayLetter]||displayLetter];
 }));
};
const displayAssessmentAnswers=({answers,attemptId,questions,shuffleOptions})=>{
 if(!shuffleOptions)return answers;
 const byId=new Map((questions||[]).map(question=>[question.id,question]));
 return Object.fromEntries(Object.entries(answers).map(([questionId,canonicalLetter])=>{
  const question=byId.get(questionId);
  if(!question)return [questionId,canonicalLetter];
  const permutation=assessmentOptionPermutation(attemptId,questionId,question.options||{});
  return [questionId,permutation.canonicalToDisplay[canonicalLetter]||canonicalLetter];
 }));
};
router.post('/assessments/:id/start',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid assessment ID.'});
 const {data:assessment,error:assessmentError}=await db.from('upec_assessments').select('id,question_source,status,opens_at,closes_at').eq('id',req.params.id).maybeSingle();
 if(assessmentError)throw assessmentError;
 if(!assessment||assessment.status!=='published')return res.status(404).json({error:'Assessment is unavailable.'});
 if(assessment.opens_at&&Date.parse(assessment.opens_at)>Date.now())return res.status(409).json({error:'This examination has not opened yet.'});
 if(assessment.closes_at&&Date.parse(assessment.closes_at)<=Date.now())return res.status(409).json({error:'This examination is closed.'});
 const {data:attemptId,error}=assessment.question_source==='external_provider'
  ?await db.rpc('upec_begin_external_cbt_assessment',{p_assessment:req.params.id,p_student:req.actor.sub})
  :await db.rpc('upec_begin_assessment',{p_assessment:req.params.id,p_student:req.actor.sub});
 if(error?.code==='P0002')return res.status(404).json({error:'Assessment is unavailable.'});
 if(error?.code==='42501')return res.status(403).json({error:'You are not assigned to this assessment.'});
 if(error)throw error;
 res.json({attemptId});
}));
router.get('/assessments/attempts/:id',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid attempt ID.'});
 const {data:attempt,error}=await db.from('upec_assessment_attempts').select('id,assessment_id,started_at,expires_at,submitted_at,score,total_questions,answers,paper_id,save_revision').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!attempt)return res.status(404).json({error:'Attempt not found.'});
 if(!attempt.submitted_at&&Date.now()>Date.parse(attempt.expires_at)+30000){
  const {error:expiryError}=await db.rpc('upec_finalize_expired_attempts',{p_student:req.actor.sub});
  if(expiryError)throw expiryError;
  return res.status(409).json({error:'Time expired. This attempt was finalized with unanswered questions.'});
 }
 if(attempt.submitted_at){
  const {data:exam,error:examError}=await db.from('upec_assessments').select('status,closes_at,hide_score_until_closed,results_published_at,question_source').eq('id',attempt.assessment_id).maybeSingle();
  if(examError)throw examError;
  const examEnded=Boolean(exam&&(exam.status==='closed'||(exam.closes_at&&Date.parse(exam.closes_at)<=Date.now())));
  const scoreHidden=Boolean(exam?.hide_score_until_closed&&!examEnded)||(exam?.question_source==='external_provider'&&!exam?.results_published_at);
  return res.json({attempt:{id:attempt.id,submittedAt:attempt.submitted_at,score:scoreHidden?null:attempt.score,totalQuestions:scoreHidden?null:attempt.total_questions,scorePending:scoreHidden}});
 }
 if(attempt.paper_id){
  const {data:paper,error:paperError}=await db.from('upec_cbt_exam_papers').select('id,question_snapshot,question_count').eq('id',attempt.paper_id).eq('status','published').maybeSingle();
  if(paperError)throw paperError;
  if(!paper)return res.status(409).json({error:'The examination paper is unavailable.'});
  const {data:exam,error:examError}=await db.from('upec_assessments').select('shuffle_questions,shuffle_options').eq('id',attempt.assessment_id).maybeSingle();
  if(examError)throw examError;
  const snapshot=Array.isArray(paper.question_snapshot)?paper.question_snapshot:[];
  const order=exam?.shuffle_questions?[...snapshot].sort((a,b)=>stableAssessmentHash(attempt.id+':question:'+a.id).localeCompare(stableAssessmentHash(attempt.id+':question:'+b.id))):snapshot;
  const visibleQuestions=order.map(q=>{
   if(!exam?.shuffle_options)return {id:q.id,subject:q.subject,subjectName:q.subjectName,prompt:q.prompt,options:q.options,imageUrl:q.imageUrl};
   const permutation=assessmentOptionPermutation(attempt.id,q.id,q.options||{});
   return {id:q.id,subject:q.subject,subjectName:q.subjectName,prompt:q.prompt,options:permutation.displayOptions,imageUrl:q.imageUrl};
  });
  const answers=attempt.answers&&typeof attempt.answers==='object'?attempt.answers:{};
  const visibleAnswers=exam?.shuffle_options?displayAssessmentAnswers({answers,attemptId:attempt.id,questions:snapshot,shuffleOptions:true}):answers;
  return res.json({attempt:{id:attempt.id,startedAt:attempt.started_at,expiresAt:attempt.expires_at,answers:visibleAnswers,paperId:paper.id,questionSource:'external_provider',saveRevision:attempt.save_revision||0},questions:visibleQuestions});
 }
 if(Date.now()>Date.parse(attempt.expires_at))return res.status(409).json({error:'This examination has expired. Answer review is unavailable after the deadline.',expiresAt:attempt.expires_at});
 const {data:exam,error:examError}=await db.from('upec_assessments').select('shuffle_questions,shuffle_options').eq('id',attempt.assessment_id).maybeSingle();
 if(examError)throw examError;
 const {data:links,error:linkError}=await db.from('upec_assessment_questions').select('question_id,position').eq('assessment_id',attempt.assessment_id).order('position').limit(500);
 if(linkError)throw linkError;
 const {data:questions,error:questionError}=await db.from('upec_teacher_questions').select('id,prompt,options').in('id',(links||[]).map(l=>l.question_id));
 if(questionError)throw questionError;
 const byId=new Map((questions||[]).map(q=>[q.id,q]));
 const orderedLinks=orderAssessmentQuestions(links||[],attempt.id,Boolean(exam?.shuffle_questions));
 const savedAnswers=attempt.answers&&typeof attempt.answers==='object'&&!Array.isArray(attempt.answers)?attempt.answers:{};
 const visibleAnswers=displayAssessmentAnswers({answers:savedAnswers,attemptId:attempt.id,questions:questions||[],shuffleOptions:Boolean(exam?.shuffle_options)});
 const visibleQuestions=orderedLinks.map(link=>{
  const question=byId.get(link.question_id);
  if(!question)return null;
  if(!exam?.shuffle_options)return question;
  return {...question,options:assessmentOptionPermutation(attempt.id,question.id,question.options||{}).displayOptions};
 }).filter(Boolean);
 res.json({attempt:{id:attempt.id,startedAt:attempt.started_at,expiresAt:attempt.expires_at,answers:visibleAnswers,saveRevision:attempt.save_revision||0},questions:visibleQuestions});
}));
router.put('/assessments/attempts/:id/telemetry',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid attempt ID.'});
 const currentQuestionIndex=req.body?.currentQuestionIndex;
 const event=req.body?.event||'heartbeat';
 if(currentQuestionIndex!==undefined&&(!Number.isInteger(currentQuestionIndex)||currentQuestionIndex<0||currentQuestionIndex>500))return res.status(400).json({error:'Invalid current question index.'});
 if(!['heartbeat','tab-focus-lost','connection_restored'].includes(event))return res.status(400).json({error:'Unsupported telemetry event.'});
 const {data,error}=await db.rpc('upec_record_cbt_heartbeat',{
  p_attempt:req.params.id,
  p_student:req.actor.sub,
  p_current_question_index:currentQuestionIndex??null,
  p_event:event
 });
 if(error){
  if(/not found/i.test(error.message))return res.status(404).json({error:'Attempt not found.'});
  if(/expired|deadline/i.test(error.message))return res.status(409).json({error:'The examination time has expired.'});
  if(/submitted/i.test(error.message))return res.status(409).json({error:'This examination has already been submitted.'});
  throw error;
 }
 res.json({recorded:true,recordedAt:data.recordedAt,graceAppliedSeconds:data.graceAppliedSeconds||0,expiresAt:data.expiresAt});
}));
router.get('/assessments/attempts/:id/media-signals',wrap(async(req,res)=>{
 const id=req.params.id;
 if(!validUuid(id))return res.status(400).json({error:'Invalid attempt ID.'});
 await db.from('upec_cbt_media_signals').delete().lt('expires_at',new Date().toISOString());
 const attempt=await db.from('upec_assessment_attempts').select('id').eq('id',id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(attempt.error)throw attempt.error;
 if(!attempt.data)return res.status(404).json({error:'Attempt not found.'});
 const after=typeof req.query.after==='string'&&Number.isFinite(Date.parse(req.query.after))?req.query.after:'1970-01-01T00:00:00.000Z';
 const result=await db.from('upec_cbt_media_signals').select('id,sender_role,message_type,payload,created_at').eq('attempt_id',id).eq('recipient_account_id',req.actor.sub).gt('created_at',after).gt('expires_at',new Date().toISOString()).order('created_at',{ascending:true}).limit(50);
 if(result.error)throw result.error;
 res.json({signals:result.data||[]});
}));
router.post('/assessments/attempts/:id/media-signals',wrap(async(req,res)=>{
 const id=req.params.id,messageType=req.body?.messageType,payload=req.body?.payload;
 if(!validUuid(id)||!['offer','answer','ice-candidate','hangup'].includes(messageType)||!payload||typeof payload!=='object'||Array.isArray(payload)||Buffer.byteLength(JSON.stringify(payload))>60000)return res.status(400).json({error:'Invalid media signal.'});
 const {data:attempt,error:attemptError}=await db.from('upec_assessment_attempts').select('id,assessment_id,submitted_at').eq('id',id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(attemptError)throw attemptError;
 if(!attempt)return res.status(404).json({error:'Attempt not found.'});
 if(attempt.submitted_at)return res.status(409).json({error:'Examination ended.'});
 const {data:exam,error:examError}=await db.from('upec_assessments').select('id,created_by').eq('id',attempt.assessment_id).maybeSingle();
 if(examError)throw examError;
 if(!exam?.created_by)return res.status(409).json({error:'The examination supervisor is not available for live monitoring.'});
 const {data:staff,error:staffError}=await db.from('local_staff_members').select('account_id,role,active').eq('account_id',exam.created_by).maybeSingle();
 if(staffError)throw staffError;
 if(!staff?.active||!['super_admin','admin','teacher','cbt_manager'].includes(staff.role))return res.status(409).json({error:'The examination supervisor is not available for live monitoring.'});
 const saved=await db.from('upec_cbt_media_signals').insert({attempt_id:id,sender_account_id:req.actor.sub,sender_role:'student',recipient_account_id:staff.account_id,message_type,payload,expires_at:new Date(Date.now()+600000).toISOString()}).select('id,created_at').single();
 if(saved.error)throw saved.error;
 res.status(201).json({signal:saved.data});
}));
router.put('/assessments/attempts/:id/media-status',wrap(async(req,res)=>{
 const id=req.params.id;
 if(!validUuid(id))return res.status(400).json({error:'Invalid attempt ID.'});
 const kind=req.body&&req.body.kind;
 const status=req.body&&req.body.status;
 const allowed=['requested','active','stopped','denied','unsupported'];
 if((kind!=='camera'&&kind!=='screen_share')||!allowed.includes(status))return res.status(400).json({error:'Invalid monitoring status.'});
 const found=await db.from('upec_assessment_attempts').select('id,submitted_at').eq('id',id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(found.error)throw found.error;
 if(!found.data)return res.status(404).json({error:'Attempt not found.'});
 if(found.data.submitted_at)return res.status(409).json({error:'This examination has already been submitted.'});
 const now=new Date().toISOString();
 const column=kind==='camera'?'camera_status':'screen_share_status';
 const consent=kind==='camera'?'camera_consent_at':'screen_share_consent_at';
 const values={attempt_id:id,media_status_updated_at:now}; values[column]=status;
 if(status==='requested'||status==='active')values[consent]=now;
 const saved=await db.from('upec_assessment_telemetry').upsert(values,{onConflict:'attempt_id'});
 if(saved.error)throw saved.error;
 const eventType=kind==='camera'?(status==='active'?'camera_started':'camera_stopped'):(status==='active'?'screen_share_started':'screen_share_stopped');
 const logged=await db.from('upec_cbt_attempt_events').insert({attempt_id:id,event_type:eventType,event_data:{kind:kind,status:status,source:'student_browser'},occurred_at:now});
 if(logged.error)throw logged.error;
 res.json({recorded:true,kind:kind,status:status,recordedAt:now});
}));
router.put('/assessments/attempts/:id/answers',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid attempt ID.'});
 const answers=req.body?.answers;
 if(!answers||typeof answers!=='object'||Array.isArray(answers)||Object.keys(answers).length>500||!Object.values(answers).every(value=>['A','B','C','D'].includes(value)))return res.status(400).json({error:'Invalid saved answers.'});
 const now=new Date().toISOString();
 const {data:attempt,error:attemptError}=await db.from('upec_assessment_attempts').select('id,assessment_id,expires_at,submitted_at,paper_id').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(attemptError)throw attemptError;
 if(!attempt)return res.status(404).json({error:'Attempt not found.'});
 if(attempt.submitted_at)return res.status(409).json({error:'This examination has already been submitted.'});
 if(Date.parse(attempt.expires_at)<=Date.now())return res.status(409).json({error:'The examination time has expired.'});
 const {data:exam,error:examError}=await db.from('upec_assessments').select('shuffle_options,question_source').eq('id',attempt.assessment_id).maybeSingle();
 if(examError)throw examError;
 let allowed=new Set(),optionQuestions=[];
 if(attempt.paper_id||exam?.question_source==='external_provider'){
  const {data:paper,error:paperError}=await db.from('upec_cbt_exam_papers').select('question_snapshot').eq('id',attempt.paper_id).eq('status','published').maybeSingle();
  if(paperError)throw paperError;
  if(!paper)return res.status(409).json({error:'The examination paper is unavailable.'});
  const snapshot=Array.isArray(paper.question_snapshot)?paper.question_snapshot:[];
  allowed=new Set(snapshot.map(q=>q.id));
  optionQuestions=snapshot.map(q=>({id:q.id,options:q.options||{}}));
 }else{
  const {data:links,error:linksError}=await db.from('upec_assessment_questions').select('question_id').eq('assessment_id',attempt.assessment_id).limit(500);
  if(linksError)throw linksError;
  const questionIds=(links||[]).map(link=>link.question_id);
  allowed=new Set(questionIds);
  const {data:questions,error:questionError}=await db.from('upec_teacher_questions').select('id,subject_id,options').in('id',questionIds);
  if(questionError)throw questionError;
  optionQuestions=questions||[];
 }
 if(Object.keys(answers).some(questionId=>!allowed.has(questionId)))return res.status(400).json({error:'An answer does not belong to this examination.'});
 let canonicalAnswers=answers;
 if(exam?.shuffle_options&&Object.keys(answers).length){
  canonicalAnswers=normalizeAssessmentAnswers({answers,attemptId:attempt.id,questions:optionQuestions,shuffleOptions:true});
 }
 if(attempt.paper_id){
  const {data:paper,error:paperError}=await db.from('upec_cbt_exam_papers').select('question_snapshot').eq('id',attempt.paper_id).eq('status','published').maybeSingle();
  if(paperError)throw paperError;if(!paper)return res.status(409).json({error:'The examination paper is unavailable.'});
  const snapshot=Array.isArray(paper.question_snapshot)?paper.question_snapshot:[];
  const subjectProgress={};
  for(const question of snapshot){const key=question.subject||'general';subjectProgress[key]??={total:0,answered:0,completed:false};subjectProgress[key].total++;if(canonicalAnswers[question.id])subjectProgress[key].answered++;}
  Object.values(subjectProgress).forEach(row=>{row.completed=row.answered>=row.total;});
  const {data:saveResult,error:saveError}=await db.rpc('upec_save_cbt_attempt_progress',{
   p_attempt:attempt.id,p_student:req.actor.sub,p_answers:canonicalAnswers,
   p_current_question_index:Number.isInteger(req.body?.currentQuestionIndex)?req.body.currentQuestionIndex:0,
   p_subject_progress:subjectProgress,p_save_revision:Number.isSafeInteger(req.body?.saveRevision)?req.body.saveRevision:0
  });
  if(saveError?.code==='P0002')return res.status(404).json({error:'Attempt not found.'});
  if(saveError?.code==='22023')return res.status(409).json({error:saveError.message});
  if(saveError)throw saveError;
  return res.json({saved:Boolean(saveResult?.saved),stale:Boolean(saveResult?.stale),saveRevision:saveResult?.saveRevision||0,savedAt:saveResult?.savedAt||now});
 }
 const subjectProgress={};
 for(const question of optionQuestions){
  const key=question.subject_id||'general';
  subjectProgress[key]??={total:0,answered:0,completed:false};
  subjectProgress[key].total++;
  if(canonicalAnswers[question.id])subjectProgress[key].answered++;
 }
 Object.values(subjectProgress).forEach(row=>{row.completed=row.answered>=row.total;});
 const {data:saveResult,error}=await db.rpc('upec_save_cbt_attempt_progress',{
  p_attempt:attempt.id,p_student:req.actor.sub,p_answers:canonicalAnswers,
  p_current_question_index:Number.isInteger(req.body?.currentQuestionIndex)?req.body.currentQuestionIndex:0,
  p_subject_progress:subjectProgress,p_save_revision:Number.isSafeInteger(req.body?.saveRevision)?req.body.saveRevision:0
 });
 if(error?.code==='P0002')return res.status(404).json({error:'Attempt not found.'});
 if(error?.code==='22023'||error?.code==='40001')return res.status(409).json({error:error.message});
 if(error)throw error;
 res.json({saved:Boolean(saveResult?.saved),stale:Boolean(saveResult?.stale),saveRevision:saveResult?.saveRevision||0,savedAt:saveResult?.savedAt||now});
}));
router.post('/assessments/attempts/:id/submit',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid attempt ID.'});
 const answers=req.body?.answers;
 if(!answers||typeof answers!=='object'||Array.isArray(answers)||Object.keys(answers).length>500||!Object.values(answers).every(value=>['A','B','C','D'].includes(value)))return res.status(400).json({error:'Invalid answers.'});
 const {data:attempt,error:attemptError}=await db.from('upec_assessment_attempts').select('id,assessment_id,paper_id,save_revision').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(attemptError)throw attemptError;
 if(!attempt)return res.status(404).json({error:'Attempt not found.'});
 const {data:exam,error:examError}=await db.from('upec_assessments').select('status,closes_at,hide_score_until_closed,shuffle_options,question_source,results_published_at').eq('id',attempt.assessment_id).maybeSingle();
 if(examError)throw examError;
 let canonicalAnswers=answers,optionQuestions=[];
 if(attempt.paper_id||exam?.question_source==='external_provider'){
  const {data:paper,error:paperError}=await db.from('upec_cbt_exam_papers').select('question_snapshot').eq('id',attempt.paper_id).eq('status','published').maybeSingle();
  if(paperError)throw paperError;if(!paper)return res.status(409).json({error:'The examination paper is unavailable.'});
  const snapshot=Array.isArray(paper.question_snapshot)?paper.question_snapshot:[];
  const allowed=new Set(snapshot.map(q=>q.id));
  if(Object.keys(answers).some(questionId=>!allowed.has(questionId)))return res.status(400).json({error:'An answer does not belong to this examination.'});
  optionQuestions=snapshot.map(q=>({id:q.id,options:q.options||{}}));
 }else if(exam?.shuffle_options&&Object.keys(answers).length){
  const {data:questions,error:questionError}=await db.from('upec_teacher_questions').select('id,options').in('id',Object.keys(answers));
  if(questionError)throw questionError;optionQuestions=questions||[];
 }
 if(exam?.shuffle_options&&Object.keys(answers).length){
  canonicalAnswers=normalizeAssessmentAnswers({answers,attemptId:attempt.id,questions:optionQuestions,shuffleOptions:true});
 }
 const rpcName=attempt.paper_id?'upec_submit_external_cbt_assessment':'upec_submit_assessment';
 const requestedRevision=req.body?.saveRevision;
 const useSavedAnswers=req.body?.useSavedAnswers===true;
 if(!Number.isSafeInteger(requestedRevision)||requestedRevision<0)return res.status(400).json({error:'Save your latest answers before submitting.'});
 const {data,error}=await db.rpc(rpcName,{p_attempt:req.params.id,p_student:req.actor.sub,p_answers:canonicalAnswers,p_save_revision:requestedRevision,p_use_saved_answers:useSavedAnswers});
 if(error?.code==='P0002')return res.status(404).json({error:'Attempt not found.'});
 if(error?.code==='22023'&&/deadline passed/i.test(error.message)){
  const {error:expiryError}=await db.rpc('upec_finalize_expired_attempts',{p_student:req.actor.sub});
  if(expiryError)throw expiryError;
  const {data:expired,error:expiredError}=await db.from('upec_assessment_attempts').select('id,score,total_questions,submitted_at').eq('id',attempt.id).eq('student_account_id',req.actor.sub).maybeSingle();
  if(expiredError)throw expiredError;
  if(expired?.submitted_at)return res.json({result:{attemptId:expired.id,score:null,totalQuestions:null,scorePending:true,submittedAt:expired.submitted_at}});
 }
 if(error?.code==='22023'||error?.code==='40001')return res.status(409).json({error:error.message});
 if(error)throw error;
 const result=data?.[0];
 const examEnded=Boolean(exam&&(exam.status==='closed'||(exam.closes_at&&Date.parse(exam.closes_at)<=Date.now())));
 const scoreHidden=Boolean(exam?.hide_score_until_closed&&!examEnded)||(exam?.question_source==='external_provider'&&!exam?.results_published_at);
 res.json({result:{attemptId:result.attempt_id,score:scoreHidden?null:result.correct_count,totalQuestions:scoreHidden?null:result.question_count,scorePending:scoreHidden,submittedAt:result.submitted_time}});
}));
const correctionWindow = async assessment => {
 const now=Date.now();
 const ended=assessment.status==='closed'||(assessment.closes_at&&Date.parse(assessment.closes_at)<=now);
 if(!ended)return {available:false,reason:'The examination is still open.'};
 const {data:active,error}=await db.from('upec_assessment_attempts').select('id').eq('assessment_id',assessment.id).is('submitted_at',null).gt('expires_at',new Date(now).toISOString()).limit(1);
 if(error)throw error;
 if(active?.length)return {available:false,reason:'Other candidates are still completing this examination.'};
 const mode=assessment.correction_release_mode||'after_close';
 const available=mode==='after_close'||
  (mode==='scheduled'&&assessment.corrections_release_at&&Date.parse(assessment.corrections_release_at)<=now)||
  (mode==='manual'&&Boolean(assessment.corrections_released_at));
 return {available:Boolean(available),reason:available?'Corrections are available.':mode==='scheduled'?'Corrections are scheduled for a later time.':'Corrections have not been released by the academic team.',releaseMode:mode,releaseAt:assessment.corrections_release_at||null};
};
router.get('/assessments/attempts/:id/corrections',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid attempt ID.'});
 const {data:attempt,error}=await db.from('upec_assessment_attempts').select('id,assessment_id,answers,score,total_questions,submitted_at,paper_id').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!attempt)return res.status(404).json({error:'Attempt not found.'});
 if(!attempt.submitted_at)return res.status(409).json({error:'Corrections are available only after submission.'});
 const {data:exam,error:examError}=await db.from('upec_assessments').select('id,title,status,closes_at,question_source,results_published_at,correction_release_mode,corrections_release_at,corrections_released_at').eq('id',attempt.assessment_id).maybeSingle();
 if(examError)throw examError;if(!exam)return res.status(404).json({error:'Assessment not found.'});
 const availability=await correctionWindow(exam);
 if(exam.question_source==='external_provider'&&!exam.results_published_at)return res.status(403).json({available:false,reason:'The academic team has not published these results yet.'});
 if(!availability.available)return res.status(403).json({available:false,...availability});
 if(attempt.paper_id){
  const {data:paper,error:paperError}=await db.from('upec_cbt_exam_papers').select('question_snapshot').eq('id',attempt.paper_id).eq('status','published').maybeSingle();
  if(paperError)throw paperError;if(!paper)return res.status(404).json({error:'The examination paper is unavailable.'});
  const answers=attempt.answers&&typeof attempt.answers==='object'?attempt.answers:{};
  const questions=(Array.isArray(paper.question_snapshot)?paper.question_snapshot:[]).map(q=>{const selected=answers[q.id]||null;return {id:q.id,prompt:q.prompt,options:q.options,selectedAnswer:selected,correctAnswer:q.correctAnswer,isCorrect:selected===q.correctAnswer,explanation:q.explanation||'',solutionSteps:q.solutionSteps||'',subject:q.subject,examYear:q.examYear||null};});
  return res.json({available:true,title:exam.title,score:attempt.score,totalQuestions:attempt.total_questions,submittedAt:attempt.submitted_at,questions});
 }
 const {data:links,error:linksError}=await db.from('upec_assessment_questions').select('question_id,position').eq('assessment_id',exam.id).order('position');
 if(linksError)throw linksError;
 const {data:questions,error:questionError}=await db.from('upec_teacher_questions').select('id,prompt,options,correct_option,explanation,solution_steps,topic,subtopic,difficulty,exam_type,exam_year').in('id',(links||[]).map(x=>x.question_id));
 if(questionError)throw questionError;
 const byId=new Map((questions||[]).map(q=>[q.id,q]));
 const answers=attempt.answers&&typeof attempt.answers==='object'&&!Array.isArray(attempt.answers)?attempt.answers:{};
 res.json({available:true,title:exam.title,score:attempt.score,totalQuestions:attempt.total_questions,submittedAt:attempt.submitted_at,questions:(links||[]).map(link=>{const q=byId.get(link.question_id);if(!q)return null;const selected=answers[q.id]||null;return {id:q.id,prompt:q.prompt,options:q.options,selectedAnswer:selected,correctAnswer:q.correct_option,isCorrect:selected===q.correct_option,explanation:q.explanation||'',solutionSteps:q.solution_steps||'',topic:q.topic||'',subtopic:q.subtopic||'',difficulty:q.difficulty||'medium',examType:q.exam_type||'',examYear:q.exam_year||null};}).filter(Boolean)});
}));
router.get('/assessment-results',wrap(async(req,res)=>{
 const {error:expiryError}=await db.rpc('upec_finalize_expired_attempts',{p_student:req.actor.sub});
 if(expiryError)throw expiryError;
 const {data,error}=await db.from('upec_assessment_attempts').select('id,assessment_id,started_at,submitted_at,score,total_questions').eq('student_account_id',req.actor.sub).not('submitted_at','is',null).order('submitted_at',{ascending:false}).limit(100);
 if(error)throw error;
 const ids=[...new Set((data||[]).map(row=>row.assessment_id))];
 const {data:assessments,error:assessmentError}=ids.length?await db.from('upec_assessments').select('id,title,status,closes_at,hide_score_until_closed,results_published_at,question_source,correction_release_mode,corrections_release_at,corrections_released_at').in('id',ids):{data:[],error:null};
 if(assessmentError)throw assessmentError;
 const examById=new Map((assessments||[]).map(exam=>[exam.id,exam]));
 const {data:active,error:activeError}=ids.length?await db.from('upec_assessment_attempts').select('assessment_id').in('assessment_id',ids).is('submitted_at',null).gt('expires_at',new Date().toISOString()):{data:[],error:null};
 if(activeError)throw activeError;
 const activeIds=new Set((active||[]).map(item=>item.assessment_id));
 const now=Date.now();
 const results=(data||[]).map(row=>{
  const exam=examById.get(row.assessment_id);
  if(!exam)return {...row,title:'Institutional assessment',correctionsAvailable:false,correctionsMessage:'Assessment unavailable.'};
  const ended=exam.status==='closed'||(exam.closes_at&&Date.parse(exam.closes_at)<=now);
  const mode=exam.correction_release_mode||'after_close';
  const released=mode==='after_close'||
   (mode==='scheduled'&&exam.corrections_release_at&&Date.parse(exam.corrections_release_at)<=now)||
   (mode==='manual'&&Boolean(exam.corrections_released_at));
  const resultPublished=exam.question_source!=='external_provider'||Boolean(exam.results_published_at);
  const available=Boolean(ended&&!activeIds.has(exam.id)&&released&&resultPublished);
  const reason=!ended?'The examination is still open.':activeIds.has(exam.id)?'Other candidates are still completing this examination.':!resultPublished?'The academic team has not published these results yet.':available?'Corrections are available.':mode==='scheduled'?'Corrections are scheduled for a later time.':'Corrections have not been released by the academic team.';
  const scoreHidden=Boolean(exam.hide_score_until_closed&&!ended)||(exam.question_source==='external_provider'&&!exam.results_published_at);
  return {...row,score:scoreHidden?null:row.score,total_questions:scoreHidden?null:row.total_questions,scorePending:scoreHidden,title:exam.title,correctionsAvailable:available,correctionsMessage:reason};
 });
 res.json({results});
}));
router.get('/learning/resources',wrap(async(req,res)=>{
 const subjectId=req.query.subjectId;
 if(subjectId&& !/^[0-9a-f-]{36}$/i.test(String(subjectId)))return res.status(400).json({error:'Invalid subject ID.'});
 let query=db.from('upec_learning_resources').select('id,subject_id,title,description,resource_url,resource_type,allow_downloads,created_at').eq('status','published').order('created_at',{ascending:false}).limit(100);
 if(subjectId)query=query.eq('subject_id',subjectId);
 const {data,error}=await query;if(error)throw error;
 res.json({resources:data||[]});
}));

router.get('/learning/notices',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_notices').select('id,title,body,audience,published_at').eq('status','published').order('published_at',{ascending:false}).limit(100);
 if(error)throw error;res.json({notices:data||[]});
}));
router.get('/learning/resources/:id/open',wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid resource ID.'});
 const {data,error}=await db.from('upec_learning_resources').select('resource_url,storage_path,allow_downloads').eq('id',req.params.id).eq('status','published').maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Resource unavailable.'});
 if(data.allow_downloads===false)return res.status(403).json({code:'RESOURCE_DOWNLOAD_DISABLED',error:'Access to this resource has been disabled by an administrator.'});
 if(data.storage_path){
  const signed=await db.storage.from('upec-learning').createSignedUrl(data.storage_path,120);
  if(signed.error)throw signed.error;
  return res.json({url:signed.data.signedUrl,expiresIn:120});
 }
 return res.json({url:data.resource_url});
}));
router.get('/notifications',wrap(async(req,res)=>{
 const [notices,applications,reads,exams,eligible,registrationReceipts]=await Promise.all([
  db.from('upec_notices').select('id,title,body,published_at').eq('status','published').order('published_at',{ascending:false}).limit(40),
  db.from('local_student_applications').select('id,reference_number').eq('account_id',req.actor.sub).limit(50),
  db.from('upec_notification_reads').select('notification_key').eq('account_id',req.actor.sub).limit(500),
  db.from('upec_assessments').select('id,title,opens_at,closes_at,restricted').eq('status','published').not('opens_at','is',null).order('opens_at',{ascending:true}).limit(100),
  db.from('upec_assessment_eligibility').select('assessment_id').eq('student_account_id',req.actor.sub).limit(100),
  db.from('upec_registration_payment_evidence').select('id,transfer_amount_ngn,bank_reference,review_status,rejection_reason,created_at,reviewed_at').eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(50)
 ]);
 for(const x of [notices,applications,reads,registrationReceipts])if(x.error)throw x.error;
 // Optional academic tables are deployed separately from notifications.
 const noExamTables=Boolean(exams.error||eligible.error);
 if(noExamTables)console.warn('Exam reminders unavailable until academic migrations are deployed');
 const ids=(applications.data||[]).map(a=>a.id);
 const enrolments=await db.from('local_student_applications').select('programme').eq('account_id',req.actor.sub).eq('status','approved');
 if(enrolments.error)throw enrolments.error;
 const programmeCodes=[...new Set((enrolments.data||[]).map(a=>a.programme))];
 const [feeRates,studentFeeScopes]=await Promise.all([
  programmeCodes.length?db.from('upec_programme_fee_rates').select('id,programme_code,monthly_amount_ngn,effective_month,delivery_mode,study_track,created_at').in('programme_code',programmeCodes).order('effective_month',{ascending:false}).limit(120):Promise.resolve({data:[],error:null}),
  db.from('upec_student_monthly_fees').select('programme_code,delivery_mode,study_track,billing_month').eq('student_account_id',req.actor.sub).order('billing_month',{ascending:false}).limit(100)
 ]);
 if(feeRates.error)throw feeRates.error;
 if(studentFeeScopes.error)throw studentFeeScopes.error;
 const reviews=ids.length?await db.from('local_application_reviews').select('id,application_id,new_status,created_at').in('application_id',ids).order('created_at',{ascending:false}).limit(100):{data:[],error:null};
 if(reviews.error)throw reviews.error;
 const appById=new Map((applications.data||[]).map(a=>[a.id,a]));
 const assigned=new Set((eligible.data||[]).map(a=>a.assessment_id));
 const read=new Set((reads.data||[]).map(a=>a.notification_key));
 const now=Date.now();
 const pendingFees=await db.from('upec_student_monthly_fees').select('id,programme_code,delivery_mode,study_track,due_on,amount_due_ngn,amount_paid_ngn').eq('student_account_id',req.actor.sub).in('status',['unpaid','partial']).not('due_on','is',null).limit(100);
 if(pendingFees.error)throw pendingFees.error;
 const todayParts=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',day:'2-digit',month:'2-digit',year:'numeric'}).formatToParts(new Date());
 const datePart=t=>todayParts.find(p=>p.type===t)?.value;
 const today=[datePart('year'),datePart('month'),datePart('day')].join('-');
 const dayShift=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
 const dueEvents=(pendingFees.data||[]).filter(f=>Number(f.amount_due_ngn)>Number(f.amount_paid_ngn)).flatMap(f=>{
  const days=[7,3,0,-3].filter(n=>f.due_on===dayShift(today,n));
  return days.map(n=>{const mode=f.delivery_mode==='after_school'?'After-school':f.delivery_mode==='full_time'?'Regular':'Standard';return {key:'payment:'+f.id+':'+n,title:mode+' lesson fee '+(n===-3?'overdue by 3 days':n===0?'due today':'due in '+n+' days'),body:'Programme: '+f.programme_code+'. Fee category: '+mode+'. Outstanding balance: ₦'+(Number(f.amount_due_ngn)-Number(f.amount_paid_ngn)).toLocaleString('en-NG')+'. Due date: '+f.due_on+'. If you have paid, contact Accounts to verify your record.',createdAt:new Date().toISOString(),type:'fees',targetTab:'payments'};});
 });
 const latestFeeScope=new Map();
 for(const invoice of studentFeeScopes.data||[]){const scopeKey=[invoice.programme_code,invoice.delivery_mode||'all',invoice.study_track||'all'].join('|');if(!latestFeeScope.has(scopeKey))latestFeeScope.set(scopeKey,invoice);}
 const feeEvents=(feeRates.data||[]).filter(rate=>{const scopeKey=[rate.programme_code,rate.delivery_mode||'all',rate.study_track||'all'].join('|');const invoice=latestFeeScope.get(scopeKey);return Boolean(invoice)&&String(invoice.billing_month)<=String(rate.effective_month);}).map(rate=>({key:'fee:'+rate.id,title:'Monthly lesson fee update — '+rate.programme_code+' · '+(rate.delivery_mode==='after_school'?'After-school':rate.delivery_mode==='full_time'?'Regular':'Standard'),body:'Your '+(rate.delivery_mode==='after_school'?'after-school':rate.delivery_mode==='full_time'?'regular':'standard')+' monthly lesson fee for '+rate.programme_code+' is ₦'+Number(rate.monthly_amount_ngn).toLocaleString('en-NG')+'. Effective from '+rate.effective_month+'. This is the fee category recorded on your monthly invoice.',createdAt:rate.created_at,type:'fees',targetTab:'payments'}));
 const cbtMessages=await db.from('upec_cbt_student_notifications').select('notification_key,title,body,created_at').eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(50);
 if(cbtMessages.error)throw cbtMessages.error;
 const events=[
  ...(cbtMessages.data||[]).map(n=>({key:n.notification_key,title:n.title,body:n.body,createdAt:n.created_at,type:'examination',targetTab:'cbt'})),
  ...dueEvents,
  ...feeEvents,
  ...(notices.data||[]).map(n=>({key:'notice:'+n.id,title:n.title,body:n.body,createdAt:n.published_at,type:'notice',targetTab:'notices'})),
  ...(registrationReceipts.data||[]).map(r=>({key:'registration-receipt:'+r.id,title:r.review_status==='approved'?'Your registration payment was approved':r.review_status==='rejected'?'Your registration receipt was not accepted':'Registration receipt received',body:r.review_status==='approved'?'Your payment of ₦'+Number(r.transfer_amount_ngn).toLocaleString('en-NG')+' has been approved. Bank reference: '+r.bank_reference+'. View your payment history for the receipt.':r.review_status==='rejected'?'Your receipt for ₦'+Number(r.transfer_amount_ngn).toLocaleString('en-NG')+' was not accepted. Reason: '+(r.rejection_reason||'Please contact Accounts for help.')+'. You can submit a new receipt.':'We have received your registration payment receipt for ₦'+Number(r.transfer_amount_ngn).toLocaleString('en-NG')+'. Reference: '+r.bank_reference+'. We will let you know when it has been checked.',createdAt:r.reviewed_at||r.created_at,type:'fees',targetTab:'payments'})), 
  ...(reviews.data||[]).map(v=>({key:'review:'+v.id,title:'Application status: '+v.new_status.replaceAll('_',' '),body:'Reference '+appById.get(v.application_id)?.reference_number+' has an update. View your application for details.',createdAt:v.created_at,type:'application',targetTab:'applications'})),
  ...(noExamTables?[]:(exams.data||[])).filter(e=>(!e.restricted||assigned.has(e.id))&&Date.parse(e.opens_at)>=now&&Date.parse(e.opens_at)<=now+48*3600000).map(e=>({key:'exam:'+e.id+':'+Date.parse(e.opens_at),title:'Upcoming assessment: '+e.title,body:'Scheduled to open '+new Date(e.opens_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})+'. Check your CBT page for availability.',createdAt:e.opens_at,type:'examination',targetTab:'cbt'}))
 ];
 events.sort((a,b)=>Date.parse(b.createdAt||'')-Date.parse(a.createdAt||''));
 res.json({notifications:events.slice(0,100).map(e=>({...e,read:read.has(e.key)}))});
}));
router.post('/notifications/read',wrap(async(req,res)=>{
 const key=req.body?.key;
 if(typeof key!=='string'||key.length>140||! /^(cbt:[0-9a-f-]{36}:(schedule|performance):([0-9a-zA-Z:.-]+)|notice:[0-9a-f-]{36}|review:[0-9a-f-]{36}|exam:[0-9a-f-]{36}:[0-9]{12,14}|fee:[0-9a-f-]{36}|payment:[0-9a-f-]{36}:(0|3|7|-3)|registration-receipt:[0-9a-f-]{36})$/i.test(key))return res.status(400).json({error:'Invalid notification.'});
 // Authorize against the same private feed; never allow arbitrary read markers.
 const [type,id]=key.split(':');
 if(type==='cbt'){
  const message=await db.from('upec_cbt_student_notifications').select('id').eq('student_account_id',req.actor.sub).eq('notification_key',key).maybeSingle();
  if(message.error)throw message.error;
  if(!message.data)return res.status(404).json({error:'Notification unavailable.'});
 }else if(type==='notice'){
  const result=await db.from('upec_notices').select('id').eq('id',id).eq('status','published').maybeSingle();
  if(result.error)throw result.error;if(!result.data)return res.status(404).json({error:'Notification unavailable.'});
 }else if(type==='review'){
  const review=await db.from('local_application_reviews').select('application_id').eq('id',id).maybeSingle();
  if(review.error)throw review.error;
  if(!review.data)return res.status(404).json({error:'Notification unavailable.'});
  const app=await db.from('local_student_applications').select('id').eq('id',review.data.application_id).eq('account_id',req.actor.sub).maybeSingle();
  if(app.error)throw app.error;if(!app.data)return res.status(404).json({error:'Notification unavailable.'});
 }else if(type==='registration-receipt'){
  const receipt=await db.from('upec_registration_payment_evidence').select('id').eq('id',id).eq('student_account_id',req.actor.sub).maybeSingle();
  if(receipt.error)throw receipt.error;if(!receipt.data)return res.status(404).json({error:'Notification unavailable.'});
 }else if(type==='payment'){
  const invoice=await db.from('upec_student_monthly_fees').select('id,due_on,status,amount_due_ngn,amount_paid_ngn').eq('id',id).eq('student_account_id',req.actor.sub).maybeSingle();
  if(invoice.error)throw invoice.error;
  if(!invoice.data?.due_on||!['unpaid','partial'].includes(invoice.data.status)||Number(invoice.data.amount_due_ngn)<=Number(invoice.data.amount_paid_ngn))return res.status(404).json({error:'Reminder is no longer active.'});
  const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const day=t=>p.find(v=>v.type===t)?.value;
  const local=[day('year'),day('month'),day('day')].join('-');
  const date=new Date(local+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+Number(key.split(':')[2]));
  if(date.toISOString().slice(0,10)!==invoice.data.due_on)return res.status(404).json({error:'Reminder is not active.'});
 }else if(type==='fee'){
  const rate=await db.from('upec_programme_fee_rates').select('programme_code,delivery_mode,study_track,effective_month').eq('id',id).maybeSingle();
  if(rate.error)throw rate.error;if(!rate.data)return res.status(404).json({error:'Notification unavailable.'});
  const enrolled=await db.from('local_student_applications').select('id').eq('account_id',req.actor.sub).eq('programme',rate.data.programme_code).eq('status','approved').limit(1);
  if(enrolled.error)throw enrolled.error;if(!enrolled.data?.length)return res.status(404).json({error:'Notification unavailable.'});
  const invoice=await db.from('upec_student_monthly_fees').select('id').eq('student_account_id',req.actor.sub).eq('programme_code',rate.data.programme_code).eq('delivery_mode',rate.data.delivery_mode||'all').eq('study_track',rate.data.study_track||'all').lte('billing_month',rate.data.effective_month).limit(1);
  if(invoice.error)throw invoice.error;if(!invoice.data?.length)return res.status(404).json({error:'Notification unavailable.'});
 }else{
  const exam=await db.from('upec_assessments').select('id,opens_at,restricted').eq('id',id).eq('status','published').maybeSingle();
  if(exam.error)throw exam.error;
  if(!exam.data?.opens_at||Date.parse(exam.data.opens_at)!==Number(key.split(':')[2]))return res.status(404).json({error:'Notification unavailable.'});
  if(exam.data.restricted){
   const eligible=await db.from('upec_assessment_eligibility').select('assessment_id').eq('assessment_id',id).eq('student_account_id',req.actor.sub).maybeSingle();
   if(eligible.error)throw eligible.error;if(!eligible.data)return res.status(404).json({error:'Notification unavailable.'});
  }
 }
 const {error}=await db.from('upec_notification_reads').upsert({account_id:req.actor.sub,notification_key:key});
 if(error)throw error;res.json({read:true});
}));
router.get('/dashboard',wrap(async(req,res)=>{
 const id=req.actor.sub;
 let accountQuery = db.from('local_accounts').select('id,email,full_name,phone,verified_at,student_id').eq('id',id).maybeSingle();
 const [accountAttempt,biodata,application,grant]=await Promise.all([
  accountQuery,
  db.from('local_student_biodata').select('details,completed_at').eq('account_id',id).maybeSingle(),
  db.from('local_student_applications').select('*').eq('account_id',id).order('created_at',{ascending:false}).limit(1).maybeSingle(),
  db.from('upec_student_edit_grants').select('biodata_edit_allowed,programme_change_allowed').eq('student_account_id',id).maybeSingle()
 ]);
 let account = accountAttempt;
 if(account.error && account.error.code === '42703'){
  account = await db.from('local_accounts').select('id,email,full_name,phone,verified_at').eq('id',id).maybeSingle();
 }
 const err=account.error||biodata.error||application.error||grant.error;
 if(err)throw err;
 if(!account.data?.verified_at)return res.status(401).json({error:'Unauthorized'});
 const userData = {
  ...account.data,
  studentId: account.data?.student_id || null,
 };
 res.json({user:userData,biodata:biodata.data,application:application.data,editPermissions:{biodata:!biodata.data?.completed_at||!!grant.data?.biodata_edit_allowed,programme:!!grant.data?.programme_change_allowed}});
}));
router.get('/applications/:id/history',wrap(async(req,res)=>{
 const id=req.params.id;
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid application ID.'});
 const {data:application,error:applicationError}=await db.from('local_student_applications').select('id,status,reference_number').eq('id',id).eq('account_id',req.actor.sub).maybeSingle();
 if(applicationError)throw applicationError;
 if(!application)return res.status(404).json({error:'Application not found.'});
 const {data,error}=await db.from('local_application_reviews').select('id,new_status,created_at,note').eq('application_id',id).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 // Review notes are internal administrative records, not necessarily applicant-facing messages.
 // Expose only the status events until a separate public-feedback workflow is approved.
 res.json({application,reviews:(data||[]).map(({id,new_status,created_at})=>({id,new_status,created_at}))});
}));
router.get('/applications/:id/correction-draft',wrap(async(req,res)=>{
 const id=req.params.id;
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid application ID.'});
 const {data,error}=await db.from('local_student_applications').select('id,status,form_data').eq('id',id).eq('account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Application not found.'});
 if(data.status!=='action_required')return res.status(409).json({error:'This application is not awaiting corrections.'});
 res.json({formData:data.form_data||{}});
}));
router.put('/applications/:id/correction',wrap(async(req,res)=>{
 const id=req.params.id,formData=req.body?.formData;
 if(!/^[0-9a-f-]{36}$/i.test(id)||!formData||typeof formData!=='object'||Array.isArray(formData)||JSON.stringify(formData).length>20000)return res.status(400).json({error:'Invalid correction request.'});
 const {data,error}=await db.rpc('upec_resubmit_application',{p_application_id:id,p_student_id:req.actor.sub,p_form_data:formData});
 if(error){
  if(error.code==='P0002')return res.status(404).json({error:'Application not found.'});
  if(['23514','22023'].includes(error.code))return res.status(409).json({error:error.message});
  throw error;
 }
 if(!data?.length)return res.status(409).json({error:'Resubmission could not be completed.'});
 res.json({application:data[0]});
}));
router.put('/biodata',wrap(async(req,res)=>{
 const details=req.body?.details;
 if(!details||typeof details!=='object'||Array.isArray(details)||JSON.stringify(details).length>12000)return res.status(400).json({error:'Invalid biodata'});
 const previous=await db.from('local_student_biodata').select('completed_at').eq('account_id',req.actor.sub).maybeSingle();
 if(previous.error)throw previous.error;
 if(previous.data?.completed_at){const grant=await db.from('upec_student_edit_grants').select('biodata_edit_allowed').eq('student_account_id',req.actor.sub).maybeSingle();if(grant.error)throw grant.error;if(!grant.data?.biodata_edit_allowed)return res.status(403).json({error:'Admin permission required to edit completed biodata.'});}
 const completed=!!(details.surname&&details.firstName&&details.guardianName&&details.guardianPhone);
 const {data,error}=await db.from('local_student_biodata').upsert({account_id:req.actor.sub,details,completed_at:completed?new Date().toISOString():null,updated_at:new Date().toISOString()}).select('details,completed_at').single();
 if(error)throw error;
 res.json({biodata:data});
}));
const CONDUCT_VERSION='upec-student-code-2026-10-poster-v1';
router.get('/conduct/acceptance',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_student_conduct_acceptances').select('accepted_at').eq('student_account_id',req.actor.sub).eq('policy_version',CONDUCT_VERSION).maybeSingle();
 if(error)throw error;res.json({version:CONDUCT_VERSION,accepted:!!data,acceptedAt:data?.accepted_at||null});
}));
router.post('/conduct/acceptance',wrap(async(req,res)=>{
 if(req.body?.version!==CONDUCT_VERSION||req.body?.accepted!==true)return res.status(400).json({error:'Review and accept the current Code of Conduct.'});
 const {data,error}=await db.from('upec_student_conduct_acceptances').upsert({student_account_id:req.actor.sub,policy_version:CONDUCT_VERSION},{onConflict:'student_account_id,policy_version',ignoreDuplicates:true}).select('accepted_at').maybeSingle();
 if(error)throw error;res.json({accepted:true,version:CONDUCT_VERSION,acceptedAt:data?.accepted_at||null});
}));
// JAMB UTME eligibility is independent of UPEC programme subject selection (WAEC/IJMB).
// Students only receive active, source-verified institution/course rules.
// Student-facing JAMB directory exposes only independently verified institution and programme records.
// Live JAMB IBASS discovery. Results are cached by the provider adapter; no data is written to student records.
const jambIbassRequestCounts=new Map();
const allowJambIbassLookup=accountId=>{
 const now=Date.now(),recent=(jambIbassRequestCounts.get(accountId)||[]).filter(time=>now-time<60*1000);
 if(recent.length>=20)return false;
 recent.push(now);jambIbassRequestCounts.set(accountId,recent);return true;
};
router.get('/admissions/jamb/live-institutions',wrap(async(req,res)=>{
 if(!jambIbassProviderConfigured())return res.status(503).json({code:'JAMB_DIRECTORY_NOT_CONFIGURED',error:'The full JAMB directory connection has not been configured yet.'});
 if(!allowJambIbassLookup(req.actor.sub))return res.status(429).json({error:'You have searched the JAMB directory too many times. Please wait a minute.'});
 const query=typeof req.query.query==='string'?req.query.query.trim():'';
 const page=Number(req.query.page||1),typeId=req.query.typeId?Number(req.query.typeId):undefined;
 if(query.length>100||!Number.isInteger(page)||page<1||page>100||(typeId!==undefined&&![1,2,4].includes(typeId)))return res.status(400).json({error:'Enter a valid institution search.'});
 const result=await searchJambIbassInstitutions({query,page,typeId});
 res.json({source:'JAMB IBASS',...result});
}));
router.get('/admissions/jamb/live-programmes',wrap(async(req,res)=>{
 if(!jambIbassProviderConfigured())return res.status(503).json({code:'JAMB_DIRECTORY_NOT_CONFIGURED',error:'The full JAMB course directory connection has not been configured yet.'});
 if(!allowJambIbassLookup(req.actor.sub))return res.status(429).json({error:'You have searched the JAMB directory too many times. Please wait a minute.'});
 const institutionId=typeof req.query.institutionId==='string'?req.query.institutionId.trim():'';
 const query=typeof req.query.query==='string'?req.query.query.trim():'';
 const page=Number(req.query.page||1);
 if(!/^\d{1,8}$/.test(institutionId)||query.length>100||!Number.isInteger(page)||page<1||page>100)return res.status(400).json({error:'Choose a valid institution and course search.'});
 const result=await getJambIbassProgrammes({institutionId,query,page});
 res.json({source:'JAMB IBASS',...result});
}));
router.get('/admissions/jamb/directory',wrap(async(req,res)=>{
 const year=Number(req.query.year||2027);
 if(!Number.isInteger(year)||year<2026||year>2100)return res.status(400).json({error:'Choose a valid JAMB examination year.'});
 const institutionId=typeof req.query.institutionId==='string'?req.query.institutionId.trim():'';
 const programmeId=typeof req.query.programmeId==='string'?req.query.programmeId.trim():'';
 if(institutionId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(institutionId))return res.status(400).json({error:'Choose a valid institution.'});
 if(programmeId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(programmeId))return res.status(400).json({error:'Choose a valid programme.'});
 let institutionQuery=db.from('upec_jamb_institutions').select('id,institution_name,institution_type,state_name,official_source_reference,identity_source,external_source_id,ownership_type,official_website,jamb_listing_verified').eq('active',true).eq('source_verified',true).order('institution_name').limit(2000);
 if(institutionId)institutionQuery=institutionQuery.eq('id',institutionId);
 const {data:institutions,error:institutionError}=await institutionQuery;
 if(institutionError)throw institutionError;
 if(institutionId&&!institutions?.length)return res.status(404).json({error:'Verified institution not found.'});
 if(!institutionId)return res.json({year,institutions:institutions||[],programmes:[]});
 let programmeQuery=db.from('upec_jamb_programmes').select('id,institution_id,exam_year,programme_name,programme_category,official_source_reference,source_verified,olevel_requirements,direct_entry_requirements,entry_requirements_source_verified').eq('institution_id',institutionId).eq('exam_year',year).eq('active',true).order('programme_name').limit(5000);
 if(programmeId)programmeQuery=programmeQuery.eq('id',programmeId);
 const {data:exactYearRows,error:programmeError}=await programmeQuery;
 if(programmeError)throw programmeError;
 let programmes=exactYearRows||[];
 // When the requested session has not yet been loaded, show the latest brochure course names
 // as unconfirmed discovery only. Never reuse its older UTME/O'Level rules for the selected year.
 if(!programmes.length&&!programmeId){
  const {data:discovered,error:discoveryError}=await db.from('upec_jamb_programmes')
   .select('id,institution_id,exam_year,programme_name,programme_category,official_source_reference,source_verified,olevel_requirements,direct_entry_requirements,entry_requirements_source_verified')
   .eq('institution_id',institutionId).eq('active',true).order('exam_year',{ascending:false}).order('programme_name').limit(5000);
  if(discoveryError)throw discoveryError;
  const latestYear=discovered?.[0]?.exam_year;
  programmes=(discovered||[]).filter(row=>row.exam_year===latestYear).map(row=>({...row,source_verified:false,entry_requirements_source_verified:false}));
 }
 if(programmeId&&!programmes.length){
  const {data:discovered,error:discoveryError}=await db.from('upec_jamb_programmes')
   .select('id,institution_id,exam_year,programme_name,programme_category,official_source_reference,source_verified,olevel_requirements,direct_entry_requirements,entry_requirements_source_verified')
   .eq('id',programmeId).eq('institution_id',institutionId).eq('active',true).maybeSingle();
  if(discoveryError)throw discoveryError;
  if(discovered)programmes=[{...discovered,source_verified:false,entry_requirements_source_verified:false}];
 }
 if(programmeId&&!programmes.length)return res.status(404).json({error:'This course is not listed for the selected institution.'});
 const ids=programmes.map(row=>row.id);
 let combinations=[];
 if(ids.length){
  const {data,error}=await db.from('upec_jamb_utme_combinations').select('id,institution_id,programme_id,exam_year,active,source_verified,english_language_required,required_subjects,alternative_subjects,alternative_subject_count,subject_group_rules,additional_notes,source_reference,source_checked_at,verification_notes').eq('institution_id',institutionId).eq('exam_year',year).eq('active',true).eq('source_verified',true).in('programme_id',ids).order('programme_id').limit(5000);
  if(error)throw error;combinations=data||[];
 }
 const byProgramme=new Map();
 for(const combination of combinations){const list=byProgramme.get(combination.programme_id)||[];list.push(combination);byProgramme.set(combination.programme_id,list);}
 res.json({year,institution:institutions[0],programmes:programmes.map(row=>buildStudentJambProgramme(row,byProgramme.get(row.id)||[]))});
}));
router.get('/admissions/jamb/catalogue',wrap(async(req,res)=>{
 const year=Number(req.query.year||2027);
 if(!Number.isInteger(year)||year<2026||year>2100)return res.status(400).json({error:'Choose a valid JAMB examination year.'});
 const institution=typeof req.query.institution==='string'?req.query.institution.trim():'';
 const programme=typeof req.query.programme==='string'?req.query.programme.trim():'';
 if(institution.length>180||programme.length>180)return res.status(400).json({error:'Institution or programme search is too long.'});
 let query=db.from('upec_jamb_utme_combinations')
  .select('id,exam_year,institution_name,institution_code,programme_name,programme_code,english_language_required,required_subjects,alternative_subjects,alternative_subject_count,subject_group_rules,additional_notes,source_reference,source_checked_at,verification_notes')
  .eq('exam_year',year).eq('active',true).eq('source_verified',true)
  .order('institution_name').order('programme_name').limit(2000);
 if(institution)query=query.ilike('institution_name','%'+institution.replace(/[\\%_]/g,'')+'%');
 if(programme)query=query.ilike('programme_name','%'+programme.replace(/[\\%_]/g,'')+'%');
 const {data,error}=await query;if(error)throw error;
 const rows=data||[];
 if(!institution)return res.json({year,institutions:[...new Set(rows.map(row=>row.institution_name))],combinations:[]});
 if(!programme)return res.json({year,institution,institutions:[],programmes:[...new Set(rows.map(row=>row.programme_name))],combinations:[]});
 res.json({year,institution,programme,combinations:rows});
}));
router.get('/admissions/programmes',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_academic_programmes').select('code,name,description').eq('active',true).in('code',['IJMB','OLEVEL','JAMB']).order('name').limit(10);
 if(error)throw error;res.json({programmes:data||[]});
}));
router.get('/admissions/subjects',wrap(async(req,res)=>{
 const code=String(req.query.programme||'').trim();
 if(!/^[A-Za-z0-9_-]{2,32}$/.test(code))return res.status(400).json({error:'Select a valid programme.'});
 const prog=await db.from('upec_academic_programmes').select('id').eq('code',code).eq('active',true).maybeSingle();
 if(prog.error)throw prog.error;if(!prog.data)return res.status(404).json({error:'Programme not available.'});
 if(code==='JAMB'){
  const {data,error}=await db.from('upec_exam_subject_catalogue')
   .select('subject_id,selection_type,subject:upec_subject_library(canonical_name)')
   .eq('exam_type','jamb_utme').eq('exam_year',2027).eq('active',true).eq('source_verified',true);
  if(error)throw error;
  const subjects=(data||[]).filter(row=>row.subject?.canonical_name).map(row=>({
   code:row.subject_id,name:row.subject.canonical_name,selectionType:row.selection_type
  })).sort((a,b)=>a.name.localeCompare(b.name));
  return res.json({year:2027,subjects});
 }
 const {data,error}=await db.from('upec_academic_subjects').select('code,name').eq('programme_id',prog.data.id).eq('active',true).order('name');
 if(error)throw error;res.json({subjects:data||[]});
}));
router.get('/admissions/combinations',wrap(async(req,res)=>{
 const programme=String(req.query.programme||'').trim();
 const p=await db.from('upec_academic_programmes').select('id').eq('code',programme).eq('active',true).maybeSingle();
 if(p.error)throw p.error;if(!p.data)return res.status(404).json({error:'Programme not found'});
 const {data,error}=await db.from('upec_subject_combinations').select('id,name,subject_codes').eq('programme_id',p.data.id).eq('active',true).order('name');
 if(error)throw error;res.json({combinations:data||[]});
}));
// Return the centrally managed application form fee effective in Africa/Lagos.
router.get('/application-payment/fee',wrap(async(req,res)=>{
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit'}).formatToParts(new Date());
 const year=parts.find(part=>part.type==='year')?.value;
 const month=parts.find(part=>part.type==='month')?.value;
 const effectiveMonth=year+'-'+month+'-01';
 const {data,error}=await db.from('upec_registration_fee_rates')
  .select('amount_ngn,effective_month')
  .eq('programme_code','APPLICATION')
  .lte('effective_month',effectiveMonth)
  .order('effective_month',{ascending:false})
  .limit(1)
  .maybeSingle();
 if(error)throw error;
 if(!data)return res.status(503).json({error:'The official application form fee has not been configured. Please contact Admissions before making payment.'});
 res.json({fee:{amount_ngn:Number(data.amount_ngn),effective_month:data.effective_month}});
}));
// Payment evidence is uploaded before application submission; receipt does not imply approval.
// Published student fee schedule: effective-dated rates, distinct from invoices already issued.
router.get('/finance/fee-schedule',wrap(async(req,res)=>{
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit'}).formatToParts(new Date());
 const effectiveMonth=parts.find(part=>part.type==='year')?.value+'-'+parts.find(part=>part.type==='month')?.value+'-01';
 const [programmesResult,registrationResult,monthlyResult]=await Promise.all([
  db.from('upec_academic_programmes').select('code,name,description,active,parent_code').eq('active',true).order('name'),
  db.from('upec_registration_fee_rates').select('programme_code,amount_ngn,effective_month').lte('effective_month',effectiveMonth).order('effective_month',{ascending:false}).limit(1000),
  db.from('upec_programme_fee_rates').select('programme_code,delivery_mode,study_track,monthly_amount_ngn,effective_month').lte('effective_month',effectiveMonth).order('effective_month',{ascending:false}).limit(2000)
 ]);
 if(programmesResult.error)throw programmesResult.error;
 if(registrationResult.error)throw registrationResult.error;
 if(monthlyResult.error)throw monthlyResult.error;
 const latestRegistration=new Map();
 for(const row of registrationResult.data||[])if(!latestRegistration.has(row.programme_code))latestRegistration.set(row.programme_code,row);
 const latestMonthly=new Map();
 for(const row of monthlyResult.data||[]){
  const key=[row.programme_code,row.delivery_mode||'all',row.study_track||'all'].join(':');
  if(!latestMonthly.has(key))latestMonthly.set(key,row);
 }
 const programmes=(programmesResult.data||[]).map(programme=>({
  ...programme,
  registrationFee:latestRegistration.get(programme.code)?{amount_ngn:Number(latestRegistration.get(programme.code).amount_ngn),effective_month:latestRegistration.get(programme.code).effective_month}:null,
  monthlyRates:[...latestMonthly.values()].filter(rate=>rate.programme_code===programme.code).map(rate=>({delivery_mode:rate.delivery_mode||'all',study_track:rate.study_track||'all',amount_ngn:Number(rate.monthly_amount_ngn),effective_month:rate.effective_month}))
 }));
 const applicationRate=latestRegistration.get('APPLICATION');
 res.json({effective_month:effectiveMonth,applicationFee:applicationRate?{amount_ngn:Number(applicationRate.amount_ngn),effective_month:applicationRate.effective_month}:null,programmes});
}));
router.get('/application-payment/receipts',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_application_payment_evidence')
  .select('id,review_status,application_id,amount_ngn,created_at')
  .eq('student_account_id',req.actor.sub)
  .order('created_at',{ascending:false})
  .limit(30);
 if(error)throw error;
 res.json({receipts:data||[]});
}));
router.get('/application-payment/status/:id',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_application_payment_evidence')
  .select('id,review_status,application_id,created_at')
  .eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Payment receipt not found.'});
 res.json({receipt:{id:data.id,status:data.review_status,application_id:data.application_id}});
}));
router.get('/application-payment/receipts/:id/preview',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_application_payment_evidence').select('storage_path,mime_type').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Receipt not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-application-payment').createSignedUrl(data.storage_path,60);
 if(previewError)throw previewError;
 res.json({url:preview.signedUrl,mimeType:data.mime_type,expiresInSeconds:60});
}));
router.post('/application-payment/upload-url',wrap(async(req,res)=>{
 const {data:existing,error:existingError}=await db.from('upec_application_payment_evidence').select('id,review_status').eq('student_account_id',req.actor.sub).in('review_status',['pending','verified']).is('application_id',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(existingError)throw existingError;
 if(existing?.review_status==='pending')return res.status(409).json({error:'Your application payment receipt is already under review. Please wait for Finance to complete verification before submitting another receipt.'});
 if(existing?.review_status==='verified')return res.status(409).json({error:'Your application fee has already been verified. You can proceed to your application without submitting another receipt.'});
 const {mimeType,sizeBytes}=req.body||{};
 if(!['application/pdf','image/png','image/jpeg'].includes(mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>5242880)return res.status(400).json({error:'Choose a PDF, PNG or JPG receipt under 5 MB.'});
 const ext=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg';
 const path=req.actor.sub+'/'+crypto.randomUUID()+'.'+ext;
 const {data,error}=await db.storage.from('upec-application-payment').createSignedUploadUrl(path);
 if(error)throw error;res.json({path,signedUrl:data.signedUrl});
}));
router.post('/application-payment/confirm',wrap(async(req,res)=>{
 const {data:existing,error:existingError}=await db.from('upec_application_payment_evidence').select('id,review_status').eq('student_account_id',req.actor.sub).in('review_status',['pending','verified']).is('application_id',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(existingError)throw existingError;
 if(existing?.review_status==='pending')return res.status(409).json({error:'Your application payment receipt is already under review. Please wait for Finance to complete verification before submitting another receipt.'});
 if(existing?.review_status==='verified')return res.status(409).json({error:'Your application fee has already been verified. You can proceed to your application without submitting another receipt.'});
 const {path,mimeType}=req.body||{};
 if(typeof path!=='string'||!path.startsWith(req.actor.sub+'/')||!['application/pdf','image/png','image/jpeg'].includes(mimeType))return res.status(400).json({error:'Invalid receipt.'});
 const parts=path.split('/');
 if(parts.length!==2)return res.status(400).json({error:'Invalid receipt path.'});
 const {data:files,error:storageError}=await db.storage.from('upec-application-payment').list(parts[0],{search:parts[1],limit:10});
 if(storageError)throw storageError;
 const size=Number((files||[]).find(f=>f.name===parts[1])?.metadata?.size);
 if(!Number.isInteger(size)||size<1||size>5242880)return res.status(409).json({error:'Receipt upload incomplete.'});
 const partsDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit'}).formatToParts(new Date());
  const effectiveMonth=partsDate.find(part=>part.type==='year')?.value+'-'+partsDate.find(part=>part.type==='month')?.value+'-01';
  const {data:fee,error:feeError}=await db.from('upec_registration_fee_rates').select('amount_ngn').eq('programme_code','APPLICATION').lte('effective_month',effectiveMonth).order('effective_month',{ascending:false}).limit(1).maybeSingle();
  if(feeError)throw feeError;
  if(!fee)return res.status(503).json({error:'The official application form fee is not configured. Please contact Admissions.'});
  const {data,error}=await db.from('upec_application_payment_evidence').insert({student_account_id:req.actor.sub,storage_path:path,mime_type:mimeType,file_size_bytes:size,amount_ngn:Number(fee.amount_ngn),review_status:'pending'}).select('id,review_status,amount_ngn').single();
 if(error)throw error;res.status(201).json({receipt:data});
}));
router.post('/applications',wrap(async(req,res)=>{
 const submittedFormData=req.body?.formData;
 if(!submittedFormData||typeof submittedFormData!=='object'||Array.isArray(submittedFormData)||JSON.stringify(submittedFormData).length>20000)return res.status(400).json({error:'Invalid application'});
 // Persist only the fields defined by the application contract. Ignore unexpected
 // client properties so credentials, debug metadata or unrelated profile fields
 // can never be copied into the admissions record accidentally.
 const allowedApplicationFields=[
  'programmeCategory','applicationCategory','preferredSession','duration','currentSchool','currentClass','currentSchoolAddress',
  'hasGraduatedSecondary','utmeDepartment','ssceDepartment','ijmbDepartment','coachingMode',
  'guardianName','guardianPhone','guardianRelationship','guardianOccupation','guardianWorkplace','guardianEmail','guardianAlternatePhone','guardianAddress',
  'emergencyContactName','emergencyContactPhone','emergencyRelationship','emergencyAlternatePhone','emergencyWorkplace','emergencyAddress',
  'sponsorName','sponsorPhone','hostelInterest','educationHistory','guardianConsent','guardianSignature','guardianSignatureDate',
  'applicantSignature','applicantSignatureDate','declarationChecks','selectedSubjects','declarationAccepted','universityPreferences'
 ];
 const formData=Object.fromEntries(allowedApplicationFields.filter(key=>Object.prototype.hasOwnProperty.call(submittedFormData,key)).map(key=>[key,submittedFormData[key]]));
 const programme=String(formData.programmeCategory||'').trim(),academic_session=String(formData.preferredSession||'').trim();
 if(!programme||!academic_session)return res.status(400).json({error:'Programme and session are required'});
 const evidenceId=req.body?.paymentEvidenceId;
 if(typeof evidenceId!=='string'||! /^[0-9a-f-]{36}$/i.test(evidenceId))return res.status(409).json({error:'Upload your application payment receipt before final submission.'});
 const evidence=await db.from('upec_application_payment_evidence').select('id,application_id,review_status').eq('id',evidenceId).eq('student_account_id',req.actor.sub).maybeSingle();
 if(evidence.error)throw evidence.error;
 if(!evidence.data||evidence.data.application_id)return res.status(409).json({error:'A valid, unused payment receipt is required.'});
 if(evidence.data.review_status!=='verified')return res.status(409).json({error:'Your application payment must be verified by Finance before you can submit an application.'});
 if(formData.coachingMode!==undefined&&!['physical','online'].includes(formData.coachingMode))return res.status(400).json({error:'Choose a valid coaching mode.'});
 if(programme==='IJMB'&&!['Science','Arts','Commercial'].includes(formData.ijmbDepartment))return res.status(400).json({error:'Choose an IJMB department: Science, Arts or Commercial.'});
 const {data:profile,error:profileError}=await db.from('local_student_biodata').select('completed_at,details').eq('account_id',req.actor.sub).maybeSingle();
 if(profileError)throw profileError;
 if(!profile?.completed_at)return res.status(409).json({error:'Complete your student biodata before submitting an application.'});
 const normalizeName=value=>String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
 const biodata=profile.details||{};
 const registeredApplicantName=[biodata.firstName,biodata.otherNames,biodata.surname].filter(Boolean).join(' ').trim();
 if(!registeredApplicantName||normalizeName(formData.applicantSignature)!==normalizeName(registeredApplicantName))return res.status(400).json({error:'Your applicant signature must match your registered biodata name exactly.'});
 if(normalizeName(formData.guardianSignature)!==normalizeName(formData.guardianName))return res.status(400).json({error:'The guardian signature must match the parent / guardian name entered in the application.'});
 if(!formData.guardianConsent||!Array.isArray(formData.declarationChecks)||formData.declarationChecks.length!==5||!formData.declarationChecks.every(value=>value===true)||!formData.guardianSignatureDate||!formData.applicantSignatureDate)return res.status(400).json({error:'Complete all consent, declaration and signature fields before submitting.'});
 const photo=await db.from('upec_student_photos').select('student_account_id').eq('student_account_id',req.actor.sub).maybeSingle();
 if(photo.error)throw photo.error;
 if(!photo.data)return res.status(409).json({error:'Upload your recent clear profile photograph before submitting an application.'});
 const {data:existing,error:existingError}=await db.from('local_student_applications').select('id,status').eq('account_id',req.actor.sub).eq('programme',programme).eq('academic_session',academic_session).limit(1);
 if(existingError)throw existingError;
 if(existing?.length)return res.status(409).json({error:'You have already submitted an application for this programme and session. Check your application status in the student portal.'});
 const conduct=await db.from('upec_student_conduct_acceptances').select('accepted_at').eq('student_account_id',req.actor.sub).eq('policy_version',CONDUCT_VERSION).maybeSingle();
 if(conduct.error)throw conduct.error;
 if(!conduct.data)return res.status(409).json({error:'Please acknowledge the Students’ Code of Conduct before submitting an application.'});
 const requiredText=['guardianName','guardianPhone','emergencyContactName','emergencyContactPhone','sponsorName','sponsorPhone'];
 for(const field of requiredText){if(typeof formData[field]!=='string'||formData[field].trim().length<2||formData[field].length>200)return res.status(400).json({error:'Complete required application field: '+field});}
 if(!['yes','no'].includes(formData.hostelInterest))return res.status(400).json({error:'Please indicate whether hostel accommodation is required.'});
 const hasGraduatedSecondary=formData.hasGraduatedSecondary===true;
 const educationHistory=Array.isArray(formData.educationHistory)?formData.educationHistory:[];
 if(educationHistory.length>8||(hasGraduatedSecondary&&(educationHistory.length<1||educationHistory.some(x=>!x||typeof x.school!=='string'||!x.school.trim()||typeof x.qualification!=='string'||!x.qualification.trim()))))return res.status(400).json({error:'Provide valid education history for completed qualifications.'});
 // Applicants who have not graduated must not be blocked by an empty or omitted education-history list.
 formData.hasGraduatedSecondary=hasGraduatedSecondary;
 formData.educationHistory=hasGraduatedSecondary?educationHistory:[];
 if(formData.declarationAccepted!==true)return res.status(400).json({error:'You must confirm the accuracy of your application before submission.'});
 if(formData.universityPreferences!==undefined&&(!Array.isArray(formData.universityPreferences)||formData.universityPreferences.length>3||formData.universityPreferences.some(x=>typeof x?.institution!=='string'||x.institution.trim().length<2||typeof x?.course!=='string'||x.course.trim().length<2)))return res.status(400).json({error:'Provide valid institution and course preferences, or leave them blank.'});
 if(!Array.isArray(formData.selectedSubjects)||formData.selectedSubjects.length<0||formData.selectedSubjects.length>8||formData.selectedSubjects.some(x=>typeof x!=='string'||!x.trim()||x.length>100))return res.status(400).json({error:'Select valid subject preferences.'});
 const canDeferSubjects=['IJMB','WAEC','OLEVEL','JAMB','UTME','NECO','NABTEB'].includes(programme.toUpperCase());
 // Subject preferences are optional at initial application; students may update them later.
 const programmeRecord=await db.from('upec_academic_programmes').select('id').eq('code',programme).eq('active',true).maybeSingle();
 if(programmeRecord.error)throw programmeRecord.error;
 if(!programmeRecord.data)return res.status(409).json({error:'Programme is not currently available.'});
 let normalizedSelectedSubjects=formData.selectedSubjects;
 if(programme.toUpperCase()==='JAMB'){
  if(formData.selectedSubjects.length>0){
   const {data:catalogue,error:catalogueError}=await db.from('upec_exam_subject_catalogue')
    .select('subject_id,selection_type,subject:upec_subject_library(canonical_name)')
    .eq('exam_type','jamb_utme').eq('exam_year',2027).eq('active',true).eq('source_verified',true);
   if(catalogueError)throw catalogueError;
   const rows=(catalogue||[]).filter(row=>row.subject?.canonical_name);
   const available=new Map(rows.map(row=>[row.subject_id,row.subject.canonical_name]));
   const english=rows.find(row=>row.selection_type==='compulsory'&&String(row.subject.canonical_name).toLowerCase()==='english language');
   if(!english)return res.status(409).json({error:'The compulsory English Language option is missing from the verified JAMB catalogue.'});
   if(formData.selectedSubjects.length!==4||!formData.selectedSubjects.includes(english.subject_id))return res.status(400).json({error:'If you choose JAMB subjects now, select exactly four: compulsory English Language and three other subjects.'});
   if(formData.selectedSubjects.some(code=>!available.has(code))||new Set(formData.selectedSubjects).size!==formData.selectedSubjects.length)return res.status(400).json({error:'Choose four distinct subjects from the verified JAMB catalogue.'});
   normalizedSelectedSubjects=formData.selectedSubjects.map(code=>available.get(code));
  }
 }else{
  const subjectRecords=await db.from('upec_academic_subjects').select('code').eq('programme_id',programmeRecord.data.id).eq('active',true);
  if(subjectRecords.error)throw subjectRecords.error;
  const available=new Set((subjectRecords.data||[]).map(x=>x.code));
  if(formData.selectedSubjects.some(code=>!available.has(code))||new Set(formData.selectedSubjects).size!==formData.selectedSubjects.length)return res.status(400).json({error:'Choose distinct subjects approved for the selected programme.'});
  if(formData.selectedSubjects.length>0){
   const combos=await db.from('upec_subject_combinations').select('subject_codes').eq('programme_id',programmeRecord.data.id).eq('active',true);
   if(combos.error)throw combos.error;
   if((combos.data||[]).length>0&&!combos.data.some(row=>row.subject_codes.length===formData.selectedSubjects.length&&row.subject_codes.every(x=>formData.selectedSubjects.includes(x))))return res.status(400).json({error:'Select an approved subject combination for this programme.'});
  }
 }
 const subjects=normalizedSelectedSubjects;
 const {data:submitted,error}=await db.rpc('upec_submit_application_with_payment',{
  p_student_id:req.actor.sub,
  p_evidence_id:evidenceId,
  p_programme:programme,
  p_academic_session:academic_session,
  p_subjects:subjects,
  p_form_data:formData
 });
 if(error)throw error;
 const data=Array.isArray(submitted)?submitted[0]:submitted;
 if(!data)throw new Error('Application submission did not return a saved application.');
 if(formData.hostelInterest==='yes'){
  const request=await db.from('upec_hostel_requests').insert({application_id:data.id,student_account_id:req.actor.sub});
  if(request.error){
   console.error('Accommodation interest sync failed',request.error);
   return res.status(202).json({application:data,warning:'Application saved, but accommodation request could not be recorded. Contact admissions with your application reference.',requiresStaffReview:true});
  }
 }
 // Notify every active admissions-capable staff member. Notification delivery is
 // best-effort and must never roll back a successfully submitted application.
 try{
  const staff=await db.from('local_staff_members').select('account_id,role,permissions').eq('active',true).limit(500);
  if(staff.error)throw staff.error;
  const recipients=(staff.data||[]).filter(member=>['super_admin','admin','admissions_officer'].includes(member.role)||(member.permissions||[]).some(permission=>['applications.read','finance.manage'].includes(permission)));
  if(recipients.length){
   const fullName=String((await db.from('local_accounts').select('full_name').eq('id',req.actor.sub).maybeSingle()).data?.full_name||'A student');
   const key='application-submitted:'+data.id;
   const rows=recipients.map(member=>({staff_account_id:member.account_id,notification_key:key,category:'application',title:'New programme application submitted',body:fullName+' submitted a '+programme+' application for '+academic_session+'. Reference: '+data.reference_number+'.',action_url:'/admin#applications'}));
   const saved=await db.from('upec_staff_notifications').upsert(rows,{onConflict:'staff_account_id,notification_key',ignoreDuplicates:true});
   if(saved.error)throw saved.error;
   const recipientIds=recipients.map(member=>member.account_id);
   const staffAccounts=await db.from('local_accounts').select('id,email').in('id',recipientIds);
   if(staffAccounts.error)throw staffAccounts.error;
   for(const member of recipients){
    try{await queuePush({key:'staff-'+key+':'+member.account_id,to:member.account_id,title:'New application submitted',body:fullName+' submitted a '+programme+' application.',url:'/admin#notifications',data:{type:'application',applicationId:data.id}});}catch(pushError){console.warn('Staff application push could not be queued:',pushError?.message||'delivery unavailable');}
   }
   for(const account of staffAccounts.data||[]){
    if(!account.email)continue;
    try{await queueEmail({key:'staff-email-'+key+':'+account.id,to:account.email,subject:'New programme application submitted | University Pathway Educational Consult',text:fullName+' has submitted a '+programme+' programme application for '+academic_session+'.\\nApplication reference: '+data.reference_number+'.\\nOpen the staff portal to review the application.'});}catch(emailError){console.warn('Staff application email could not be queued:',emailError?.message||'delivery unavailable');}
   }
  }
  // Finance receives a separate, receipt-linked alert only after the application
  // has been created and the uploaded evidence has been linked to its reference.
  const financeRecipients=(staff.data||[]).filter(member=>['super_admin','admin'].includes(member.role)||(member.permissions||[]).includes('finance.manage'));
  if(financeRecipients.length){
   const receiptKey='application-payment-receipt:'+evidenceId;
   const receiptUrl='/admin#finance?kind=application&receiptId='+encodeURIComponent(evidenceId)+'&reference='+encodeURIComponent(data.reference_number);
   const receiptBody=fullName+' submitted an application payment receipt for '+programme+' ('+academic_session+'). Application reference: '+data.reference_number+'. Receipt ID: '+evidenceId+'. Finance review is required.';
   const financeRows=financeRecipients.map(member=>({staff_account_id:member.account_id,notification_key:receiptKey,category:'application',title:'Application payment receipt needs review',body:receiptBody,action_url:receiptUrl}));
   const financeSaved=await db.from('upec_staff_notifications').upsert(financeRows,{onConflict:'staff_account_id,notification_key',ignoreDuplicates:true});
   if(financeSaved.error)throw financeSaved.error;
   const financeIds=financeRecipients.map(member=>member.account_id);
   const financeAccounts=await db.from('local_accounts').select('id,email').in('id',financeIds);
   if(financeAccounts.error)throw financeAccounts.error;
   for(const member of financeRecipients){
    try{await queuePush({key:'staff-'+receiptKey+':'+member.account_id,to:member.account_id,title:'Application receipt needs review',body:fullName+' · '+data.reference_number+' · Receipt '+evidenceId,url:receiptUrl,data:{type:'application_payment_receipt',receiptId:evidenceId,applicationId:data.id,reference:data.reference_number}});}catch(pushError){console.warn('Finance receipt push could not be queued:',pushError?.message||'delivery unavailable');}
   }
   for(const account of financeAccounts.data||[]){
    if(!account.email)continue;
    try{await queueEmail({key:'staff-email-'+receiptKey+':'+account.id,to:account.email,subject:'Application payment receipt ready for review | University Pathway Educational Consult',text:'A new application payment receipt has been submitted and is ready for Finance review.\n\nStudent: '+fullName+'\nApplication reference: '+data.reference_number+'\nReceipt ID: '+evidenceId+'\nProgramme: '+programme+'\nAcademic session: '+academic_session+'\n\nOpen Finance & Payments in the Admin Desk and select this receipt to review the securely stored evidence.'});}catch(emailError){console.warn('Finance receipt email could not be queued:',emailError?.message||'delivery unavailable');}
   }
  }
 }catch(notificationError){console.error('Application submitted but staff notification could not be recorded:',notificationError?.message||'notification unavailable');}
 res.status(201).json({application:data});
}));
router.patch('/applications/:id/subjects',wrap(async(req,res)=>{
 const {selectedSubjects}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id)||!Array.isArray(selectedSubjects)||selectedSubjects.length<1||selectedSubjects.length>8||selectedSubjects.some(x=>typeof x!=='string'||!x.trim()))return res.status(400).json({error:'Choose valid subjects.'});
 const existing=await db.from('local_student_applications').select('id,programme,status,form_data,subjects').eq('id',req.params.id).eq('account_id',req.actor.sub).maybeSingle();
 if(existing.error)throw existing.error;
 if(!existing.data)return res.status(404).json({error:'Application not found.'});
 if(!['IJMB','WAEC','OLEVEL','JAMB','UTME'].includes(existing.data.programme.toUpperCase())||['rejected'].includes(existing.data.status))return res.status(409).json({error:'Subject selection cannot be updated for this application.'});
 if(Array.isArray(existing.data.subjects)&&existing.data.subjects.length)return res.status(409).json({error:'Subjects already selected; contact admissions to request a change.'});
 const programmeRecord=await db.from('upec_academic_programmes').select('id').eq('code',existing.data.programme).maybeSingle();
 if(programmeRecord.error)throw programmeRecord.error;if(!programmeRecord.data)return res.status(409).json({error:'Programme not configured.'});
 const available=await db.from('upec_academic_subjects').select('code').eq('programme_id',programmeRecord.data.id).eq('active',true);
 if(available.error)throw available.error;const codes=new Set((available.data||[]).map(x=>x.code));
 if(new Set(selectedSubjects).size!==selectedSubjects.length||selectedSubjects.some(x=>!codes.has(x)))return res.status(400).json({error:'Choose distinct approved subjects.'});
 const combinations=await db.from('upec_subject_combinations').select('subject_codes').eq('programme_id',programmeRecord.data.id).eq('active',true);
 if(combinations.error)throw combinations.error;
 if((combinations.data||[]).length>0&&!combinations.data.some(row=>row.subject_codes.length===selectedSubjects.length&&row.subject_codes.every(x=>selectedSubjects.includes(x))))return res.status(400).json({error:'Select an approved subject combination.'});
 const {data,error}=await db.from('local_student_applications').update({subjects:selectedSubjects,form_data:{...existing.data.form_data,selectedSubjects}}).eq('id',req.params.id).eq('account_id',req.actor.sub).select('id,subjects').single();
 if(error)throw error;res.json({application:data});
}));
router.get('/applications/list',wrap(async(req,res)=>{
 const {data,error}=await db.from('local_student_applications').select('id,reference_number,programme,academic_session,status,student_registration_number,submitted_at,subjects').eq('account_id',req.actor.sub).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;res.json({applications:data||[]});
}));
router.get('/finance/payments',wrap(async(req,res)=>{
 // Fetch every invoice owned by the signed-in student; a fixed limit can hide older receipts.
 const readInvoices=async(table,columns,orderColumn)=>{
  const rows=[];
  for(let offset=0;;offset+=1000){
   const {data,error}=await db.from(table).select(columns).eq('student_account_id',req.actor.sub)
    .order(orderColumn,{ascending:false}).order('id',{ascending:true}).range(offset,offset+999);
   if(error)throw error;
   const batch=data||[];rows.push(...batch);
   if(batch.length<1000)break;
  }
  return rows;
 };
 const [m,g]=await Promise.all([
  readInvoices('upec_student_monthly_fees','id,programme_code,billing_month','billing_month'),
  readInvoices('upec_registration_invoices','id,programme_code,academic_session','created_at')
 ]);
 // Read every ledger page so older receipts are never silently hidden by the 150-row cap.
 const readLedger=async(table,invoiceIds)=>{
  const rows=[];
  // Keep IN filters bounded to avoid oversized PostgREST URLs for students with long histories.
  for(let group=0;group<invoiceIds.length;group+=100){
   const ids=invoiceIds.slice(group,group+100);
   for(let offset=0;;offset+=1000){
    const {data,error}=await db.from(table).select('id,invoice_id,amount_ngn,reference,recorded_at')
     .in('invoice_id',ids).order('recorded_at',{ascending:true}).order('id',{ascending:true}).range(offset,offset+999);
    if(error)throw error;
    const batch=data||[];rows.push(...batch);
    if(batch.length<1000)break;
   }
  }
  return rows;
 };
 const [monthly,registration]=await Promise.all([
  readLedger('upec_fee_payments',m.map(x=>x.id)),
  readLedger('upec_registration_payments',g.map(x=>x.id))
 ]);
 const monthMap=new Map(m.map(x=>[x.id,x])),regMap=new Map(g.map(x=>[x.id,x]));
 const withReceiptNumber=(payment)=>({...payment,receipt_number:createStudentPaymentReceiptNumber(payment),receipt_status:'verified'});
 const payments=[
  ...monthly.map(x=>withReceiptNumber({...x,type:'monthly',programme_code:monthMap.get(x.invoice_id)?.programme_code,period:monthMap.get(x.invoice_id)?.billing_month})),
  ...registration.map(x=>withReceiptNumber({...x,type:'registration',programme_code:regMap.get(x.invoice_id)?.programme_code,period:regMap.get(x.invoice_id)?.academic_session}))
 ].sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at)||String(b.id).localeCompare(String(a.id)));
 res.json({payments});
}));
router.get('/finance/payments/:id/verify',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid payment reference.'});
 const [monthly,registration]=await Promise.all([
  db.from('upec_fee_payments').select('id,invoice_id,amount_ngn,reference,recorded_at').eq('id',req.params.id).maybeSingle(),
  db.from('upec_registration_payments').select('id,invoice_id,amount_ngn,reference,recorded_at').eq('id',req.params.id).maybeSingle()
 ]);
 if(monthly.error)throw monthly.error;
 if(registration.error)throw registration.error;
 const payment=monthly.data||registration.data;
 const type=monthly.data?'monthly':'registration';
 if(!payment|| (monthly.data&&registration.data))return res.status(404).json({verified:false,error:'Payment record not found.'});
 const table=type==='monthly'?'upec_student_monthly_fees':'upec_registration_invoices';
 const {data:invoice,error}=await db.from(table).select('id,student_account_id,programme_code').eq('id',payment.invoice_id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!invoice)return res.status(404).json({verified:false,error:'Payment record not found for this student.'});
 const receiptNumber=createStudentPaymentReceiptNumber(payment);
 res.json({verified:true,receipt_number:receiptNumber,payment:{id:payment.id,amount_ngn:payment.amount_ngn,reference:payment.reference,recorded_at:payment.recorded_at,type,programme_code:invoice.programme_code}});
}));
router.get('/finance/registration-invoices',wrap(async(req,res)=>{
 const invoices=[];
 for(let offset=0;;offset+=1000){
  const {data,error}=await db.from('upec_registration_invoices').select('id,programme_code,academic_session,fee_amount_ngn,amount_paid_ngn,status,created_at').eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).range(offset,offset+999);
  if(error)throw error;
  const batch=data||[];invoices.push(...batch);
  if(batch.length<1000)break;
 }
 res.json({invoices});
}));
router.get('/finance/monthly-receipts',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_monthly_payment_evidence').select('id,monthly_fee_id,review_status,rejection_reason,created_at').eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 res.json({receipts:data||[]});
}));
router.get('/finance/monthly-receipts/:id/preview',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_monthly_payment_evidence').select('storage_path,mime_type').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Receipt not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-application-payment').createSignedUrl(data.storage_path,60);
 if(previewError)throw previewError;
 res.json({url:preview.signedUrl,mimeType:data.mime_type,expiresInSeconds:60});
}));
router.post('/finance/monthly-receipts/upload-url',wrap(async(req,res)=>{
 const {monthlyFeeId,mimeType,sizeBytes}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(monthlyFeeId||''))return res.status(400).json({error:'Select a valid monthly fee.'});
 if(!['application/pdf','image/png','image/jpeg'].includes(mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>5242880)return res.status(400).json({error:'Choose a PDF, JPG or PNG receipt under 5 MB.'});
 const {data:fee,error:feeError}=await db.from('upec_student_monthly_fees').select('id,status,amount_due_ngn,amount_paid_ngn').eq('id',monthlyFeeId).eq('student_account_id',req.actor.sub).maybeSingle();
 if(feeError)throw feeError;
 if(!fee)return res.status(404).json({error:'Monthly fee not found.'});
 const {data:pendingReceipt,error:pendingError}=await db.from('upec_monthly_payment_evidence').select('id').eq('student_account_id',req.actor.sub).eq('monthly_fee_id',monthlyFeeId).eq('review_status','pending').maybeSingle();
 if(pendingError)throw pendingError;
 if(!fee)return res.status(404).json({error:'Monthly fee not found.'});
 if(fee.status==='waived'||Number(fee.amount_paid_ngn)>=Number(fee.amount_due_ngn))return res.status(409).json({error:'This monthly fee has no outstanding balance.'});
 if(pendingReceipt)return res.status(409).json({error:'A receipt for this monthly fee is already awaiting Finance review.'});
 const ext=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg';
 const path=req.actor.sub+'/monthly/'+crypto.randomUUID()+'.'+ext;
 const {data,error}=await db.storage.from('upec-application-payment').createSignedUploadUrl(path);
 if(error)throw error;
 res.json({path,signedUrl:data.signedUrl});
}));
router.post('/finance/monthly-receipts/confirm',wrap(async(req,res)=>{
 const {monthlyFeeId,path,mimeType}=req.body||{};
 const segments=typeof path==='string'?path.split('/'):[];
 if(!/^[0-9a-f-]{36}$/i.test(monthlyFeeId||'')||segments.length!==3||segments[0]!==req.actor.sub||segments[1]!=='monthly'||!/^[-0-9a-f]{36}[.](pdf|png|jpg)$/i.test(segments[2])||!['application/pdf','image/png','image/jpeg'].includes(mimeType)||!segments[2].endsWith(mimeType==='application/pdf'?'.pdf':mimeType==='image/png'?'.png':'.jpg'))return res.status(400).json({error:'Invalid receipt submission.'});
 const {data:fee,error:feeError}=await db.from('upec_student_monthly_fees').select('id,status,amount_due_ngn,amount_paid_ngn').eq('id',monthlyFeeId).eq('student_account_id',req.actor.sub).maybeSingle();
 if(feeError)throw feeError;
 if(!fee)return res.status(404).json({error:'Monthly fee not found.'});
 const {data:pendingReceipt,error:pendingError}=await db.from('upec_monthly_payment_evidence').select('id').eq('student_account_id',req.actor.sub).eq('monthly_fee_id',monthlyFeeId).eq('review_status','pending').maybeSingle();
 if(pendingError)throw pendingError;
 if(!fee)return res.status(404).json({error:'Monthly fee not found.'});
 if(fee.status==='waived'||Number(fee.amount_paid_ngn)>=Number(fee.amount_due_ngn))return res.status(409).json({error:'This monthly fee has no outstanding balance.'});
 if(pendingReceipt)return res.status(409).json({error:'A receipt for this monthly fee is already awaiting Finance review.'});
 const name=path.split('/')[2];
 const {data:files,error:storageError}=await db.storage.from('upec-application-payment').list(req.actor.sub+'/monthly',{search:name,limit:10});
 if(storageError)throw storageError;
 const stored=(files||[]).find(file=>file.name===name);
 const size=Number(stored?.metadata?.size);
 if(!Number.isInteger(size)||size<1||size>5242880)return res.status(409).json({error:'Receipt upload incomplete.'});
 const actualType=stored?.metadata?.mimetype||stored?.metadata?.contentType;
 if(actualType&&actualType!==mimeType)return res.status(409).json({error:'Uploaded receipt file type does not match.'});
 const {data,error}=await db.from('upec_monthly_payment_evidence').insert({student_account_id:req.actor.sub,monthly_fee_id:monthlyFeeId,storage_path:path,mime_type:mimeType,file_size_bytes:size,review_status:'pending'}).select('id,review_status').single();
 if(error)throw error;
 res.status(201).json({receipt:data});
}));
router.get('/finance/monthly-fees',wrap(async(req,res)=>{
 const fees=[];
 for(let offset=0;;offset+=1000){
  const {data,error}=await db.from('upec_student_monthly_fees').select('id,programme_code,delivery_mode,study_track,billing_month,due_on,amount_due_ngn,amount_paid_ngn,status').eq('student_account_id',req.actor.sub).order('billing_month',{ascending:false}).range(offset,offset+999);
  if(error)throw error;
  const batch=data||[];fees.push(...batch);
  if(batch.length<1000)break;
 }
 res.json({fees});
}));
router.get('/services',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_service_catalogue').select('code,name,description,allow_online,allow_physical,fee_ngn').eq('active',true).order('name');
 if(error)throw error;res.json({services:data||[]});
}));
router.get('/services/requests',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_service_requests').select('id,service_code,delivery_mode,requested_subject,preferred_schedule,status,scheduled_at,scheduled_end_at,session_location,fee_amount_ngn,payment_status,payment_reference,payment_evidence_uploaded_at,payment_verified_at,staff_notes,created_at').eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;res.json({requests:data||[]});
}));
router.post('/services/requests',wrap(async(req,res)=>{
 const {serviceCode,deliveryMode,requestedSubject,preferredSchedule}=req.body||{};
 if(!['extramural_lessons','educational_consultation'].includes(serviceCode)||!['online','physical'].includes(deliveryMode)||typeof requestedSubject!=='string'||requestedSubject.trim().length<3||requestedSubject.length>500||typeof preferredSchedule!=='string'||preferredSchedule.length>500)return res.status(400).json({error:'Enter a service, mode, request description and preferred schedule.'});
 const available=await db.from('upec_service_catalogue').select('active,allow_online,allow_physical').eq('code',serviceCode).maybeSingle();
 if(available.error)throw available.error;
 if(!available.data?.active||!(deliveryMode==='online'?available.data.allow_online:available.data.allow_physical))return res.status(409).json({error:'This service or delivery mode is currently unavailable.'});
 const {data,error}=await db.from('upec_service_requests').insert({student_account_id:req.actor.sub,service_code:serviceCode,delivery_mode:deliveryMode,requested_subject:requestedSubject.trim(),preferred_schedule:preferredSchedule.trim()}).select('id,status,created_at').single();
 if(error)throw error;res.status(201).json({request:data});
}));
router.get('/services/catalogue',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_service_catalogue').select('code,name,description,allow_online,allow_physical,fee_ngn,offerings').eq('active',true).order('name');
 if(error)throw error;res.json({services:data||[]});
}));
router.post('/services/requests/:id/payment/upload-url',wrap(async(req,res)=>{
 const id=req.params.id,{mimeType,sizeBytes}=req.body||{};
 if(!validUuid(id)||!['application/pdf','image/png','image/jpeg'].includes(mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>5242880)return res.status(400).json({error:'Choose a PDF, PNG or JPG receipt up to 5 MB.'});
 const {data:request,error}=await db.from('upec_service_requests').select('id,payment_status,fee_amount_ngn').eq('id',id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;if(!request)return res.status(404).json({error:'Service request not found.'});
 if(!['awaiting_payment','rejected'].includes(request.payment_status)||!Number(request.fee_amount_ngn))return res.status(409).json({error:'UPEC must issue a fee quotation before payment evidence can be submitted.'});
 const ext=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg';
 const path=req.actor.sub+'/services/'+id+'/'+crypto.randomUUID()+'.'+ext;
 const {data,error:uploadError}=await db.storage.from('upec-service-payment').createSignedUploadUrl(path);
 if(uploadError)throw uploadError;res.json({path,signedUrl:data.signedUrl});
}));
router.post('/services/requests/:id/payment/confirm',wrap(async(req,res)=>{
 const id=req.params.id,{path,mimeType}=req.body||{},parts=typeof path==='string'?path.split('/'):[],ext=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg';
 if(!validUuid(id)||parts.length!==4||parts[0]!==req.actor.sub||parts[1]!=='services'||parts[2]!==id||!/^[0-9a-f-]{36}\.(pdf|png|jpg)$/i.test(parts[3])||!parts[3].endsWith('.'+ext)||!['application/pdf','image/png','image/jpeg'].includes(mimeType))return res.status(400).json({error:'Invalid payment evidence upload.'});
 const {data:request,error}=await db.from('upec_service_requests').select('id,payment_status,fee_amount_ngn').eq('id',id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;if(!request)return res.status(404).json({error:'Service request not found.'});
 if(!['awaiting_payment','rejected'].includes(request.payment_status)||!Number(request.fee_amount_ngn))return res.status(409).json({error:'This request is not awaiting payment.'});
 const {data:files,error:storageError}=await db.storage.from('upec-service-payment').list(req.actor.sub+'/services/'+id,{search:parts[3],limit:10});
 if(storageError)throw storageError;const file=(files||[]).find(x=>x.name===parts[3]),size=Number(file?.metadata?.size);
 if(!Number.isInteger(size)||size<1||size>5242880)return res.status(409).json({error:'Receipt upload is incomplete or exceeds 5 MB.'});
 const {data,error:updateError}=await db.from('upec_service_requests').update({payment_status:'evidence_submitted',payment_reference:null,payment_evidence_path:path,payment_evidence_mime_type:mimeType,payment_evidence_size_bytes:size,payment_evidence_uploaded_at:new Date().toISOString(),payment_verified_by:null,payment_verified_at:null,updated_at:new Date().toISOString()}).eq('id',id).eq('student_account_id',req.actor.sub).select('id,payment_status').maybeSingle();
 if(updateError)throw updateError;if(!data)return res.status(409).json({error:'Payment state changed. Refresh and try again.'});
 const audit=await db.from('upec_service_request_payment_audit').insert({service_request_id:id,actor_id:req.actor.sub,action:'evidence_submitted',amount_ngn:request.fee_amount_ngn});
 if(audit.error)throw audit.error;res.json({request:data});
}));
router.get('/services/requests/:id/payment/preview',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid request ID.'});
 const {data,error}=await db.from('upec_service_requests').select('payment_evidence_path,payment_evidence_mime_type').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;if(!data?.payment_evidence_path)return res.status(404).json({error:'Payment evidence not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-service-payment').createSignedUrl(data.payment_evidence_path,60);
 if(previewError)throw previewError;res.json({url:preview.signedUrl,mimeType:data.payment_evidence_mime_type,expiresInSeconds:60});
}));
router.get('/hostel/requests',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_hostel_requests').select('id,application_id,status,staff_note,accommodation_detail,created_at').eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(50);
 if(error)throw error;res.json({requests:data||[]});
}));
router.post('/profile/photo/upload-url',wrap(async(req,res)=>{
 const {mimeType,sizeBytes}=req.body||{};
 if(!['image/jpeg','image/png'].includes(mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<=0||sizeBytes>5242880)return res.status(400).json({error:'Upload a JPG or PNG photograph no larger than 5 MB.'});
 const ext=mimeType==='image/png'?'png':'jpg';
 const path=req.actor.sub+'/'+Date.now()+'-'+Math.random().toString(36).slice(2)+'.'+ext;
 const {data,error}=await db.storage.from('upec-student-photos').createSignedUploadUrl(path);
 if(error)throw error;res.json({path,signedUrl:data.signedUrl,mimeType});
}));
router.post('/profile/photo/confirm',wrap(async(req,res)=>{
 const {path,mimeType}=req.body||{};
 if(typeof path!=='string'||!path.startsWith(req.actor.sub+'/')||!['image/jpeg','image/png'].includes(mimeType))return res.status(400).json({error:'Invalid photograph upload.'});
 const objectName=path.split('/').pop();
 const {data:list,error:listError}=await db.storage.from('upec-student-photos').list(req.actor.sub,{search:objectName,limit:20});
 if(listError)throw listError;
 const file=(list||[]).find(x=>x.name===objectName);
 if(!file||Number(file.metadata?.size)<=0||Number(file.metadata?.size)>5242880)return res.status(409).json({error:'Photograph was not uploaded successfully.'});
 const {error}=await db.from('upec_student_photos').upsert({student_account_id:req.actor.sub,storage_path:path,mime_type:mimeType,uploaded_at:new Date().toISOString()});
 if(error)throw error;res.json({saved:true});
}));
router.get('/profile/photo',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_student_photos').select('storage_path').eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;if(!data)return res.json({url:null});
 const url=await db.storage.from('upec-student-photos').createSignedUrl(data.storage_path,300);
 if(url.error)throw url.error;res.json({url:url.data.signedUrl});
}));
router.get('/applications/:id/documents',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_application_documents').select('id,document_type,original_filename,review_status,review_note,created_at').eq('student_account_id',req.actor.sub).eq('application_id',req.params.id).order('created_at',{ascending:false});
 if(error)throw error;res.json({documents:data||[]});
}));
router.get('/documents/:id/view',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid document ID.'});
 const {data,error}=await db.from('upec_application_documents').select('storage_path').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Document not found.'});
 const signed=await db.storage.from('upec-application-documents').createSignedUrl(data.storage_path,120);
 if(signed.error)throw signed.error;
 res.json({url:signed.data.signedUrl});
}));
router.post('/applications/:id/documents/upload-url',wrap(async(req,res)=>{
 const {mimeType,sizeBytes}=req.body||{};
 const app=await db.from('local_student_applications').select('id').eq('id',req.params.id).eq('account_id',req.actor.sub).maybeSingle();
 if(app.error)throw app.error;if(!app.data)return res.status(404).json({error:'Application not found.'});
 if(!['application/pdf','image/jpeg','image/png'].includes(mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>5242880)return res.status(400).json({error:'Choose a PDF, JPG or PNG up to 5 MB.'});
 const suffix=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg';
 const path=req.actor.sub+'/'+req.params.id+'/'+crypto.randomUUID()+'.'+suffix;
 const {data,error}=await db.storage.from('upec-application-documents').createSignedUploadUrl(path);
 if(error)throw error;res.json({signedUrl:data.signedUrl,path});
}));
router.post('/applications/:id/documents/confirm',wrap(async(req,res)=>{
 const {path,mimeType,documentType,filename}=req.body||{};
 if(typeof path!=='string'||!path.startsWith(req.actor.sub+'/'+req.params.id+'/')||!['application/pdf','image/jpeg','image/png'].includes(mimeType)||!['academic_result','certificate','identification','other'].includes(documentType)||typeof filename!=='string'||!filename.trim()||filename.length>180)return res.status(400).json({error:'Invalid document metadata.'});
 const app=await db.from('local_student_applications').select('id').eq('id',req.params.id).eq('account_id',req.actor.sub).maybeSingle();
 if(app.error)throw app.error;if(!app.data)return res.status(404).json({error:'Application not found.'});
 const parts=path.split('/');const {data:files,error:storageError}=await db.storage.from('upec-application-documents').list(parts.slice(0,-1).join('/'),{search:parts.at(-1),limit:10});
 if(storageError)throw storageError;const file=(files||[]).find(x=>x.name===parts.at(-1)),size=Number(file?.metadata?.size);
 if(!Number.isInteger(size)||size<1||size>5242880)return res.status(409).json({error:'Upload incomplete or oversized.'});
 const {data,error}=await db.from('upec_application_documents').insert({application_id:req.params.id,student_account_id:req.actor.sub,document_type:documentType,storage_path:path,original_filename:filename.trim(),mime_type:mimeType,file_size_bytes:size}).select('id,review_status').single();
 if(error)throw error;res.status(201).json({document:data});
}));
router.post('/support/attachments/upload-url',wrap(async(req,res)=>{
 const {name,mimeType,sizeBytes}=req.body||{};
 const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','video/mp4':'mp4'};
 if(typeof name!=='string'||!name.trim()||name.length>180||!Object.hasOwn(types,mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>20971520)return res.status(400).json({error:'Choose a JPG, PNG, WebP, PDF or MP4 file up to 20 MB.'});
 const path=req.actor.sub+'/'+crypto.randomUUID()+'.'+types[mimeType];
 const {data,error}=await db.storage.from('upec-support-chat').createSignedUploadUrl(path);
 if(error)throw error;
 res.json({path,uploadUrl:data.signedUrl,token:data.token});
}));
const supportFiles=async messages=>{
 if(!messages.length)return messages;
 const activeIds=messages.filter(m=>!m.deleted_at).map(m=>m.id);
 if(!activeIds.length)return messages.map(m=>({...m,attachments:[]}));
 const {data,error}=await db.from('upec_support_attachments').select('id,message_id,file_name,mime_type,size_bytes,position').in('message_id',activeIds).order('position');
 if(error)throw error;
 return messages.map(m=>({...m,attachments:(data||[]).filter(f=>f.message_id===m.id)}));
};
router.get('/support/messages',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_support_messages').select('id,author_role,body,created_at,edited_at,deleted_at,attachment_path,attachment_name,attachment_mime,attachment_size').eq('student_account_id',req.actor.sub).order('created_at',{ascending:true}).limit(200);
 if(error)throw error;res.json({messages:await supportFiles(data||[])});
}));
router.patch('/support/messages/:messageId',wrap(async(req,res)=>{
 const body=typeof req.body?.body==='string'?req.body.body.trim():'';
 if(!/^[0-9a-f-]{36}$/i.test(req.params.messageId)||!body||body.length>3000)return res.status(400).json({error:'Message text must contain 1–3000 characters.'});
 const {data,error}=await db.from('upec_support_messages').update({body,edited_at:new Date().toISOString()}).eq('id',req.params.messageId).eq('student_account_id',req.actor.sub).eq('author_account_id',req.actor.sub).eq('author_role','student').select('id,author_role,body,created_at,edited_at,deleted_at').is('deleted_at',null).maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Your message could not be found or is no longer editable.'});
 res.json({message:data});
}));
router.delete('/support/messages/:messageId',wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.messageId))return res.status(400).json({error:'Invalid message ID.'});
 const {data:message,error}=await db.from('upec_support_messages').update({body:'',deleted_at:new Date().toISOString(),edited_at:null,attachment_path:null,attachment_name:null,attachment_mime:null,attachment_size:null}).eq('id',req.params.messageId).eq('student_account_id',req.actor.sub).eq('author_account_id',req.actor.sub).eq('author_role','student').is('deleted_at',null).select('id,deleted_at').maybeSingle();
 if(error)throw error;if(!message)return res.status(404).json({error:'Your message could not be found or is already deleted.'});
 const {data:files,error:fileError}=await db.from('upec_support_attachments').select('storage_path').eq('message_id',message.id);
 if(fileError)throw fileError;
 const paths=(files||[]).map(file=>file.storage_path).filter(Boolean);
 if(paths.length){const {error:storageError}=await db.storage.from('upec-support-chat').remove(paths);if(storageError)console.error('Support attachment cleanup failed:',storageError);}
 const {error:deleteFilesError}=await db.from('upec_support_attachments').delete().eq('message_id',message.id);
 if(deleteFilesError)throw deleteFilesError;
 res.json({deleted:true,id:message.id,deleted_at:message.deleted_at});
}));
router.get('/support/attachments/:messageId',wrap(async(req,res)=>{
 const {data:message,error}=await db.from('upec_support_messages').select('id,attachment_path,attachment_mime,deleted_at').eq('id',req.params.messageId).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!message?.attachment_path||message.deleted_at)return res.status(404).json({error:'Attachment not found.'});
 const {data,error:signError}=await db.storage.from('upec-support-chat').createSignedUrl(message.attachment_path,3600);
 if(signError)throw signError;
 res.json({url:data.signedUrl,mimeType:message.attachment_mime||null,expiresInSeconds:3600});
}));
router.get('/support/files/:fileId',wrap(async(req,res)=>{
 const {data:file,error}=await db.from('upec_support_attachments').select('storage_path,message_id').eq('id',req.params.fileId).maybeSingle();
 if(error)throw error;if(!file)return res.status(404).json({error:'File not found.'});
 const {data:message,error:ownerError}=await db.from('upec_support_messages').select('id').eq('id',file.message_id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(ownerError)throw ownerError;if(!message)return res.status(404).json({error:'File not found.'});
 const {data,error:signError}=await db.storage.from('upec-support-chat').createSignedUrl(file.storage_path,3600);
 if(signError)throw signError;res.json({url:data.signedUrl});
}));
router.post('/support/messages',wrap(async(req,res)=>{
 const {body='',attachments=[]}=req.body||{};
 if(typeof body!=='string'||body.length>3000||!Array.isArray(attachments)||attachments.length>10||(!body.trim()&&!attachments.length))return res.status(400).json({error:'Enter a message or select up to 10 files.'});
 const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','video/mp4':'mp4'};
 const files=[];
 for(const f of attachments){
  if(!f||typeof f.path!=='string'||f.path.split('/').length!==2||!f.path.startsWith(req.actor.sub+'/')||!Object.hasOwn(types,f.mime)||!f.path.endsWith('.'+types[f.mime])||typeof f.name!=='string'||!f.name.trim()||f.name.length>180||!Number.isInteger(f.size)||f.size<1||f.size>20971520||files.some(v=>v.storage_path===f.path))return res.status(400).json({error:'Invalid file in attachment group.'});
  const {data:stored,error:storageError}=await db.storage.from('upec-support-chat').list(req.actor.sub,{search:f.path.split('/')[1]});
  if(storageError)throw storageError;
  if(!(stored||[]).some(v=>v.name===f.path.split('/')[1]&&Number(v.metadata?.size)===f.size))return res.status(400).json({error:'Upload every selected file before sending.'});
  files.push({storage_path:f.path,file_name:f.name,mime_type:f.mime,size_bytes:f.size,position:files.length});
 }
 const {data:message,error}=await db.from('upec_support_messages').insert({student_account_id:req.actor.sub,author_account_id:req.actor.sub,author_role:'student',body:body.trim()}).select('id,author_role,body,created_at').single();
 if(error)throw error;
 if(files.length){const {error:fileError}=await db.from('upec_support_attachments').insert(files.map(file=>({...file,message_id:message.id})));if(fileError){await db.from('upec_support_messages').delete().eq('id',message.id);throw fileError;}}
 res.status(201).json({message:(await supportFiles([message]))[0]});
}));
router.get('/exam-registrations',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_exam_registrations').select('id,exam_body,exam_year,registration_number,examination_number,centre_name,exam_date,status,verified_at,evidence_storage_path,verification_source,verification_note').eq('student_account_id',req.actor.sub).order('exam_year',{ascending:false}).limit(50);
 if(error)throw error;res.json({registrations:data||[]});
}));

router.get('/exam-registrations/:id/evidence/preview',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid registration ID.'});
 const {data,error}=await db.from('upec_exam_registrations').select('evidence_storage_path,evidence_mime_type').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;if(!data?.evidence_storage_path)return res.status(404).json({error:'Official evidence is not available.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-exam-registration-evidence').createSignedUrl(data.evidence_storage_path,60);
 if(previewError)throw previewError;res.json({url:preview.signedUrl,mimeType:data.evidence_mime_type,expiresInSeconds:60});
}));
router.get('/finance/registration-receipts',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_registration_payment_evidence').select('id,invoice_id,transfer_amount_ngn,bank_reference,review_status,rejection_reason,created_at,reviewed_at').eq('student_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;res.json({receipts:data||[]});
}));
router.get('/finance/registration-receipts/:id/preview',wrap(async(req,res)=>{
 if(!validUuid(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_registration_payment_evidence').select('storage_path,mime_type').eq('id',req.params.id).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Receipt not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-application-payment').createSignedUrl(data.storage_path,60);
 if(previewError)throw previewError;
 res.json({url:preview.signedUrl,mimeType:data.mime_type,expiresInSeconds:60});
}));
router.post('/finance/registration-receipts/upload-url',wrap(async(req,res)=>{
 const {invoiceId,mimeType,sizeBytes,amountNgn,bankReference}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(invoiceId||''))return res.status(400).json({error:'Select a valid registration invoice.'});
 if(!['application/pdf','image/png','image/jpeg'].includes(mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>5242880)return res.status(400).json({error:'Choose a PDF, JPG or PNG receipt up to 5 MB.'});
 if(!Number.isFinite(amountNgn)||amountNgn<=0||typeof bankReference!=='string'||bankReference.trim().length<3||bankReference.trim().length>120)return res.status(400).json({error:'Enter the transferred amount and bank reference.'});
 const {data:invoice,error:invoiceError}=await db.from('upec_registration_invoices').select('id,fee_amount_ngn,amount_paid_ngn,status').eq('id',invoiceId).eq('student_account_id',req.actor.sub).maybeSingle();
 if(invoiceError)throw invoiceError;if(!invoice||invoice.status==='paid'||amountNgn>Number(invoice.fee_amount_ngn)-Number(invoice.amount_paid_ngn))return res.status(409).json({error:'Invoice is unavailable or the transfer exceeds its outstanding balance.'});
 const ext=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg',path=req.actor.sub+'/registration/'+crypto.randomUUID()+'.'+ext;
 const {data,error}=await db.storage.from('upec-application-payment').createSignedUploadUrl(path);
 if(error)throw error;res.json({path,signedUrl:data.signedUrl});
}));
router.post('/finance/registration-receipts/confirm',wrap(async(req,res)=>{
 const {invoiceId,path,mimeType,amountNgn,bankReference}=req.body||{},parts=typeof path==='string'?path.split('/'):[],suffix=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg';
 if(!/^[0-9a-f-]{36}$/i.test(invoiceId||'')||parts.length!==3||parts[0]!==req.actor.sub||parts[1]!=='registration'||!/^[-0-9a-f]{36}\.(pdf|png|jpg)$/i.test(parts[2])||!parts[2].endsWith('.'+suffix)||!['application/pdf','image/png','image/jpeg'].includes(mimeType)||!Number.isFinite(amountNgn)||amountNgn<=0||typeof bankReference!=='string'||bankReference.trim().length<3||bankReference.trim().length>120)return res.status(400).json({error:'Invalid registration receipt submission.'});
 const {data:invoice,error:invoiceError}=await db.from('upec_registration_invoices').select('id,fee_amount_ngn,amount_paid_ngn,status').eq('id',invoiceId).eq('student_account_id',req.actor.sub).maybeSingle();
 if(invoiceError)throw invoiceError;if(!invoice||invoice.status==='paid'||amountNgn>Number(invoice.fee_amount_ngn)-Number(invoice.amount_paid_ngn))return res.status(409).json({error:'Invoice is unavailable or the transfer exceeds its outstanding balance.'});
 const {data:files,error:storageError}=await db.storage.from('upec-application-payment').list(req.actor.sub+'/registration',{search:parts[2],limit:10});
 if(storageError)throw storageError;const file=(files||[]).find(x=>x.name===parts[2]),size=Number(file?.metadata?.size);
 if(!Number.isInteger(size)||size<1||size>5242880)return res.status(409).json({error:'Receipt upload incomplete or oversized.'});
 const {data,error}=await db.from('upec_registration_payment_evidence').insert({student_account_id:req.actor.sub,invoice_id:invoiceId,storage_path:path,mime_type:mimeType,file_size_bytes:size,transfer_amount_ngn:amountNgn,bank_reference:bankReference.trim()}).select('id,review_status,created_at').single();
 if(error?.code==='23505')return res.status(409).json({error:'This receipt or bank reference has already been submitted.'});if(error)throw error;
 res.status(201).json({receipt:data});
}));

export default router;
