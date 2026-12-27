import {staffBachsPayments} from './bachs-payments.js';
import {studentLessonFeeChangeEmail,lessonFeeChangeEmail} from './fee-email-templates.js';
import {queueEmail,queuePush,processEmailOutbox,processPushOutbox} from './notification-worker.js';
import {isMailerConfigured} from './mail.js';
import academicRoutes from './academic-routes.js';
import {siteContentStaff} from './site-content.js';
import guardianCbtRoutes from './guardian-cbt-routes.js';
import {Router} from 'express';
import crypto from 'node:crypto';
import {supabaseAdmin as db} from './db.js';
import {requireRole,signToken} from './security.js';

const router=Router();
// TODO: add distributed rate limiting and account lockout before production rollout.
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const normalize=value=>String(value||'').trim().toLowerCase();
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const hashPassword=password=>new Promise((resolve,reject)=>crypto.scrypt(password,process.env.AUTH_PASSWORD_PEPPER,64,(err,key)=>err?reject(err):resolve(key.toString('hex'))));
const sameHash=(left,right)=>{const a=Buffer.from(left||'','hex'),b=Buffer.from(right||'','hex');return a.length===b.length&&a.length===64&&crypto.timingSafeEqual(a,b);};
const rolePermissions={
 super_admin:['applications.read','applications.review','staff.manage','content.manage','cbt.manage','finance.manage','students.manage'],
 admin:['applications.read','applications.review','content.manage','finance.manage','students.manage'],
 admissions_officer:['applications.read','applications.review'],
 teacher:[],cbt_manager:['cbt.manage'],content_editor:['content.manage']
};
const permissionsFor=member=>member.role==='super_admin'?rolePermissions.super_admin:[...new Set([...(rolePermissions[member.role]||[]),...(member.permissions||[])])];
const memberFor=async id=>{
 const {data,error}=await db.from('local_staff_members').select('account_id,role,permissions,active').eq('account_id',id).maybeSingle();
 if(error)throw error;
 return data?.active?data:null;
};
router.post('/auth/login',wrap(async(req,res)=>{
 const email=normalize(req.body?.email),password=req.body?.password;
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||typeof password!=='string'||password.length>128)return res.status(400).json({error:'Enter valid staff credentials.'});
 const {data:account,error}=await db.from('local_accounts').select('id,email,password_hash,verified_at').eq('email',email).maybeSingle();
 if(error)throw error;
 const candidate=await hashPassword(password);
 if(!account||!sameHash(account.password_hash,candidate)||!account.verified_at)return res.status(401).json({error:'Invalid staff credentials.'});
 const member=await memberFor(account.id);
 if(!member)return res.status(403).json({error:'Staff access is not enabled for this account.'});
 res.json({token:signToken({sub:account.id,role:'staff'},1800)});
}));
router.use(requireRole('staff'));
router.use(wrap(async(req,res,next)=>{
 const member=await memberFor(req.actor.sub);
 if(!member)return res.status(403).json({error:'Staff access denied.'});
 req.staff={...member,permissions:permissionsFor(member)};
 next();
}));
router.use('/finance/bachs-payments',staffBachsPayments);
router.use('/academic',academicRoutes);
router.use('/website-content',siteContentStaff);
router.use('/assessments',guardianCbtRoutes);
router.get('/me',(req,res)=>res.json({id:req.actor.sub,role:req.staff.role,permissions:req.staff.permissions}));
const permit=permission=>(req,res,next)=>req.staff.permissions.includes(permission)?next():res.status(403).json({error:'Insufficient staff permissions.'});
const staffRoles=['super_admin','admin','admissions_officer','teacher','cbt_manager','content_editor'];
const staffPermissionKeys=['applications.read','applications.review','staff.manage','content.manage','cbt.manage','finance.manage','students.manage'];
const canManageTarget=(actor,target)=>{
 if(actor.role==='super_admin')return true;
 return target.role!=='super_admin';
};
const writeStaffAudit=async(actorId,targetId,action,details={})=>{
 const {error}=await db.from('local_staff_audit_logs').insert({actor_account_id:actorId,target_account_id:targetId,action,details});
 if(error)throw error;
};
router.get('/members',permit('staff.manage'),wrap(async(req,res)=>{
 const limit=Math.min(200,Math.max(1,Number.parseInt(String(req.query.limit||'50'),10)||50));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 const {data,error,count}=await db.from('local_staff_members').select('account_id,role,permissions,active,created_at,updated_at',{count:'exact'}).order('created_at',{ascending:false}).range(offset,offset+limit-1);
 if(error)throw error;
 const members=data||[],ids=members.map(member=>member.account_id);
 const accounts=ids.length?await db.from('local_accounts').select('id,email,full_name,verified_at,created_at').in('id',ids):{data:[],error:null};
 if(accounts.error)throw accounts.error;
 const byId=new Map((accounts.data||[]).map(account=>[account.id,account]));
 res.json({members:members.map(member=>({...member,email:byId.get(member.account_id)?.email||null,full_name:byId.get(member.account_id)?.full_name||null,verified:!!byId.get(member.account_id)?.verified_at,account_created_at:byId.get(member.account_id)?.created_at||null})),total:count??0,limit,offset,hasMore:offset+members.length<(count??0),actorRole:req.staff.role,roles:staffRoles,permissionKeys:staffPermissionKeys});
}));
router.post('/members',permit('staff.manage'),wrap(async(req,res)=>{
 const email=normalize(req.body?.email),role=String(req.body?.role||'teacher');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!staffRoles.includes(role))return res.status(400).json({error:'Enter a valid existing account email and staff role.'});
 if(['super_admin','admin'].includes(role)&&req.staff.role!=='super_admin')return res.status(403).json({error:'Only a Super Admin can appoint an Administrator or Super Admin.'});
 const {data:account,error:accountError}=await db.from('local_accounts').select('id,email,full_name,verified_at').eq('email',email).maybeSingle();
 if(accountError)throw accountError;
 if(!account)return res.status(404).json({error:'No registered account exists for this email. The person must create an account first.'});
 if(!account.verified_at)return res.status(409).json({error:'This account must verify its email before staff access can be enabled.'});
 const {data:existing,error:lookupError}=await db.from('local_staff_members').select('account_id,role,active').eq('account_id',account.id).maybeSingle();
 if(lookupError)throw lookupError;
 if(existing?.active)return res.status(409).json({error:'This account is already an active staff member.'});
 if(existing&&!canManageTarget(req.staff,existing))return res.status(403).json({error:'You cannot modify this staff member.'});
 const {data,error}=await db.from('local_staff_members').upsert({account_id:account.id,role,permissions:[],active:true,updated_at:new Date().toISOString()},{onConflict:'account_id'}).select('account_id,role,permissions,active,created_at,updated_at').single();
 if(error)throw error;
 await writeStaffAudit(req.actor.sub,account.id,'staff_added',{role,reactivated:!!existing});
 res.status(201).json({member:{...data,email:account.email,full_name:account.full_name}});
}));
router.patch('/members/:id',permit('staff.manage'),wrap(async(req,res)=>{
 const id=req.params.id;
 if(!uuid(id))return res.status(400).json({error:'Invalid staff account ID.'});
 const {data:target,error:targetError}=await db.from('local_staff_members').select('account_id,role,permissions,active').eq('account_id',id).maybeSingle();
 if(targetError)throw targetError;
 if(!target)return res.status(404).json({error:'Staff member not found.'});
 if(!canManageTarget(req.staff,target))return res.status(403).json({error:'You cannot modify a Super Admin.'});
 const body=req.body||{},updates={},actions=[];
 if(Object.hasOwn(body,'role')){
  if(!staffRoles.includes(body.role))return res.status(400).json({error:'Select a valid staff role.'});
  if(['super_admin','admin'].includes(body.role)&&req.staff.role!=='super_admin')return res.status(403).json({error:'Only a Super Admin can appoint an Administrator or Super Admin.'});
  if(target.role==='super_admin'&&body.role!=='super_admin')return res.status(403).json({error:'A Super Admin role can only be changed by another Super Admin.'});
  if(body.role!==target.role){updates.role=body.role;actions.push(['role_changed',{from:target.role,to:body.role}]);}
 }
 if(Object.hasOwn(body,'permissions')){
  if(!Array.isArray(body.permissions)||body.permissions.some(value=>!staffPermissionKeys.includes(value))||new Set(body.permissions).size!==body.permissions.length)return res.status(400).json({error:'Permissions contain an unsupported or duplicate value.'});
  if(req.staff.role!=='super_admin'&&body.permissions.includes('staff.manage'))return res.status(403).json({error:'Only a Super Admin can grant staff-management permission.'});
  if(JSON.stringify([...body.permissions].sort())!==JSON.stringify([...(target.permissions||[])].sort())){updates.permissions=body.permissions;actions.push(['permissions_changed',{permissions:body.permissions}]);}
 }
 if(Object.hasOwn(body,'active')){
  if(typeof body.active!=='boolean')return res.status(400).json({error:'Active status must be true or false.'});
  if(id===req.actor.sub&&!body.active)return res.status(409).json({error:'You cannot deactivate your own staff account.'});
  if(target.role==='super_admin'&&!body.active&&req.staff.role!=='super_admin')return res.status(403).json({error:'Only a Super Admin can deactivate another Super Admin.'});
  if(body.active!==target.active){updates.active=body.active;actions.push([body.active?'staff_activated':'staff_deactivated',{}]);}
 }
 if(!Object.keys(updates).length)return res.json({member:target,unchanged:true});
 updates.updated_at=new Date().toISOString();
 const {data,error}=await db.from('local_staff_members').update(updates).eq('account_id',id).select('account_id,role,permissions,active,created_at,updated_at').single();
 if(error)throw error;
 for(const [action,details] of actions)await writeStaffAudit(req.actor.sub,id,action,details);
 res.json({member:data});
}));
router.get('/members/audit',permit('staff.manage'),wrap(async(req,res)=>{
 const limit=Math.min(100,Math.max(1,Number.parseInt(String(req.query.limit||'50'),10)||50));
 const {data,error}=await db.from('local_staff_audit_logs').select('id,actor_account_id,target_account_id,action,details,created_at').order('created_at',{ascending:false}).limit(limit);
 if(error)throw error;
 const ids=[...new Set((data||[]).flatMap(row=>[row.actor_account_id,row.target_account_id]).filter(Boolean))];
 const accounts=ids.length?await db.from('local_accounts').select('id,email,full_name').in('id',ids):{data:[],error:null};
 if(accounts.error)throw accounts.error;
 const byId=new Map((accounts.data||[]).map(account=>[account.id,account]));
 res.json({events:(data||[]).map(row=>({...row,actor:byId.get(row.actor_account_id)||null,target:byId.get(row.target_account_id)||null}))});
}));
// Accurate dashboard counts are calculated across the full database, not the
// first 100 application records returned to the admissions review table.
router.get('/applications/metrics',permit('applications.read'),wrap(async(req,res)=>{
 const statuses=['submitted','under_review','approved','action_required','rejected'];
 const queries=[db.from('local_student_applications').select('id',{count:'exact',head:true}),
  ...statuses.map(status=>db.from('local_student_applications').select('id',{count:'exact',head:true}).eq('status',status))];
 const results=await Promise.all(queries);
 const failure=results.find(result=>result.error);
 if(failure)throw failure.error;
 const counts=Object.fromEntries(statuses.map((status,index)=>[status,results[index+1].count??0]));
 const [students,staff]=await Promise.all([
  db.from('local_accounts').select('id',{count:'exact',head:true}),
  db.from('local_staff_members').select('account_id')
 ]);
 if(students.error)throw students.error;if(staff.error)throw staff.error;
 res.json({total:results[0].count??0,students:Math.max(0,(students.count??0)-(staff.data||[]).length),...counts});
}));
// Dashboard analytics are permission-aware and only report persisted records.
router.get('/dashboard/analytics',wrap(async(req,res)=>{
 const permissions=new Set(req.staff.permissions||[]);
 const canAdmissions=permissions.has('applications.read');
 const canFinance=permissions.has('finance.manage');
 const canCbt=permissions.has('cbt.manage')||permissions.has('applications.read');
 const canAttendance=permissions.has('applications.read')||permissions.has('students.manage')||permissions.has('cbt.manage');
 if(!canAdmissions&&!canFinance&&!canCbt&&!canAttendance)return res.status(403).json({error:'You do not have permission to view dashboard analytics.'});
 const now=new Date();
 const start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-5,1));
 const startDate=start.toISOString();
 const dateKey=value=>String(value||'').slice(0,7);
 const months=Array.from({length:6},(_,index)=>{
  const date=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+index,1));
  return {key:date.toISOString().slice(0,7),label:date.toLocaleDateString('en-NG',{month:'short',year:'2-digit',timeZone:'UTC'})};
 });
 const empty=()=>months.map(month=>({month:month.label,value:0}));
 const series={
  enrolments:empty(),
  feeCollections:empty(),
  attendance:empty(),
  cbt:empty()
 };
 const availability={enrolments:canAdmissions,feeCollections:canFinance,attendance:canAttendance,cbt:canCbt};
 const summary={students:null,totalFeesCollected:null,attendanceRate:null,cbtAverage:null};
 const failures=[];
 const jobs=[];
 if(canAdmissions)jobs.push((async()=>{
  const [approved,accounts,staff]=await Promise.all([
   db.from('local_student_applications').select('created_at').eq('status','approved').gte('created_at',startDate).order('created_at').limit(10000),
   db.from('local_accounts').select('id',{count:'exact',head:true}),
   db.from('local_staff_members').select('account_id')
  ]);
  if(approved.error)throw approved.error;if(accounts.error)throw accounts.error;if(staff.error)throw staff.error;
  const counts=new Map(months.map(m=>[m.key,0]));
  for(const row of approved.data||[]){const key=dateKey(row.created_at);if(counts.has(key))counts.set(key,counts.get(key)+1);}
  series.enrolments=months.map(m=>({month:m.label,value:counts.get(m.key)||0}));
  summary.students=Math.max(0,(accounts.count||0)-(staff.data||[]).length);
 })().catch(error=>{availability.enrolments=false;failures.push({source:'enrolments',error});}));
 if(canFinance)jobs.push((async()=>{
  const [monthly,registration]=await Promise.all([
   db.from('upec_fee_payments').select('amount_ngn,recorded_at').gte('recorded_at',startDate).order('recorded_at').limit(10000),
   db.from('upec_registration_payments').select('amount_ngn,recorded_at').gte('recorded_at',startDate).order('recorded_at').limit(10000)
  ]);
  if(monthly.error)throw monthly.error;if(registration.error)throw registration.error;
  const totals=new Map(months.map(m=>[m.key,0]));
  let grandTotal=0;
  for(const row of [...(monthly.data||[]),...(registration.data||[])]){const amount=Number(row.amount_ngn)||0;grandTotal+=amount;const key=dateKey(row.recorded_at);if(totals.has(key))totals.set(key,totals.get(key)+amount);}
  series.feeCollections=months.map(m=>({month:m.label,value:Math.round((totals.get(m.key)||0)*100)/100}));
  summary.totalFeesCollected=Math.round(grandTotal*100)/100;
 })().catch(error=>{availability.feeCollections=false;failures.push({source:'feeCollections',error});}));
 if(canAttendance)jobs.push((async()=>{
  const {data,error}=await db.from('upec_academic_attendance').select('attendance_date,status').gte('attendance_date',start.toISOString().slice(0,10)).order('attendance_date').limit(10000);
  if(error)throw error;
  const counts=new Map(months.map(m=>[m.key,{present:0,late:0,absent:0,excused:0,total:0}]));
  for(const row of data||[]){const bucket=counts.get(dateKey(row.attendance_date));if(!bucket)continue;bucket.total++;if(Object.hasOwn(bucket,row.status))bucket[row.status]++;}
  const eligible=[...counts.values()].reduce((sum,b)=>sum+b.total-b.excused,0);
  const attended=[...counts.values()].reduce((sum,b)=>sum+b.present+b.late,0);
  summary.attendanceRate=eligible?Math.round(attended/eligible*1000)/10:null;
  series.attendance=months.map(m=>{const b=counts.get(m.key);const denominator=b.total-b.excused;return {month:m.label,value:denominator?Math.round((b.present+b.late)/denominator*1000)/10:0};});
 })().catch(error=>{availability.attendance=false;failures.push({source:'attendance',error});}));
 if(canCbt)jobs.push((async()=>{
  const {data,error}=await db.from('upec_assessment_attempts').select('submitted_at,score,total_questions').not('submitted_at','is',null).gte('submitted_at',startDate).order('submitted_at').limit(10000);
  if(error)throw error;
  const buckets=new Map(months.map(m=>[m.key,{score:0,total:0,attempts:0}]));
  let scoreSum=0,questionSum=0;
  for(const row of data||[]){const score=Number(row.score),total=Number(row.total_questions);if(!Number.isFinite(score)||!Number.isFinite(total)||total<=0)continue;scoreSum+=score;questionSum+=total;const b=buckets.get(dateKey(row.submitted_at));if(b){b.score+=score;b.total+=total;b.attempts++;}}
  summary.cbtAverage=questionSum?Math.round(scoreSum/questionSum*1000)/10:null;
  series.cbt=months.map(m=>{const b=buckets.get(m.key);return {month:m.label,value:b.total?Math.round(b.score/b.total*1000)/10:0,attempts:b.attempts};});
 })().catch(error=>{availability.cbt=false;failures.push({source:'cbt',error});}));
 await Promise.all(jobs);
 if(failures.length)console.warn('Dashboard analytics sources unavailable:',failures.map(item=>({source:item.source,message:item.error?.message})));
 res.json({months,series,availability,summary,generatedAt:now.toISOString()});
}));
// Student directory: registered student accounts are independent of programme applications.
router.get('/students',permit('applications.read'),wrap(async(req,res)=>{
 const limit=Math.min(500,Math.max(1,Number.parseInt(String(req.query.limit||'200'),10)||200));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 const {data:staff,error:staffError}=await db.from('local_staff_members').select('account_id');
 if(staffError)throw staffError;
 const staffIds=(staff||[]).map(row=>row.account_id).filter(uuid);
 let accountsQuery=db.from('local_accounts').select('id,email,full_name,phone,verified_at,student_id,created_at',{count:'exact'}).order('created_at',{ascending:false});
 if(staffIds.length)accountsQuery=accountsQuery.not('id','in','('+staffIds.join(',')+')');
 const {data:accounts,error:accountError,count}=await accountsQuery.range(offset,offset+limit-1);
 if(accountError)throw accountError;
 const ids=(accounts||[]).map(account=>account.id);
 const [biodata,applications]=ids.length?await Promise.all([
  db.from('local_student_biodata').select('account_id,details,completed_at,updated_at').in('account_id',ids),
  db.from('local_student_applications').select('id,account_id,reference_number,programme,academic_session,status,submitted_at,student_registration_number,form_data,subjects').in('account_id',ids).order('created_at',{ascending:false})
 ]):[{data:[],error:null},{data:[],error:null}];
 if(biodata.error)throw biodata.error;if(applications.error)throw applications.error;
 const biodataByAccount=new Map((biodata.data||[]).map(row=>[row.account_id,row]));
 const latestApplication=new Map();
 for(const row of applications.data||[])if(!latestApplication.has(row.account_id))latestApplication.set(row.account_id,row);
 const students=(accounts||[]).map(account=>{
  const profile=biodataByAccount.get(account.id)||null;
  const application=latestApplication.get(account.id)||null;
  return {id:account.id,email:account.email,full_name:account.full_name,phone:account.phone,verified_at:account.verified_at,student_id:account.student_id||null,created_at:account.created_at,biodata:profile,application};
 });
 const total=count??0;
 res.json({students,total,limit,offset,hasMore:offset+students.length<total});
}));
router.get('/students/:id/photo',permit('applications.read'),wrap(async(req,res)=>{
  const id=req.params.id;
  if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid student ID.'});
  const [account,photo]=await Promise.all([
   db.from('local_accounts').select('id').eq('id',id).maybeSingle(),
   db.from('upec_student_photos').select('storage_path').eq('student_account_id',id).maybeSingle()
  ]);
  if(account.error)throw account.error;if(photo.error)throw photo.error;
  if(!account.data)return res.status(404).json({error:'Student account not found.'});
  if(!photo.data)return res.json({url:null});
  const signed=await db.storage.from('upec-student-photos').createSignedUrl(photo.data.storage_path,300);
  if(signed.error)throw signed.error;
  res.json({url:signed.data.signedUrl});
}));

const attendanceTodayLagos=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const attendanceWeekdayFor=date=>{const [y,m,d]=date.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).getUTCDay();};
const attendanceShiftDate=(date,offset)=>{const [y,m,d]=date.split('-').map(Number);return new Date(Date.UTC(y,m-1,d+offset)).toISOString().slice(0,10);};
const attendanceDateList=(start,end)=>{const result=[];for(let day=start;day<=end;day=attendanceShiftDate(day,1))result.push(day);return result;};
const attendanceBuckets=(dates,records,today)=>{const byDate=new Map(records.map(row=>[row.attendance_date,row]));return dates.map(date=>{const row=byDate.get(date),weekday=attendanceWeekdayFor(date),present=Boolean(row&&['present','late'].includes(row.status));return {date,present:present?1:0,absent:weekday>=1&&weekday<=5&&(row?.status==='absent'||(!row&&date<today))?1:0};});};
router.get('/students/:id/attendance',permit('applications.read'),wrap(async(req,res)=>{
 const id=req.params.id;if(!uuid(id))return res.status(400).json({error:'Invalid student ID.'});
 const today=attendanceTodayLagos(),weekday=attendanceWeekdayFor(today);
 const [account,applications,attendance]=await Promise.all([
  db.from('local_accounts').select('id').eq('id',id).maybeSingle(),
  db.from('local_student_applications').select('programme,status,submitted_at,form_data').eq('account_id',id).eq('status','approved').order('submitted_at',{ascending:false}).limit(20),
  db.from('upec_academic_attendance').select('id,attendance_date,status,created_at,check_in_source,location_verified,location_accuracy_m,notes,programme_id,learning_mode').eq('student_id',id).order('attendance_date',{ascending:false}).limit(20000)
 ]);
 for(const result of [account,applications,attendance])if(result.error)throw result.error;
 if(!account.data)return res.status(404).json({error:'Student account not found.'});
 const physical=(applications.data||[]).filter(app=>app.form_data?.coachingMode!=='online');
 if(!physical.length)return res.json({eligible:false,message:'Attendance is available to students with an approved on-campus programme.',date:today,weekday});
 const records=attendance.data||[],approvedSince=String(physical[0].submitted_at||today).slice(0,10);
 const configuredLatitude=process.env.ATTENDANCE_LATITUDE?.trim()||'',configuredLongitude=process.env.ATTENDANCE_LONGITUDE?.trim()||'';
 const configuredRadius=Number(process.env.ATTENDANCE_GEOFENCE_RADIUS_METERS||100),configuredAccuracy=Number(process.env.ATTENDANCE_MAX_ACCURACY_METERS||50),configuredStart=process.env.ATTENDANCE_START_DATE?.trim()||'';
 const locationConfigured=Boolean(configuredLatitude&&configuredLongitude&&Number.isFinite(Number(configuredLatitude))&&Number.isFinite(Number(configuredLongitude))&&Math.abs(Number(configuredLatitude))<=90&&Math.abs(Number(configuredLongitude))<=180&&Number.isFinite(configuredRadius)&&configuredRadius>0&&Number.isFinite(configuredAccuracy)&&configuredAccuracy>0);
 const validStart=/^\d{4}-\d{2}-\d{2}$/.test(configuredStart)&&!Number.isNaN(Date.parse(configuredStart+'T00:00:00Z'));
 const attendanceEnabled=process.env.ATTENDANCE_GEOFENCE_ENABLED==='true'&&locationConfigured&&validStart&&today>=configuredStart;
 const start=attendanceEnabled?(configuredStart>approvedSince?configuredStart:approvedSince):today;
 const eligibleDays=attendanceEnabled?attendanceDateList(start,today).filter(day=>{const d=attendanceWeekdayFor(day);return d>=1&&d<=6;}):[];
 const daily=attendanceBuckets(eligibleDays,records,today),present=daily.reduce((n,x)=>n+x.present,0),absent=daily.reduce((n,x)=>n+x.absent,0);
 const late=records.filter(row=>row.status==='late'&&eligibleDays.includes(row.attendance_date)).length;
 const year=Number(today.slice(0,4)),monthNumber=Number(today.slice(5,7));
 const monthStart=today.slice(0,7)+'-01',monthEnd=new Date(Date.UTC(year,monthNumber,0)).toISOString().slice(0,10);
 const monthDays=attendanceDateList(monthStart,monthEnd).filter(day=>day>=start&&day<=today&&attendanceWeekdayFor(day)!==0);
 const month=attendanceBuckets(monthDays,records,today).map(x=>({label:String(Number(x.date.slice(8,10))),present:x.present,absent:x.absent}));
 const mondayOffset=weekday===0?-6:1-weekday,weekStart=attendanceShiftDate(today,mondayOffset),weekDays=attendanceDateList(weekStart,attendanceShiftDate(weekStart,5)),weekLabels=['Mon','Tue','Wed','Thu','Fri','Sat'];
 const week=attendanceBuckets(weekDays,records,today).map(x=>({label:weekLabels[(attendanceWeekdayFor(x.date)+6)%7],present:x.present,absent:x.absent}));
 const yearly=Array.from({length:12},(_,index)=>{const m=index+1,first=year+'-'+String(m).padStart(2,'0')+'-01',last=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);const days=attendanceDateList(first,last).filter(day=>day>=start&&day<=today&&attendanceWeekdayFor(day)!==0),counts=attendanceBuckets(days,records,today);return {label:new Date(Date.UTC(year,index,1)).toLocaleDateString('en-NG',{month:'short',timeZone:'UTC'}),present:counts.reduce((n,x)=>n+x.present,0),absent:counts.reduce((n,x)=>n+x.absent,0)};});
 res.json({eligible:true,attendanceEnabled,date:today,weekday,todayRecord:records.find(row=>row.attendance_date===today)||null,metrics:{present,late,absent,percentage:present+absent?Math.round(present/(present+absent)*100):0,eligibleDays:present+absent},punctualityCutoff:'08:30',analytics:{week,month,year:yearly},history:records.filter(row=>attendanceWeekdayFor(row.attendance_date)!==0)});
}));

router.get('/students/:id',permit('applications.read'),wrap(async(req,res)=>{
 const id=req.params.id;
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid student ID.'});
 const [account,biodata,applications]=await Promise.all([
  db.from('local_accounts').select('id,email,full_name,phone,verified_at,student_id,created_at').eq('id',id).maybeSingle(),
  db.from('local_student_biodata').select('account_id,details,completed_at,updated_at').eq('account_id',id).maybeSingle(),
  db.from('local_student_applications').select('id,account_id,reference_number,programme,academic_session,status,submitted_at,form_data,subjects').eq('account_id',id).order('created_at',{ascending:false}).limit(20)
 ]);
 for(const result of [account,biodata,applications])if(result.error)throw result.error;
 if(!account.data)return res.status(404).json({error:'Student account not found.'});
 const applicationIds=(applications.data||[]).map(row=>row.id);
 const selectedSubjectIds=[...new Set((applications.data||[]).flatMap(row=>{
  const formData=row.form_data&&typeof row.form_data==='object'&&!Array.isArray(row.form_data)?row.form_data:{};
  return [...(Array.isArray(row.subjects)?row.subjects:[]),...(Array.isArray(formData.selectedSubjects)?formData.selectedSubjects:[])];
 }).filter(value=>typeof value==='string'&&uuid(value)))];
 const [subjectLookup,subjectLibraryLookup]=selectedSubjectIds.length
  ?await Promise.all([
   db.from('upec_academic_subjects').select('id,name').in('id',selectedSubjectIds),
   db.from('upec_subject_library').select('id,canonical_name').in('id',selectedSubjectIds)
  ])
  :[{data:[],error:null},{data:[],error:null}];
 if(subjectLookup.error)throw subjectLookup.error;
 if(subjectLibraryLookup.error)throw subjectLibraryLookup.error;
 // Applications may store either programme-scoped academic subject IDs or
 // canonical subject-library IDs. Resolve both before returning profile data.
 const subjectNames=new Map([
  ...(subjectLibraryLookup.data||[]).map(subject=>[subject.id,subject.canonical_name]),
  ...(subjectLookup.data||[]).map(subject=>[subject.id,subject.name])
 ]);
 const resolveSelectedSubjects=value=>Array.isArray(value)?value.map(item=>{
  if(typeof item==='string')return subjectNames.get(item)||item;
  if(!item||typeof item!=='object'||Array.isArray(item))return item;
  const subjectId=item.subject_id||item.subjectId||item.id;
  const subjectName=typeof subjectId==='string'?subjectNames.get(subjectId):null;
  if(!subjectName)return item;
  const {id:_id,subject_id:_subjectId,subjectId:_subjectIdCamel,...rest}=item;
  return {...rest,subject:subjectName};
 }):value;
 const resolvedApplications=(applications.data||[]).map(row=>{
  const formData=row.form_data&&typeof row.form_data==='object'&&!Array.isArray(row.form_data)?row.form_data:{};
  return {...row,subjects:resolveSelectedSubjects(row.subjects),form_data:{...formData,selectedSubjects:resolveSelectedSubjects(formData.selectedSubjects)}};
 });
 const reviews=applicationIds.length?await db.from('local_application_reviews').select('id,application_id,previous_status,new_status,note,created_at').in('application_id',applicationIds).order('created_at',{ascending:false}).limit(100):{data:[],error:null};
 if(reviews.error)throw reviews.error;
 res.json({student:account.data,biodata:biodata.data,applications:resolvedApplications,reviews:reviews.data||[]});
}));
router.get('/notifications/overview',permit('applications.read'),wrap(async(req,res)=>{
 const countStatus=async status=>db.from('local_student_applications').select('id',{count:'exact',head:true}).eq('status',status);
 const [total,submitted,underReview,approved,actionRequired,rejected,unread]=await Promise.all([
  db.from('local_student_applications').select('id',{count:'exact',head:true}),
  countStatus('submitted'),countStatus('under_review'),countStatus('approved'),
  countStatus('action_required'),countStatus('rejected'),
  db.from('upec_staff_notifications').select('id',{count:'exact',head:true}).eq('staff_account_id',req.actor.sub).is('read_at',null)
 ]);
 for(const result of [total,submitted,underReview,approved,actionRequired,rejected,unread])if(result.error)throw result.error;
 res.json({metrics:{total:total.count||0,submitted:submitted.count||0,underReview:underReview.count||0,approved:approved.count||0,actionRequired:actionRequired.count||0,rejected:rejected.count||0,unread:unread.count||0}});
}));
router.get('/notifications/delivery',permit('applications.read'),wrap(async(req,res)=>{
 const countRows=async(table,status)=>db.from(table).select('id',{count:'exact',head:true}).eq('status',status);
 const [emailPending,emailSent,emailFailed,pushPending,pushSent,pushFailed]=await Promise.all([
  countRows('upec_email_outbox','pending'),countRows('upec_email_outbox','sent'),countRows('upec_email_outbox','failed'),
  countRows('upec_push_outbox','pending'),countRows('upec_push_outbox','sent'),countRows('upec_push_outbox','failed')
 ]);
 const results=[emailPending,emailSent,emailFailed,pushPending,pushSent,pushFailed];
 const unavailable=results.some(item=>item.error);
 res.json({
  configured:{email:isMailerConfigured(),browserPush:Boolean(process.env.ONESIGNAL_APP_ID&&process.env.ONESIGNAL_REST_API_KEY)},
  storageAvailable:!unavailable,
  email:unavailable?null:{pending:emailPending.count||0,sent:emailSent.count||0,failed:emailFailed.count||0},
  browserPush:unavailable?null:{pending:pushPending.count||0,sent:pushSent.count||0,failed:pushFailed.count||0}
 });
}));
router.get('/notifications',wrap(async(req,res)=>{
 const limit=Math.min(100,Math.max(1,Number.parseInt(String(req.query.limit||'50'),10)||50));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 const [rows,total,unread]=await Promise.all([
  db.from('upec_staff_notifications').select('id,notification_key,category,title,body,action_url,read_at,created_at').eq('staff_account_id',req.actor.sub).order('created_at',{ascending:false}).range(offset,offset+limit-1),
  db.from('upec_staff_notifications').select('id',{count:'exact',head:true}).eq('staff_account_id',req.actor.sub),
  db.from('upec_staff_notifications').select('id',{count:'exact',head:true}).eq('staff_account_id',req.actor.sub).is('read_at',null)
 ]);
 if(rows.error)throw rows.error;if(total.error)throw total.error;if(unread.error)throw unread.error;
 res.json({notifications:rows.data||[],total:total.count||0,unreadCount:unread.count||0,limit,offset,hasMore:offset+limit<(total.count||0)});
}));
router.post('/notifications/read',wrap(async(req,res)=>{
 const id=req.body?.id;
 if(!uuid(id))return res.status(400).json({error:'Invalid notification.'});
 const {data,error}=await db.from('upec_staff_notifications').update({read_at:new Date().toISOString()}).eq('id',id).eq('staff_account_id',req.actor.sub).select('id').maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Notification not found.'});
 res.json({read:true});
}));
router.get('/activity',permit('applications.read'),wrap(async(req,res)=>{
 const limit=Math.min(100,Math.max(1,Number.parseInt(String(req.query.limit||'50'),10)||50));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 const {data,error,count}=await db.from('local_student_applications').select('id,account_id,reference_number,programme,status,submitted_at',{count:'exact'}).order('created_at',{ascending:false}).range(offset,offset+limit-1);
 if(error)throw error;
 const ids=[...new Set((data||[]).map(row=>row.account_id))];
 const accounts=ids.length?await db.from('local_accounts').select('id,full_name').in('id',ids):{data:[],error:null};
 if(accounts.error)throw accounts.error;
 const names=new Map((accounts.data||[]).map(row=>[row.id,row.full_name]));
 res.json({activities:(data||[]).map(row=>({id:row.id,title:'Application '+String(row.status||'updated').replaceAll('_',' '),body:(names.get(row.account_id)||'Student')+' · '+row.reference_number+' · '+row.programme,created_at:row.submitted_at,status:row.status,reference_number:row.reference_number})),total:count??0,limit,offset,hasMore:offset+limit<(count??0)});
}));
router.get('/applications',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('local_student_applications').select('id,account_id,reference_number,programme,academic_session,status,submitted_at,student_registration_number').order('submitted_at',{ascending:false}).limit(100);
 if(error)throw error;
 res.json({applications:data||[]});
}));
router.get('/applications/resolve',permit('applications.read'),wrap(async(req,res)=>{
 const reference=String(req.query.reference||'').trim();
 if(!/^[A-Za-z0-9-]{4,80}$/.test(reference))return res.status(400).json({error:'Invalid application reference.'});
 const {data,error}=await db.from('local_student_applications').select('id,account_id,reference_number,programme,academic_session,status,submitted_at,student_registration_number,form_data,subjects').eq('reference_number',reference).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Application record not found.'});
 res.json({application:data});
}));
router.get('/applications/:id',permit('applications.read'),wrap(async(req,res)=>{
 const id=req.params.id;
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid application ID.'});
 const [application,reviews,resubmissions]=await Promise.all([
  db.from('local_student_applications').select('id,account_id,reference_number,programme,academic_session,status,submitted_at,student_registration_number,form_data,subjects').eq('id',id).maybeSingle(),
  db.from('local_application_reviews').select('id,previous_status,new_status,note,created_at').eq('application_id',id).order('created_at',{ascending:false}).limit(100),
  db.from('local_application_resubmissions').select('id,submitted_at').eq('application_id',id).order('submitted_at',{ascending:false}).limit(100)
 ]);
 if(application.error)throw application.error;
 if(!application.data)return res.status(404).json({error:'Application not found.'});
 if(reviews.error)throw reviews.error;
 if(resubmissions.error)throw resubmissions.error;
 res.json({application:application.data,reviews:reviews.data||[],resubmissions:resubmissions.data||[]});
}));
router.patch('/applications/:id/status',permit('applications.review'),wrap(async(req,res)=>{
 const allowed=['under_review','approved','action_required','rejected'];
 const status=req.body?.status,note=String(req.body?.note||'').trim();
 if(!allowed.includes(status)||! /^[0-9a-f-]{36}$/i.test(req.params.id)||note.length>2000)return res.status(400).json({error:'Invalid review request.'});
 if(['action_required','rejected'].includes(status)&&note.length<5)return res.status(400).json({error:'A review reason is required.'});
 const {data,error}=await db.rpc('upec_review_application',{p_application_id:req.params.id,p_reviewer_id:req.actor.sub,p_status:status,p_note:note||null});
 if(error){
  if(error.code==='42501')return res.status(403).json({error:'Review permission denied.'});
  if(/not found/i.test(error.message))return res.status(404).json({error:'Application not found.'});
  if(error.code==='23514'||error.code==='55000'||/invalid status|reason required|payment.*(verified|approved)|receipt must be approved/i.test(error.message))return res.status(409).json({error:error.message});
  throw error;
 }
 if(!data?.length)return res.status(409).json({error:'Review could not be completed.'});
 // The review audit row is the durable in-app notification source. Queue email
 // and browser push independently so one provider failure cannot suppress the other.
 const delivery={email:{queued:false,sent:false,error:null},push:{queued:false,sent:false,configured:Boolean(process.env.ONESIGNAL_APP_ID?.trim()&&process.env.ONESIGNAL_REST_API_KEY?.trim()),sent:false,error:null}};
 let notificationKey=null;
 try{
  const application=await db.from('local_student_applications').select('account_id,reference_number').eq('id',req.params.id).maybeSingle();
  if(application.error)throw application.error;
  if(application.data){
   const account=await db.from('local_accounts').select('email').eq('id',application.data.account_id).maybeSingle();
   if(account.error)throw account.error;
   const reviewEvent=await db.from('local_application_reviews').select('id').eq('application_id',req.params.id).eq('new_status',status).eq('reviewer_account_id',req.actor.sub).order('created_at',{ascending:false}).limit(1).maybeSingle();
   if(reviewEvent.error)throw reviewEvent.error;
   if(!reviewEvent.data?.id)throw Error('Could not resolve review event for notification');
   notificationKey=reviewEvent.data.id;
   const plainStatus=status.replaceAll('_',' ');
   if(account.data?.email){
    try{
     delivery.email.queued=await queueEmail({key:'review:'+notificationKey,to:account.data.email,subject:'An update on your University Pathway application — '+plainStatus,text:'Hello,\n\nThere has been an update to your University Pathway Educational Consult application.\n\nApplication reference: '+application.data.reference_number+'\nCurrent status: '+plainStatus+'\n\nPlease sign in to your student portal to read the latest update and check whether any action is needed.\n\nThank you,\nAdmissions Team\nUniversity Pathway Educational Consult'});
    }catch(error){delivery.email.error=String(error?.message||error).slice(0,300);console.error('Application review email queue failed:',error);}
   }else delivery.email.error='Student account has no email address.';
   try{
    delivery.push.queued=await queuePush({key:'application-review:'+notificationKey,to:application.data.account_id,title:'Application '+plainStatus,body:'Your application ('+application.data.reference_number+') has been updated. Sign in to review the latest status and next steps.',url:'/student/portal#applications',data:{type:'application',reference:application.data.reference_number}});
   }catch(error){delivery.push.error=String(error?.message||error).slice(0,300);console.error('Application review push queue failed:',error);}
  }
 }catch(error){
  delivery.email.error=delivery.email.error||String(error?.message||error).slice(0,300);
  delivery.push.error=delivery.push.error||String(error?.message||error).slice(0,300);
  console.error('Application review notification preparation failed:',error);
 }
 // Try immediate delivery; the scheduled worker remains the retry/recovery path.
 if(delivery.email.queued){
  try{const result=await processEmailOutbox();delivery.email.sent=result.sent>0;}
  catch(error){delivery.email.error=String(error?.message||error).slice(0,300);console.error('Immediate application email delivery failed:',error);}
 }
 if(delivery.push.queued&&delivery.push.configured){
  try{const result=await processPushOutbox();delivery.push.sent=result.sent>0;}
  catch(error){delivery.push.error=String(error?.message||error).slice(0,300);console.error('Immediate application push delivery failed:',error);}
 }
 if(notificationKey){
  const [emailState,pushState]=await Promise.all([
   db.from('upec_email_outbox').select('status,last_error,sent_at').eq('dedupe_key','review:'+notificationKey).maybeSingle(),
   db.from('upec_push_outbox').select('status,last_error,sent_at').eq('dedupe_key','application-review:'+notificationKey).maybeSingle()
  ]);
  if(emailState.error)delivery.email.error=delivery.email.error||String(emailState.error.message||'Unable to read email delivery status');
  else if(emailState.data){delivery.email.status=emailState.data.status;delivery.email.error=delivery.email.error||emailState.data.last_error||null;delivery.email.sent=emailState.data.status==='sent';}
  if(pushState.error)delivery.push.error=delivery.push.error||String(pushState.error.message||'Unable to read push delivery status');
  else if(pushState.data){delivery.push.status=pushState.data.status;delivery.push.error=delivery.push.error||pushState.data.last_error||null;delivery.push.sent=pushState.data.status==='sent';}
 }
 const refreshed=await db.from('local_student_applications').select('id,reference_number,status,student_registration_number').eq('id',req.params.id).maybeSingle();
 if(refreshed.error)throw refreshed.error;
 res.json({application:refreshed.data||data[0],notification:{inApp:!!notificationKey,email:delivery.email,push:delivery.push}});
}));
router.get('/students/:id/edit-permissions',permit('students.manage'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_student_edit_grants').select('biodata_edit_allowed,programme_change_allowed,updated_at').eq('student_account_id',req.params.id).maybeSingle();
 if(error)throw error;res.json({permissions:data||{biodata_edit_allowed:false,programme_change_allowed:false}});
}));
router.put('/students/:id/edit-permissions',permit('students.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid student ID'});
 const {biodataEditAllowed,programmeChangeAllowed}=req.body||{};
 if(typeof biodataEditAllowed!=='boolean'||typeof programmeChangeAllowed!=='boolean')return res.status(400).json({error:'Boolean permissions required'});
 const {data,error}=await db.from('upec_student_edit_grants').upsert({student_account_id:req.params.id,biodata_edit_allowed:biodataEditAllowed,programme_change_allowed:programmeChangeAllowed,updated_by:req.actor.sub,updated_at:new Date().toISOString()}).select('biodata_edit_allowed,programme_change_allowed').single();
 if(error)throw error;res.json({permissions:data});
}));
router.get('/finance/programme-rates',permit('finance.manage'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_programme_fee_rates').select('id,programme_code,delivery_mode,study_track,monthly_amount_ngn,effective_month,created_at').order('effective_month',{ascending:false}).limit(300);
 if(error)throw error;res.json({rates:data||[]});
}));
router.post('/finance/programme-rates',permit('finance.manage'),wrap(async(req,res)=>{
 const {programmeCode,monthlyAmountNgn,effectiveMonth,deliveryMode='all',studyTrack='all'}=req.body||{};
 if(typeof programmeCode!=='string'||programmeCode.trim().length<2||programmeCode.length>100||
 typeof monthlyAmountNgn!=='number'||!Number.isFinite(monthlyAmountNgn)||monthlyAmountNgn<0||
 !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(effectiveMonth||'')||!['all','full_time','after_school'].includes(deliveryMode)||!['all','science','arts','social_science'].includes(studyTrack))return res.status(400).json({error:'Enter a programme, valid fee, delivery mode, study track and effective month.'});
 const {data,error}=await db.from('upec_programme_fee_rates').insert({programme_code:programmeCode.trim(),delivery_mode:deliveryMode,study_track:studyTrack,monthly_amount_ngn:monthlyAmountNgn,effective_month:effectiveMonth,created_by:req.actor.sub}).select('id,programme_code,delivery_mode,study_track,monthly_amount_ngn,effective_month').single();
 if(error?.code==='23505')return res.status(409).json({error:'A fee rate for this programme and effective month already exists.'});
 if(error)throw error;
 // Notify verified student email accounts for approved programme enrolments.
 let queued=0,notificationError=null;
 try{
  const enrolled=await db.from('local_student_applications').select('account_id').eq('programme',data.programme_code).eq('status','approved').limit(500);
  if(enrolled.error)throw enrolled.error;
  const accountIds=[...new Set((enrolled.data||[]).map(x=>x.account_id))];
  if(accountIds.length){
   const accounts=await db.from('local_accounts').select('id,email,full_name,verified_at').in('id',accountIds);
   if(accounts.error)throw accounts.error;
   for(const account of accounts.data||[]){
    if(!account.email||!account.verified_at)continue;
    const matchingInvoices=await db.from('upec_student_monthly_fees').select('id').eq('student_account_id',account.id).eq('programme_code',data.programme_code).eq('delivery_mode',data.delivery_mode).eq('study_track',data.study_track).lte('billing_month',data.effective_month).limit(1);
    if(matchingInvoices.error)throw matchingInvoices.error;
    if(!matchingInvoices.data?.length)continue;
    const previousRates=await db.from('upec_programme_fee_rates').select('monthly_amount_ngn').eq('programme_code',data.programme_code).eq('delivery_mode',data.delivery_mode).eq('study_track',data.study_track).lt('effective_month',data.effective_month).order('effective_month',{ascending:false}).limit(1);
    if(previousRates.error)throw previousRates.error;
    const letter=studentLessonFeeChangeEmail({name:account.full_name,studentName:account.full_name||'Student',programme:data.programme_code,deliveryMode:data.delivery_mode,studyTrack:data.study_track,oldAmount:previousRates.data?.[0]?.monthly_amount_ngn??null,newAmount:data.monthly_amount_ngn,effectiveMonth:data.effective_month});
    await queueEmail({key:'lesson-rate-student:'+data.id+':'+account.id,to:account.email,...letter});
    await queuePush({key:'lesson-rate-push:'+data.id+':'+account.id,to:account.id,title:'Monthly lesson fee updated',body:'Your '+(data.delivery_mode==='after_school'?'after-school':data.delivery_mode==='full_time'?'regular':'standard')+' lesson fee for '+data.programme_code+' has changed to '+new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format(Number(data.monthly_amount_ngn))+', effective '+data.effective_month+'. Open Payments for details.',url:'/student/portal#payments',data:{type:'fees',feeRateId:data.id,deliveryMode:data.delivery_mode,studyTrack:data.study_track}});
    queued++;
    const guardian=await db.from('upec_guardian_contacts').select('guardian_name,email,verified_at').eq('student_account_id',account.id).maybeSingle();
    if(guardian.error)throw guardian.error;
    if(guardian.data?.verified_at&&guardian.data.email){
     const parentLetter=lessonFeeChangeEmail({guardianName:guardian.data.guardian_name,studentName:account.full_name||'Student',programme:data.programme_code,deliveryMode:data.delivery_mode,studyTrack:data.study_track,oldAmount:previousRates.data?.[0]?.monthly_amount_ngn??null,newAmount:data.monthly_amount_ngn,effectiveMonth:data.effective_month});
     await queueEmail({key:'lesson-rate-guardian:'+data.id+':'+account.id,to:guardian.data.email,...parentLetter});
     queued++;
    }
   }
  }
 }catch(notifyError){notificationError='Some student email notices could not be queued.';console.error('Student fee notice queue failed:',notifyError);}
 res.status(201).json({rate:data,studentEmailsQueued:queued,notificationWarning:notificationError});
}));
router.get('/finance/registration-rates',permit('finance.manage'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_registration_fee_rates').select('id,programme_code,amount_ngn,effective_month,created_at').order('effective_month',{ascending:false}).limit(200);
 if(error)throw error;res.json({rates:data||[]});
}));
router.post('/finance/registration-rates',permit('finance.manage'),wrap(async(req,res)=>{
 const {programmeCode,amountNgn,effectiveMonth}=req.body||{};
 if(typeof programmeCode!=='string'||programmeCode.trim().length<2||programmeCode.length>100||
 typeof amountNgn!=='number'||!Number.isFinite(amountNgn)||amountNgn<0||
 !/^\d{4}-(0[1-9]|1[0-2])-01$/.test(effectiveMonth||''))return res.status(400).json({error:'Valid programme, amount and effective month required.'});
 const {data,error}=await db.from('upec_registration_fee_rates').insert({programme_code:programmeCode.trim(),amount_ngn:amountNgn,effective_month:effectiveMonth,created_by:req.actor.sub}).select('id,programme_code,amount_ngn,effective_month').single();
 if(error?.code==='23505')return res.status(409).json({error:'Registration rate already exists for this programme and month.'});
 if(error)throw error;res.status(201).json({rate:data});
}));
router.post('/finance/invoices',permit('finance.manage'),wrap(async(req,res)=>{
 const {studentId,programmeCode,billingMonth,dueOn,deliveryMode='all',studyTrack='all'}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(studentId||'')||typeof programmeCode!=='string'||!/^[0-9]{4}-(0[1-9]|1[0-2])-01$/.test(billingMonth||'')||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dueOn||'')||!['all','full_time','after_school'].includes(deliveryMode)||!['all','science','arts','social_science'].includes(studyTrack))return res.status(400).json({error:'Valid student, programme, billing month, schedule and study track required.'});
 const applicationAliases=programmeCode==='OLEVEL'?['OLEVEL','WAEC','NECO','NABTEB']:[programmeCode];
 const enrolled=await db.from('local_student_applications').select('id').eq('account_id',studentId).in('programme',applicationAliases).eq('status','approved').limit(1);
 if(enrolled.error)throw enrolled.error;
 if(!enrolled.data?.length)return res.status(409).json({error:'Student is not approved for this programme.'});
 const rate=await db.from('upec_programme_fee_rates').select('monthly_amount_ngn').eq('programme_code',programmeCode).eq('delivery_mode',deliveryMode).eq('study_track',studyTrack).lte('effective_month',billingMonth).order('effective_month',{ascending:false}).limit(1);
 if(rate.error)throw rate.error;
 if(!rate.data?.length)return res.status(409).json({error:'No approved monthly fee rate exists for this programme, schedule, track and month. A-Level tuition has not been published.'});
 const result=await db.from('upec_student_monthly_fees').insert({student_account_id:studentId,programme_code:programmeCode,delivery_mode:deliveryMode,study_track:studyTrack,billing_month:billingMonth,due_on:dueOn,amount_due_ngn:rate.data[0].monthly_amount_ngn}).select('id,programme_code,delivery_mode,study_track,billing_month,due_on,amount_due_ngn,status').single();
 if(result.error?.code==='23505')return res.status(409).json({error:'Monthly invoice already exists for this student, programme, schedule and track.'});
 if(result.error)throw result.error;
 res.status(201).json({invoice:result.data});
}));
router.post('/finance/invoices/:id/payments',permit('finance.manage'),wrap(async(req,res)=>{
 const {amountNgn,reference}=req.body||{};
 if(typeof amountNgn!=='number'||!Number.isFinite(amountNgn)||amountNgn<=0||!Number.isInteger(Math.round(amountNgn*100))||typeof reference!=='string'||reference.trim().length<5||reference.length>120)return res.status(400).json({error:'Verified payment amount and reference required.'});
 const {data,error}=await db.rpc('upec_record_fee_payment',{p_invoice:req.params.id,p_amount:amountNgn,p_reference:reference.trim(),p_staff:req.actor.sub});
 if(error)throw error;
 res.json({invoice:data});
}));
router.post('/finance/monthly-receipts/:id/record-payment',permit('finance.manage'),wrap(async(req,res)=>{
 const {amountNgn,reference}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 if(typeof amountNgn!=='number'||!Number.isFinite(amountNgn)||amountNgn<=0||!Number.isInteger(Math.round(amountNgn*100))||typeof reference!=='string'||reference.trim().length<5||reference.length>120)return res.status(400).json({error:'Verified amount and transaction reference required.'});
 const {data:receipt,error:receiptError}=await db.from('upec_monthly_payment_evidence').select('monthly_fee_id,review_status').eq('id',req.params.id).maybeSingle();
 if(receiptError)throw receiptError;
 if(!receipt)return res.status(404).json({error:'Receipt not found.'});
 if(receipt.review_status!=='approved')return res.status(409).json({error:'Approve receipt before posting payment.'});
 const {data,error}=await db.rpc('upec_record_fee_payment',{p_invoice:receipt.monthly_fee_id,p_amount:amountNgn,p_reference:reference.trim(),p_staff:req.actor.sub});
 if(error)throw error;
 res.json({invoice:data,paymentRecorded:true});
}));
router.get('/finance/payment-ledger',permit('finance.manage'),wrap(async(req,res)=>{
 const limit=100;
 const rawOffset=Number(req.query.offset||0);
 if(!Number.isInteger(rawOffset)||rawOffset<0||rawOffset>900)return res.status(400).json({error:'Ledger offset must be between 0 and 900.'});
 // Fetch enough rows from both independent ledgers to merge them in true chronological order.
 const end=rawOffset+limit;
 const [monthly,registration]=await Promise.all([
  db.from('upec_fee_payments').select('id,invoice_id,amount_ngn,reference,recorded_at,recorded_by').order('recorded_at',{ascending:false}).range(0,end),
  db.from('upec_registration_payments').select('id,invoice_id,amount_ngn,reference,recorded_at,recorded_by').order('recorded_at',{ascending:false}).range(0,end)
 ]);
 if(monthly.error)throw monthly.error;if(registration.error)throw registration.error;
 const monthlyIds=[...new Set((monthly.data||[]).map(p=>p.invoice_id))],registrationIds=[...new Set((registration.data||[]).map(p=>p.invoice_id))];
 const [monthlyInvoices,registrationInvoices]=await Promise.all([
  monthlyIds.length?db.from('upec_student_monthly_fees').select('id,student_account_id,programme_code,billing_month').in('id',monthlyIds):Promise.resolve({data:[],error:null}),
  registrationIds.length?db.from('upec_registration_invoices').select('id,student_account_id,programme_code,academic_session').in('id',registrationIds):Promise.resolve({data:[],error:null})
 ]);
 if(monthlyInvoices.error)throw monthlyInvoices.error;if(registrationInvoices.error)throw registrationInvoices.error;
 const m=new Map((monthlyInvoices.data||[]).map(x=>[x.id,x])),g=new Map((registrationInvoices.data||[]).map(x=>[x.id,x]));
 const studentIds=[...new Set([...m.values(),...g.values()].map(invoice=>invoice.student_account_id).filter(Boolean))];
 const students=studentIds.length?await db.from('local_accounts').select('id,full_name').in('id',studentIds):{data:[],error:null};
 if(students.error)throw students.error;
 const studentNames=new Map((students.data||[]).map(student=>[student.id,student.full_name]));
 const attachStudent=invoice=>invoice?{...invoice,student_name:studentNames.get(invoice.student_account_id)||null}:null;
 const merged=[
  ...(monthly.data||[]).map(x=>({...x,type:'monthly',invoice:attachStudent(m.get(x.invoice_id)||null)})),
  ...(registration.data||[]).map(x=>({...x,type:'registration',invoice:attachStudent(g.get(x.invoice_id)||null)}))
 ].sort((a,b)=>Date.parse(b.recorded_at)-Date.parse(a.recorded_at));
 const entries=merged.slice(rawOffset,rawOffset+limit);
 res.json({entries,limit,offset:rawOffset,nextOffset:rawOffset+entries.length,hasMore:merged.length>rawOffset+limit && rawOffset+entries.length<1000});
}));
router.get('/finance/application-search',permit('finance.manage'),wrap(async(req,res)=>{
 const q=String(req.query.q||'').trim();
 if(q.length<3||q.length>100)return res.status(400).json({error:'Enter 3–100 characters of the application reference.'});
 const escaped=q.replace(/[\\%_]/g,c=>'\\'+c);
 const {data,error}=await db.from('local_student_applications').select('id,reference_number,programme,academic_session,status,account_id').ilike('reference_number','%'+escaped+'%').order('created_at',{ascending:false}).limit(30);
 if(error)throw error;
 res.json({applications:(data||[]).map(({id,reference_number,programme,academic_session,status,account_id})=>({id,reference_number,programme,academic_session,status,account_id}))});
}));
router.get('/finance/registration-invoices',permit('finance.manage'),wrap(async(req,res)=>{
 const limit=Math.min(200,Math.max(1,Number.parseInt(String(req.query.limit||'100'),10)||100));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 const {data,error,count}=await db.from('upec_registration_invoices').select('id,student_account_id,programme_code,academic_session,fee_amount_ngn,amount_paid_ngn,status,created_at',{count:'exact'}).order('created_at',{ascending:false}).range(offset,offset+limit-1);
 if(error)throw error;
 const ids=[...new Set((data||[]).map(row=>row.student_account_id).filter(Boolean))];
 const {data:accounts,error:accountError}=ids.length?await db.from('local_accounts').select('id,full_name,email').in('id',ids):{data:[],error:null};
 if(accountError)throw accountError;
 const byId=new Map((accounts||[]).map(row=>[row.id,row]));
 const invoices=(data||[]).map(row=>({...row,student_name:byId.get(row.student_account_id)?.full_name||null,student_email:byId.get(row.student_account_id)?.email||null}));
 res.json({invoices,total:count??0,limit,offset,hasMore:offset+invoices.length<(count??0)});
}));
router.post('/finance/registration-invoices',permit('finance.manage'),wrap(async(req,res)=>{
 const {applicationId}=req.body||{};
 if(typeof applicationId!=='string'||!/^[0-9a-f-]{36}$/i.test(applicationId))return res.status(400).json({error:'Select a valid programme application.'});
 const {data:application,error:applicationError}=await db.from('local_student_applications').select('account_id,programme,academic_session,status,submitted_at').eq('id',applicationId).maybeSingle();
 if(applicationError)throw applicationError;if(!application)return res.status(404).json({error:'Application not found.'});
 if(!application.submitted_at)return res.status(409).json({error:'Application must be submitted before registration billing.'});
 const date=(application.submitted_at||new Date().toISOString()).slice(0,10);
 const registrationProgrammeCode=['IJMB','JUPEB','ALEVEL'].includes(String(application.programme).toUpperCase())?'ALEVEL':['JAMB'].includes(String(application.programme).toUpperCase())?'JAMB':['OLEVEL','WAEC','NECO','NABTEB'].includes(String(application.programme).toUpperCase())?'OLEVEL':null;
 if(!registrationProgrammeCode)return res.status(409).json({error:'No registration fee category is configured for this programme.'});
 const {data:rates,error:ratesError}=await db.from('upec_registration_fee_rates').select('amount_ngn').eq('programme_code',registrationProgrammeCode).lte('effective_month',date.slice(0,7)+'-01').order('effective_month',{ascending:false}).limit(1);
 if(ratesError)throw ratesError;if(!rates?.length)return res.status(409).json({error:'No programme registration fee rate was effective at application submission.'});
 const {data,error}=await db.from('upec_registration_invoices').insert({student_account_id:application.account_id,programme_code:application.programme,academic_session:application.academic_session,fee_amount_ngn:rates[0].amount_ngn,issued_by:req.actor.sub}).select('id,status,fee_amount_ngn').single();
 if(error?.code==='23505')return res.status(409).json({error:'Registration invoice already exists for this student, programme and session.'});
 if(error)throw error;res.status(201).json({invoice:data});
}));
router.post('/finance/registration-invoices/:id/payments',permit('finance.manage'),wrap(async(req,res)=>{
 const {amountNgn,reference}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id)||typeof amountNgn!=='number'||!Number.isFinite(amountNgn)||amountNgn<=0||typeof reference!=='string'||reference.trim().length<5||reference.length>120)return res.status(400).json({error:'Valid verified payment details required.'});
 const {data,error}=await db.rpc('upec_record_registration_payment',{p_invoice:req.params.id,p_amount:amountNgn,p_reference:reference.trim(),p_staff:req.actor.sub});
 if(error?.code==='23505')return res.status(409).json({error:'Payment reference has already been recorded.'});
 if(error)throw error;res.json({invoice:data});
}));
router.get('/finance/summary',permit('finance.manage'),wrap(async(req,res)=>{
 const month=typeof req.query.month==='string'?req.query.month:'';
 if(month&&!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(month))return res.status(400).json({error:'Month must be YYYY-MM.'});
 let query=db.from('upec_student_monthly_fees').select('id,programme_code,amount_due_ngn,amount_paid_ngn,status,billing_month').order('id',{ascending:true});
 if(month)query=query.eq('billing_month',month+'-01');
 const programmes=new Map();
 let billed=0,paid=0,invoiceCount=0,unpaid=0,partial=0,settled=0,waived=0;
 // Cursor by offset to avoid silently truncating totals at default PostgREST page limits.
 for(let start=0;start<100000;start+=500){
  const {data,error}=await query.range(start,start+499);
  if(error)throw error;
  for(const row of data||[]){
   const amount=Number(row.amount_due_ngn),received=Number(row.amount_paid_ngn);
   if(!Number.isFinite(amount)||!Number.isFinite(received))throw Error('Invalid stored fee amount');
   billed+=amount;paid+=received;invoiceCount++;
   if(row.status==='unpaid')unpaid++;if(row.status==='partial')partial++;if(row.status==='paid')settled++;if(row.status==='waived')waived++;
   const code=row.programme_code||'Other',item=programmes.get(code)||{programmeCode:code,invoices:0,billedNgn:0,paidNgn:0};
   item.invoices++;item.billedNgn+=amount;item.paidNgn+=received;programmes.set(code,item);
  }
  if((data||[]).length<500)break;
  if(start+500>=100000)return res.status(422).json({error:'Report exceeds supported invoice count; narrow the month.'});
 }
 const report={invoiceCount,billedNgn:Math.round(billed*100)/100,paidNgn:Math.round(paid*100)/100,outstandingNgn:Math.round(Math.max(0,billed-paid)*100)/100,unpaid,partial,settled,waived,programmes:[...programmes.values()].sort((a,b)=>a.programmeCode.localeCompare(b.programmeCode))};
 // Registration invoices have an independent ledger and must not be mixed with monthly lessons.
 let registrationQuery=db.from('upec_registration_invoices').select('id,programme_code,fee_amount_ngn,amount_paid_ngn,status,created_at').order('id',{ascending:true});
 if(month)registrationQuery=registrationQuery.gte('created_at',month+'-01T00:00:00Z').lt('created_at',new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),1)).toISOString());
 const registration={invoiceCount:0,billedNgn:0,paidNgn:0,outstandingNgn:0,programmes:[]};
 const byProgramme=new Map();
 for(let start=0;start<100000;start+=500){
  const {data,error}=await registrationQuery.range(start,start+499);
  if(error)throw error;
  for(const row of data||[]){
   const amount=Number(row.fee_amount_ngn),received=Number(row.amount_paid_ngn);
   if(!Number.isFinite(amount)||!Number.isFinite(received))throw Error('Invalid stored registration fee amount');
   registration.invoiceCount++;registration.billedNgn+=amount;registration.paidNgn+=received;
   const code=row.programme_code||'Other',item=byProgramme.get(code)||{programmeCode:code,invoices:0,billedNgn:0,paidNgn:0};
   item.invoices++;item.billedNgn+=amount;item.paidNgn+=received;byProgramme.set(code,item);
  }
  if((data||[]).length<500)break;
  if(start+500>=100000)return res.status(422).json({error:'Report exceeds supported registration invoice count; narrow the period.'});
 }
 registration.billedNgn=Math.round(registration.billedNgn*100)/100;
 registration.paidNgn=Math.round(registration.paidNgn*100)/100;
 registration.outstandingNgn=Math.round(Math.max(0,registration.billedNgn-registration.paidNgn)*100)/100;
 registration.programmes=[...byProgramme.values()].sort((a,b)=>a.programmeCode.localeCompare(b.programmeCode));
 res.json({month:month||null,report,registration});
}));
router.get('/finance/invoices',permit('finance.manage'),wrap(async(req,res)=>{
 const limit=Math.min(200,Math.max(1,Number.parseInt(String(req.query.limit||'100'),10)||100));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 const {data,error,count}=await db.from('upec_student_monthly_fees').select('id,student_account_id,programme_code,billing_month,due_on,amount_due_ngn,amount_paid_ngn,status',{count:'exact'}).order('billing_month',{ascending:false}).order('id',{ascending:false}).range(offset,offset+limit-1);
 if(error)throw error;
 const ids=[...new Set((data||[]).map(row=>row.student_account_id).filter(Boolean))];
 const {data:accounts,error:accountError}=ids.length?await db.from('local_accounts').select('id,full_name,email').in('id',ids):{data:[],error:null};
 if(accountError)throw accountError;
 const byId=new Map((accounts||[]).map(row=>[row.id,row]));
 const invoices=(data||[]).map(row=>({...row,student_name:byId.get(row.student_account_id)?.full_name||null,student_email:byId.get(row.student_account_id)?.email||null}));
 res.json({invoices,total:count??0,limit,offset,hasMore:offset+invoices.length<(count??0)});
}));
router.get('/services/catalogue',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_service_catalogue').select('code,name,description,active,allow_online,allow_physical').order('name');
 if(error)throw error;res.json({services:data||[]});
}));
router.patch('/services/catalogue/:code',permit('applications.review'),wrap(async(req,res)=>{
 const code=req.params.code,{name,description,active,allowOnline,allowPhysical}=req.body||{};
 if(!['extramural_lessons','educational_consultation'].includes(code)||typeof name!=='string'||name.trim().length<3||name.length>120||typeof description!=='string'||description.length>1000||typeof active!=='boolean'||typeof allowOnline!=='boolean'||typeof allowPhysical!=='boolean')return res.status(400).json({error:'Provide a valid service catalogue configuration.'});
 const {data,error}=await db.from('upec_service_catalogue').update({name:name.trim(),description:description.trim(),active,allow_online:allowOnline,allow_physical:allowPhysical,updated_at:new Date().toISOString()}).eq('code',code).select('code,name,description,active,allow_online,allow_physical').single();
 if(error)throw error;res.json({service:data});
}));
router.get('/finance/service-requests',permit('finance.manage'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_service_requests').select('id,student_account_id,service_code,delivery_mode,requested_subject,status,fee_amount_ngn,payment_status,payment_reference,payment_evidence_path,payment_evidence_mime_type,payment_verified_at,created_at').order('created_at',{ascending:false}).limit(200);
 if(error)throw error;
 const ids=[...new Set((data||[]).map(x=>x.student_account_id))];
 const {data:accounts,error:accountError}=ids.length?await db.from('local_accounts').select('id,full_name,email').in('id',ids):{data:[],error:null};
 if(accountError)throw accountError;const byId=new Map((accounts||[]).map(x=>[x.id,x]));
 res.json({requests:(data||[]).map(x=>({...x,student:byId.get(x.student_account_id)||null}))});
}));
router.get('/services/requests',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_service_requests').select('id,student_account_id,service_code,delivery_mode,requested_subject,preferred_schedule,status,staff_notes,scheduled_at,scheduled_end_at,session_location,fee_amount_ngn,payment_status,payment_reference,payment_evidence_path,payment_evidence_mime_type,payment_verified_at,created_at').order('created_at',{ascending:false}).limit(100);
 if(error)throw error;res.json({requests:data||[]});
}));
router.patch('/services/requests/:id/quote',permit('finance.manage'),wrap(async(req,res)=>{
 const id=req.params.id,{amountNgn,note=''}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(id)||typeof amountNgn!=='number'||!Number.isFinite(amountNgn)||amountNgn<=0||!Number.isInteger(amountNgn*100)||typeof note!=='string'||note.length>1000)return res.status(400).json({error:'Enter a valid positive fee quotation and optional note.'});
 const {data:request,error:lookupError}=await db.from('upec_service_requests').select('id,payment_status,status,service_code,delivery_mode').eq('id',id).maybeSingle();
 if(lookupError)throw lookupError;if(!request)return res.status(404).json({error:'Service request not found.'});
 if(['verified','evidence_submitted'].includes(request.payment_status))return res.status(409).json({error:'A payment already submitted or verified cannot be re-quoted.'});
 const {data,error}=await db.from('upec_service_requests').update({fee_amount_ngn:amountNgn,payment_status:'awaiting_payment',staff_notes:note.trim()||null,updated_at:new Date().toISOString()}).eq('id',id).select('id,fee_amount_ngn,payment_status').single();
 if(error)throw error;
 const audit=await db.from('upec_service_request_payment_audit').insert({service_request_id:id,actor_id:req.actor.sub,action:'quoted',amount_ngn:amountNgn,note:note.trim()||null});
 if(audit.error)throw audit.error;res.json({request:data});
}));
router.get('/services/requests/:id/payment/preview',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid request ID.'});
 const {data,error}=await db.from('upec_service_requests').select('payment_evidence_path,payment_evidence_mime_type').eq('id',req.params.id).maybeSingle();
 if(error)throw error;if(!data?.payment_evidence_path)return res.status(404).json({error:'Payment evidence not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-service-payment').createSignedUrl(data.payment_evidence_path,60);
 if(previewError)throw previewError;res.json({url:preview.signedUrl,mimeType:data.payment_evidence_mime_type,expiresInSeconds:60});
}));
router.patch('/services/requests/:id/payment/review',permit('finance.manage'),wrap(async(req,res)=>{
 const id=req.params.id,{status,reference,note=''}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(id)||!['verified','rejected'].includes(status)||typeof reference!=='string'||reference.trim().length>120||typeof note!=='string'||note.length>1000||(status==='verified'&&reference.trim().length<3)||(status==='rejected'&&note.trim().length<5))return res.status(400).json({error:'Provide a bank reference for verification or a clear rejection reason.'});
 const {data:request,error:lookupError}=await db.from('upec_service_requests').select('id,payment_status,payment_evidence_path,fee_amount_ngn').eq('id',id).maybeSingle();
 if(lookupError)throw lookupError;if(!request)return res.status(404).json({error:'Service request not found.'});
 if(request.payment_status!=='evidence_submitted'||!request.payment_evidence_path||!Number(request.fee_amount_ngn))return res.status(409).json({error:'Only a quoted request with submitted evidence can be reviewed.'});
 const patch=status==='verified'?{payment_status:'verified',payment_reference:reference.trim(),payment_verified_by:req.actor.sub,payment_verified_at:new Date().toISOString()}:{payment_status:'rejected',payment_reference:null,payment_verified_by:null,payment_verified_at:null};
 const {data,error}=await db.from('upec_service_requests').update({...patch,updated_at:new Date().toISOString()}).eq('id',id).eq('payment_status','evidence_submitted').select('id,payment_status,payment_reference,payment_verified_at').maybeSingle();
 if(error)throw error;if(!data)return res.status(409).json({error:'Payment status changed; refresh before reviewing.'});
 const audit=await db.from('upec_service_request_payment_audit').insert({service_request_id:id,actor_id:req.actor.sub,action:status==='verified'?'verified':'rejected',amount_ngn:request.fee_amount_ngn,note:note.trim()||null});
 if(audit.error)throw audit.error;res.json({request:data});
}));
router.patch('/services/requests/:id',permit('applications.review'),wrap(async(req,res)=>{
 const {status,notes}=req.body||{};
 if(!['reviewing','declined'].includes(status)||typeof notes!=='string'||notes.length>1000)return res.status(400).json({error:'Use the scheduling action to confirm a paid request; only reviewing or declining is available here.'});
 const {data,error}=await db.from('upec_service_requests').update({status,staff_notes:notes.trim(),updated_at:new Date().toISOString()}).eq('id',req.params.id).select('id,status,staff_notes').maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Request not found.'});res.json({request:data});
}));
router.get('/services/fees',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_service_fee_rates').select('service_code,delivery_mode,amount_ngn,effective_from').order('effective_from',{ascending:false}).limit(100);
 if(error)throw error;res.json({rates:data||[]});
}));
router.post('/services/fees',permit('finance.manage'),wrap(async(req,res)=>{
 const {serviceCode,deliveryMode,amountNgn,effectiveFrom}=req.body||{};
 if(!['extramural_lessons','educational_consultation'].includes(serviceCode)||!['online','physical'].includes(deliveryMode)||typeof amountNgn!=='number'||!Number.isFinite(amountNgn)||amountNgn<0||!Number.isInteger(amountNgn*100)||typeof effectiveFrom!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom))return res.status(400).json({error:'Valid service, delivery method, fee and effective date required.'});
 const {data,error}=await db.from('upec_service_fee_rates').insert({service_code:serviceCode,delivery_mode:deliveryMode,amount_ngn:amountNgn,effective_from:effectiveFrom,created_by:req.actor.sub}).select('*').single();
 if(error?.code==='23505')return res.status(409).json({error:'A fee already exists for that service and effective date.'});
 if(error)throw error;res.status(201).json({rate:data});
}));
router.patch('/services/requests/:id/schedule',permit('applications.review'),wrap(async(req,res)=>{
 const {startAt,endAt,location,staffAccountId}=req.body||{};
 const start=new Date(startAt),end=new Date(endAt);
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id)||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||start.getTime()<=Date.now()||start.getTime()>=end.getTime()||typeof location!=='string'||location.trim().length<3||location.length>500||(staffAccountId!==null&&staffAccountId!==undefined&&!/^[0-9a-f-]{36}$/i.test(staffAccountId)))return res.status(400).json({error:'Valid appointment start, end and meeting details required.'});
 const {data:existing,error:existingError}=await db.from('upec_service_requests').select('id,payment_status').eq('id',req.params.id).maybeSingle();
 if(existingError)throw existingError;if(!existing||existing.payment_status!=='verified')return res.status(409).json({error:'Finance must verify the service payment before a session can be confirmed.'});
 const {data,error}=await db.from('upec_service_requests').update({scheduled_at:start.toISOString(),scheduled_end_at:end.toISOString(),session_location:location.trim(),assigned_staff_id:staffAccountId||null,status:'confirmed',updated_at:new Date().toISOString()}).eq('id',req.params.id).in('status',['pending','reviewing','confirmed']).select('id,status,scheduled_at,scheduled_end_at,session_location').maybeSingle();
 if(error)throw error;if(!data)return res.status(409).json({error:'Request unavailable for scheduling.'});res.json({request:data});
}));
router.get('/hostel/requests',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_hostel_requests').select('id,application_id,student_account_id,status,staff_note,accommodation_detail,created_at').order('created_at',{ascending:false}).limit(100);
 if(error)throw error;res.json({requests:data||[]});
}));
router.patch('/hostel/requests/:id',permit('applications.review'),wrap(async(req,res)=>{
 const {status,note,accommodationDetail}=req.body||{};
 if(!['reviewing','waitlisted','offered','declined'].includes(status)||typeof note!=='string'||note.length>1000||typeof accommodationDetail!=='string'||accommodationDetail.length>500)return res.status(400).json({error:'Invalid accommodation review.'});
 const {data,error}=await db.from('upec_hostel_requests').update({status,staff_note:note.trim(),accommodation_detail:accommodationDetail.trim(),reviewed_by:req.actor.sub,reviewed_at:new Date().toISOString()}).eq('id',req.params.id).select('id,status').maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Hostel request not found.'});res.json({request:data});
}));
router.get('/hostel/beds',permit('applications.read'),wrap(async(req,res)=>{
 const [beds,allocations]=await Promise.all([
  db.from('upec_hostel_beds').select('id,hostel_name,room_code,bed_code,active').order('hostel_name').limit(300),
  db.from('upec_hostel_allocations').select('id,bed_id,request_id,student_account_id,assigned_at').is('released_at',null).limit(300)
 ]);
 if(beds.error)throw beds.error;if(allocations.error)throw allocations.error;
 res.json({beds:beds.data||[],allocations:allocations.data||[]});
}));
router.post('/hostel/beds',permit('applications.review'),wrap(async(req,res)=>{
 const {hostelName,roomCode,bedCode}=req.body||{};
 if([hostelName,roomCode,bedCode].some(x=>typeof x!=='string'||!x.trim()||x.length>120))return res.status(400).json({error:'Hostel, room and bed identifiers are required.'});
 const {data,error}=await db.from('upec_hostel_beds').insert({hostel_name:hostelName.trim(),room_code:roomCode.trim(),bed_code:bedCode.trim()}).select('id').single();
 if(error?.code==='23505')return res.status(409).json({error:'Bed already exists.'});if(error)throw error;res.status(201).json({bed:data});
}));
router.post('/hostel/allocate',permit('applications.review'),wrap(async(req,res)=>{
 const {requestId,bedId}=req.body||{};
 if(![requestId,bedId].every(x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x)))return res.status(400).json({error:'Valid request and bed required.'});
 const [request,bed]=await Promise.all([db.from('upec_hostel_requests').select('id,status').eq('id',requestId).maybeSingle(),db.from('upec_hostel_beds').select('id,active').eq('id',bedId).maybeSingle()]);
 if(request.error)throw request.error;if(bed.error)throw bed.error;
 if(!request.data||!['offered','reviewing'].includes(request.data.status)||!bed.data?.active)return res.status(409).json({error:'Request must be reviewed and bed must be active.'});
 const {data,error}=await db.rpc('upec_allocate_hostel_bed',{p_request:requestId,p_bed:bedId,p_staff:req.actor.sub});
 if(error?.code==='23505')return res.status(409).json({error:'Bed, request, or student already has an active allocation.'});
 if(error)throw error;res.status(201).json({allocationId:data});
}));
router.post('/hostel/allocations/:id/release',permit('applications.review'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid allocation ID'});
 const {data,error}=await db.rpc('upec_release_hostel_bed',{p_allocation:req.params.id});
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Active allocation not found'});
 res.json({released:true});
}));
router.get('/applications/:id/documents',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_application_documents').select('id,document_type,original_filename,review_status,review_note,created_at').eq('application_id',req.params.id).order('created_at',{ascending:false});
 if(error)throw error;res.json({documents:data||[]});
}));
router.get('/documents/:id/view',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_application_documents').select('storage_path').eq('id',req.params.id).maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Document not found.'});
 const url=await db.storage.from('upec-application-documents').createSignedUrl(data.storage_path,120);
 if(url.error)throw url.error;res.json({url:url.data.signedUrl});
}));
router.patch('/documents/:id/review',permit('applications.review'),wrap(async(req,res)=>{
 const {status,note}=req.body||{};
 if(!['verified','rejected'].includes(status)||typeof note!=='string'||note.length>1000||(status==='rejected'&&note.trim().length<5))return res.status(400).json({error:'Valid review decision and rejection reason required.'});
 const {data,error}=await db.from('upec_application_documents').update({review_status:status,review_note:note.trim(),reviewed_by:req.actor.sub,reviewed_at:new Date().toISOString()}).eq('id',req.params.id).select('id,review_status').maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Document not found.'});res.json({document:data});
}));
const supportAccess=(req,res,next)=>['super_admin','admin','admissions_officer','teacher','content_editor'].includes(req.staff.role)?next():res.status(403).json({error:'Support inbox access denied.'});
router.get('/support/attachments/:messageId',supportAccess,wrap(async(req,res)=>{
 const {data:message,error}=await db.from('upec_support_messages').select('attachment_path').eq('id',req.params.messageId).maybeSingle();
 if(error)throw error;
 if(!message?.attachment_path)return res.status(404).json({error:'Attachment not found.'});
 const {data,error:signError}=await db.storage.from('upec-support-chat').createSignedUrl(message.attachment_path,60);
 if(signError)throw signError;
 res.json({url:data.signedUrl});
}));
router.post('/support/attachments/upload-url',supportAccess,wrap(async(req,res)=>{
 const {name,mimeType,sizeBytes}=req.body||{};
 const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','video/mp4':'mp4'};
 if(typeof name!=='string'||!name.trim()||name.length>180||!Object.hasOwn(types,mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>20971520)return res.status(400).json({error:'Invalid file.'});
 const path=req.actor.sub+'/'+crypto.randomUUID()+'.'+types[mimeType];
 const {data,error}=await db.storage.from('upec-support-chat').createSignedUploadUrl(path);
 if(error)throw error;
 res.json({path,uploadUrl:data.signedUrl,token:data.token});
}));
router.get('/support/files/:fileId',supportAccess,wrap(async(req,res)=>{
 const {data:file,error}=await db.from('upec_support_attachments').select('storage_path').eq('id',req.params.fileId).maybeSingle();
 if(error)throw error;if(!file)return res.status(404).json({error:'Attachment not found.'});
 const {data,error:signError}=await db.storage.from('upec-support-chat').createSignedUrl(file.storage_path,60);
 if(signError)throw signError;res.json({url:data.signedUrl});
}));
router.get('/support/conversations',supportAccess,wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_support_messages').select('student_account_id,body,created_at,author_role').order('created_at',{ascending:false}).limit(500);
 if(error)throw error;
 const seen=new Set(),latest=(data||[]).filter(m=>{if(seen.has(m.student_account_id))return false;seen.add(m.student_account_id);return true;}).slice(0,100);
 const ids=latest.map(m=>m.student_account_id);
 const {data:accounts,error:accountError}=ids.length?await db.from('local_accounts').select('id,full_name,email,phone').in('id',ids):{data:[],error:null};
 if(accountError)throw accountError;
 const byId=new Map((accounts||[]).map(a=>[a.id,a]));
 res.json({conversations:latest.map(m=>({student_account_id:m.student_account_id,body:m.body,created_at:m.created_at,author_role:m.author_role,student:byId.get(m.student_account_id)||null}))});
}));
router.patch('/support/conversations/:studentId/:messageId',supportAccess,wrap(async(req,res)=>{
 const body=typeof req.body?.body==='string'?req.body.body.trim():'';
 if(!uuid(req.params.studentId)||!uuid(req.params.messageId)||!body||body.length>3000)return res.status(400).json({error:'Message text must contain 1–3000 characters.'});
 const {data,error}=await db.from('upec_support_messages').update({body,edited_at:new Date().toISOString()}).eq('id',req.params.messageId).eq('student_account_id',req.params.studentId).eq('author_account_id',req.actor.sub).eq('author_role','staff').select('id,author_role,body,created_at,edited_at,deleted_at').is('deleted_at',null).maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Your message could not be found or is no longer editable.'});
 res.json({message:data});
}));
router.delete('/support/conversations/:studentId/:messageId',supportAccess,wrap(async(req,res)=>{
 if(!uuid(req.params.studentId)||!uuid(req.params.messageId))return res.status(400).json({error:'Invalid message reference.'});
 const {data:message,error}=await db.from('upec_support_messages').update({body:'',deleted_at:new Date().toISOString(),edited_at:null,attachment_path:null,attachment_name:null,attachment_mime:null,attachment_size:null}).eq('id',req.params.messageId).eq('student_account_id',req.params.studentId).eq('author_account_id',req.actor.sub).eq('author_role','staff').is('deleted_at',null).select('id,deleted_at').maybeSingle();
 if(error)throw error;if(!message)return res.status(404).json({error:'Your message could not be found or is already deleted.'});
 const {data:files,error:fileError}=await db.from('upec_support_attachments').select('storage_path').eq('message_id',message.id);
 if(fileError)throw fileError;
 const paths=(files||[]).map(file=>file.storage_path).filter(Boolean);
 if(paths.length){const {error:storageError}=await db.storage.from('upec-support-chat').remove(paths);if(storageError)console.error('Support attachment cleanup failed:',storageError);}
 const {error:deleteFilesError}=await db.from('upec_support_attachments').delete().eq('message_id',message.id);
 if(deleteFilesError)throw deleteFilesError;
 res.json({deleted:true,id:message.id,deleted_at:message.deleted_at});
}));
router.get('/support/conversations/:studentId',supportAccess,wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.studentId))return res.status(400).json({error:'Invalid student ID.'});
 const {data,error}=await db.from('upec_support_messages').select('id,author_role,body,created_at,edited_at,deleted_at,attachment_path,attachment_name,attachment_mime,attachment_size').eq('student_account_id',req.params.studentId).order('created_at',{ascending:true}).limit(200);
 if(error)throw error;
 const ids=(data||[]).filter(m=>!m.deleted_at).map(m=>m.id);
 if(!ids.length)return res.json({messages:data||[]});
 const {data:files,error:fileError}=await db.from('upec_support_attachments').select('id,message_id,file_name,mime_type,size_bytes,position').in('message_id',ids).order('position');
 if(fileError)throw fileError;
 res.json({messages:data.map(m=>({...m,attachments:(files||[]).filter(f=>f.message_id===m.id)}))});
}));
router.post('/support/conversations/:studentId',supportAccess,wrap(async(req,res)=>{
 const {body='',attachments=[]}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(req.params.studentId)||typeof body!=='string'||body.length>3000||!Array.isArray(attachments)||attachments.length>10||(!body.trim()&&!attachments.length))return res.status(400).json({error:'Enter a message or select up to 10 files.'});
 const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf','video/mp4':'mp4'};
 const files=[];
 for(const f of attachments){
  if(!f||typeof f.path!=='string'||f.path.split('/').length!==2||!f.path.startsWith(req.actor.sub+'/')||!Object.hasOwn(types,f.mime)||!f.path.endsWith('.'+types[f.mime])||typeof f.name!=='string'||!f.name.trim()||f.name.length>180||!Number.isInteger(f.size)||f.size<1||f.size>20971520||files.some(v=>v.storage_path===f.path))return res.status(400).json({error:'Invalid attachment in group.'});
  const {data:stored,error:storageError}=await db.storage.from('upec-support-chat').list(req.actor.sub,{search:f.path.split('/')[1]});
  if(storageError)throw storageError;
  if(!(stored||[]).some(v=>v.name===f.path.split('/')[1]&&Number(v.metadata?.size)===f.size))return res.status(400).json({error:'Upload every file before sending.'});
  files.push({storage_path:f.path,file_name:f.name,mime_type:f.mime,size_bytes:f.size,position:files.length});
 }
 const {data:message,error}=await db.from('upec_support_messages').insert({student_account_id:req.params.studentId,author_account_id:req.actor.sub,author_role:'staff',body:body.trim()}).select('id,author_role,body,created_at').single();
 if(error)throw error;
 if(files.length){const {error:fileError}=await db.from('upec_support_attachments').insert(files.map(file=>({...file,message_id:message.id})));if(fileError){await db.from('upec_support_messages').delete().eq('id',message.id);throw fileError;}}
 res.status(201).json({message:{...message,attachments:files}});
}));

// External examination records are entered by authorized staff only after official registration.
router.get('/finance/monthly-receipts',permit('finance.manage'),wrap(async(req,res)=>{
 const status=String(req.query.status||'pending');
 if(!['pending','approved','rejected','all'].includes(status))return res.status(400).json({error:'Invalid receipt status.'});
 const limit=Math.min(200,Math.max(1,Number.parseInt(String(req.query.limit||'100'),10)||100));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 let query=db.from('upec_monthly_payment_evidence').select('id,student_account_id,monthly_fee_id,review_status,created_at,mime_type,file_size_bytes',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:false});
 if(status!=='all')query=query.eq('review_status',status);
 const {data,error,count}=await query.range(offset,offset+limit-1);
 if(error)throw error;
 const studentIds=[...new Set((data||[]).map(row=>row.student_account_id).filter(Boolean))];
 const feeIds=[...new Set((data||[]).map(row=>row.monthly_fee_id).filter(Boolean))];
 const [students,fees]=await Promise.all([
  studentIds.length?db.from('local_accounts').select('id,full_name,email,student_id').in('id',studentIds):Promise.resolve({data:[],error:null}),
  feeIds.length?db.from('upec_student_monthly_fees').select('id,programme_code,delivery_mode,study_track,billing_month,due_on,amount_due_ngn,amount_paid_ngn,status').in('id',feeIds):Promise.resolve({data:[],error:null})
 ]);
 if(students.error)throw students.error;
 if(fees.error)throw fees.error;
 const studentMap=new Map((students.data||[]).map(row=>[row.id,row]));
 const feeMap=new Map((fees.data||[]).map(row=>[row.id,row]));
 const receipts=(data||[]).map(row=>({...row,student:studentMap.get(row.student_account_id)||null,invoice:feeMap.get(row.monthly_fee_id)||null}));
 res.json({receipts,total:count??0,limit,offset,hasMore:offset+(data||[]).length<(count??0)});
}));
router.get('/finance/monthly-receipts/:id/preview',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_monthly_payment_evidence').select('storage_path').eq('id',req.params.id).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Receipt not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-application-payment').createSignedUrl(data.storage_path,60);
 if(previewError)throw previewError;
 res.json({previewUrl:preview.signedUrl,expiresInSeconds:60});
}));
router.patch('/finance/monthly-receipts/:id/review',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const status=req.body?.status;
 const rejectionReason=typeof req.body?.rejectionReason==='string'?req.body.rejectionReason.trim():'';
 if(!['approved','rejected'].includes(status))return res.status(400).json({error:'Status must be approved or rejected.'});
 if(status==='rejected'&&(rejectionReason.length<5||rejectionReason.length>500))return res.status(400).json({error:'Enter a rejection reason between 5 and 500 characters.'});
 const update={review_status:status,reviewed_by:req.actor.sub,reviewed_at:new Date().toISOString(),rejection_reason:status==='rejected'?rejectionReason:null};
 const {data,error}=await db.from('upec_monthly_payment_evidence').update(update).eq('id',req.params.id).eq('review_status','pending').select('id,review_status,rejection_reason,reviewed_at').maybeSingle();
 if(error)throw error;
 if(!data)return res.status(409).json({error:'Receipt not found or already reviewed.'});
 res.json({receipt:data,paymentRecorded:false,message:'Reviewing a receipt does not record payment. Finance must separately verify the bank transfer and post the payment to the matching invoice.'});
}));
router.get('/finance/application-receipts',permit('finance.manage'),wrap(async(req,res)=>{
 const status=String(req.query.status||'pending');
 if(!['pending','approved','rejected','all'].includes(status))return res.status(400).json({error:'Invalid receipt status.'});
 const limit=Math.min(200,Math.max(1,Number.parseInt(String(req.query.limit||'100'),10)||100));
 const offset=Math.max(0,Number.parseInt(String(req.query.offset||'0'),10)||0);
 let query=db.from('upec_application_payment_evidence').select('id,student_account_id,application_id,review_status,created_at,mime_type,file_size_bytes',{count:'exact'}).order('created_at',{ascending:false}).order('id',{ascending:false});
 if(status!=='all')query=query.eq('review_status',status==='approved'?'verified':status);
 const {data,error,count}=await query.range(offset,offset+limit-1);
 if(error)throw error;
 const studentIds=[...new Set((data||[]).map(row=>row.student_account_id).filter(Boolean))];
 const applicationIds=[...new Set((data||[]).map(row=>row.application_id).filter(Boolean))];
 const [students,applications]=await Promise.all([
  studentIds.length?db.from('local_accounts').select('id,full_name,email,student_id').in('id',studentIds):Promise.resolve({data:[],error:null}),
  applicationIds.length?db.from('local_student_applications').select('id,reference_number,programme,academic_session,status').in('id',applicationIds):Promise.resolve({data:[],error:null})
 ]);
 if(students.error)throw students.error;if(applications.error)throw applications.error;
 const studentMap=new Map((students.data||[]).map(row=>[row.id,row]));
 const applicationMap=new Map((applications.data||[]).map(row=>[row.id,row]));
 const receipts=(data||[]).map(row=>({...row,student:studentMap.get(row.student_account_id)||null,application:applicationMap.get(row.application_id)||null,review_status:row.review_status==='verified'?'approved':row.review_status}));
 res.json({receipts,total:count??0,limit,offset,hasMore:offset+(data||[]).length<(count??0)});
}));
router.get('/finance/application-receipts/:id/details',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_application_payment_evidence').select('id,student_account_id,application_id,review_status,created_at,mime_type,file_size_bytes').eq('id',req.params.id).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Receipt not found.'});
 res.json({receipt:data});
}));
router.get('/finance/application-receipts/:id/preview',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_application_payment_evidence').select('storage_path').eq('id',req.params.id).maybeSingle();
 if(error)throw error;
 if(!data)return res.status(404).json({error:'Receipt not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-application-payment').createSignedUrl(data.storage_path,60);
 if(previewError)throw previewError;
 res.json({previewUrl:preview.signedUrl,expiresInSeconds:60});
}));
router.patch('/finance/application-receipts/:id/review',permit('finance.manage'),wrap(async(req,res)=>{
 const id=req.params.id;
 const requestedStatus=req.body?.status;
 if(!/^[0-9a-f-]{36}$/i.test(id))return res.status(400).json({error:'Invalid receipt ID.'});
 if(!['approved','verified','rejected'].includes(requestedStatus))return res.status(400).json({error:'Review status must be approved or rejected.'});
 const reviewStatus=requestedStatus==='approved'?'verified':requestedStatus;
 const {data:receipt,error}=await db.from('upec_application_payment_evidence').update({review_status:reviewStatus,reviewed_by:req.actor.sub,reviewed_at:new Date().toISOString(),rejection_reason:reviewStatus==='rejected'?String(req.body?.reason||'Payment evidence was not accepted.').trim().slice(0,1000):null}).eq('id',id).eq('review_status','pending').select('id,student_account_id,review_status').maybeSingle();
 if(error)throw error;
 if(!receipt)return res.status(409).json({error:'Receipt not found or already reviewed.'});
 const delivery={email:{queued:false,sent:false,error:null},push:{queued:false,sent:false,error:null}};
 try{
  const {data:account,error:accountError}=await db.from('local_accounts').select('id,email').eq('id',receipt.student_account_id).maybeSingle();
  if(accountError)throw accountError;
  const approved=reviewStatus==='verified';
  const statusText=approved?'verified':'rejected';
  const subject=approved?'Application fee payment verified':'Application fee receipt needs attention';
  const message=approved
   ?'Your application fee receipt has been verified. You can now sign in to your University Pathway student portal and start or continue your programme application.'
   :'Your application fee receipt was not approved. Please open Payments in your student portal, review the rejection note if available, and submit a corrected receipt.';
  if(account?.email){
   try{delivery.email.queued=await queueEmail({key:'application-payment:'+id+':'+statusText,to:account.email,subject:subject+' — University Pathway',text:'Hello,\n\n'+message+'\n\nReceipt reference: '+id+'\n\nStudent Portal: https://pathway-edu-opal.vercel.app/\n\nThank you,\nFinance Team\nUniversity Pathway'});}
   catch(error){delivery.email.error=String(error?.message||error).slice(0,300);console.error('Application payment email queue failed:',error);}
  }else delivery.email.error='Student account has no email address.';
  try{delivery.push.queued=await queuePush({key:'application-payment:'+id+':'+statusText,to:receipt.student_account_id,title:subject,body:message,url:'/student/portal#applications',data:{type:'application-payment',receiptId:id,status:statusText}});}
  catch(error){delivery.push.error=String(error?.message||error).slice(0,300);console.error('Application payment push queue failed:',error);}
 }catch(error){delivery.email.error=delivery.email.error||String(error?.message||error).slice(0,300);delivery.push.error=delivery.push.error||String(error?.message||error).slice(0,300);console.error('Application payment notification preparation failed:',error);}
 if(delivery.email.queued){try{const result=await processEmailOutbox();delivery.email.sent=result.sent>0;}catch(error){delivery.email.error=String(error?.message||error).slice(0,300);}}
 if(delivery.push.queued){try{const result=await processPushOutbox();delivery.push.sent=result.sent>0;}catch(error){delivery.push.error=String(error?.message||error).slice(0,300);}}
 res.json({receipt:{id:receipt.id,review_status:receipt.review_status==='verified'?'approved':receipt.review_status},notifications:delivery});
}));
router.get('/finance/bank-account',permit('finance.manage'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_bank_accounts').select('id,bank_name,account_number,account_name,is_active,updated_at').order('updated_at',{ascending:false}).limit(20);
 if(error)throw error;res.json({accounts:data||[]});
}));
router.post('/finance/bank-account',permit('finance.manage'),wrap(async(req,res)=>{
 const {bankName,accountNumber,accountName}=req.body||{};
 if(typeof bankName!=='string'||bankName.trim().length<2||bankName.length>100||typeof accountNumber!=='string'||!/^[0-9]{10}$/.test(accountNumber)||typeof accountName!=='string'||accountName.trim().length<3||accountName.length>160)return res.status(400).json({error:'Enter a valid bank, 10-digit account number and account name.'});
 const {data,error}=await db.from('upec_bank_accounts').insert({bank_name:bankName.trim(),account_number:accountNumber,account_name:accountName.trim(),created_by:req.actor.sub,updated_by:req.actor.sub,is_active:false}).select('id').single();
 if(error)throw error;res.status(201).json({account:data});
}));
router.patch('/finance/bank-account/:id/activate',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid account ID.'});
 const {data,error}=await db.rpc('upec_activate_bank_account',{p_account_id:req.params.id,p_actor_id:req.actor.sub});
 if(error?.code==='P0002')return res.status(404).json({error:'Bank account not found.'});
 if(error)throw error;res.json({account:{id:data,is_active:true}});
}));
router.get('/exam-registrations/student-search',permit('applications.review'),wrap(async(req,res)=>{
 const q=String(req.query.q||'').trim();
 if(q.length<3||q.length>100)return res.status(400).json({error:'Enter at least three characters from an application reference.'});
 const escaped=q.replace(/[\\%_]/g,c=>'\\'+c);
 const {data,error}=await db.from('local_student_applications').select('id,account_id,reference_number,programme,academic_session,status').ilike('reference_number','%'+escaped+'%').order('created_at',{ascending:false}).limit(30);
 if(error)throw error;res.json({applications:data||[]});
}));
router.get('/exam-registrations',permit('applications.read'),wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_exam_registrations').select('id,student_account_id,exam_body,exam_year,registration_number,examination_number,centre_name,exam_date,status,created_at,evidence_storage_path,evidence_mime_type,verification_source,verification_note').order('created_at',{ascending:false}).limit(100);
 if(error)throw error;res.json({registrations:data||[]});
}));
router.post('/exam-registrations',permit('applications.review'),wrap(async(req,res)=>{
 const {studentAccountId,examBody,examYear,registrationNumber,examinationNumber,centreName,examDate}=req.body||{};
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentAccountId||'')||!['JAMB','WAEC','IJMB'].includes(examBody)||!Number.isInteger(examYear)||examYear<2020||examYear>2100||typeof registrationNumber!=='string'||registrationNumber.trim().length<4||registrationNumber.length>100)return res.status(400).json({error:'Invalid external examination registration details.'});
 if(examDate&& !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(examDate))return res.status(400).json({error:'Invalid exam date.'});
 const {data:account,error:accountError}=await db.from('local_accounts').select('id').eq('id',studentAccountId).maybeSingle();
 if(accountError)throw accountError;if(!account)return res.status(404).json({error:'Student account not found.'});
 const {data:linked,error:linkedError}=await db.from('local_student_applications').select('id').eq('account_id',studentAccountId).limit(1);
 if(linkedError)throw linkedError;if(!linked?.length)return res.status(400).json({error:'Select an account with an existing UPEC programme application.'});
 const {data,error}=await db.from('upec_exam_registrations').insert({student_account_id:studentAccountId,exam_body:examBody,exam_year:examYear,registration_number:registrationNumber.trim(),examination_number:String(examinationNumber||'').trim()||null,centre_name:String(centreName||'').trim()||null,exam_date:examDate||null,recorded_by:req.actor.sub}).select('id,status').single();
 if(error?.code==='23505')return res.status(409).json({error:'This exam registration number is already recorded for that examination and year.'});
 if(error)throw error;res.status(201).json({registration:data});
}));
router.get('/exam-registrations/:id/audit',permit('applications.read'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid record ID.'});
 const {data:registration,error:lookupError}=await db.from('upec_exam_registrations').select('id').eq('id',req.params.id).maybeSingle();
 if(lookupError)throw lookupError;if(!registration)return res.status(404).json({error:'Examination registration not found.'});
 const {data,error}=await db.from('upec_exam_registration_audit').select('id,actor_id,action,verification_source,verification_note,created_at').eq('registration_id',req.params.id).order('created_at',{ascending:false}).limit(50);
 if(error)throw error;res.json({events:data||[]});
}));
router.post('/exam-registrations/:id/evidence/upload-url',permit('applications.review'),wrap(async(req,res)=>{
 const id=req.params.id,{mimeType,sizeBytes}=req.body||{};
 if(!/^[0-9a-f-]{36}$/i.test(id)||!['application/pdf','image/png','image/jpeg'].includes(mimeType)||!Number.isInteger(sizeBytes)||sizeBytes<1||sizeBytes>5242880)return res.status(400).json({error:'Choose a PDF, PNG or JPG document up to 5 MB.'});
 const {data:registration,error}=await db.from('upec_exam_registrations').select('id,status').eq('id',id).maybeSingle();
 if(error)throw error;if(!registration)return res.status(404).json({error:'Examination registration not found.'});
 const ext=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg',path=id+'/'+crypto.randomUUID()+'.'+ext;
 const {data,error:uploadError}=await db.storage.from('upec-exam-registration-evidence').createSignedUploadUrl(path);
 if(uploadError)throw uploadError;res.json({path,signedUrl:data.signedUrl});
}));
router.post('/exam-registrations/:id/evidence/confirm',permit('applications.review'),wrap(async(req,res)=>{
 const id=req.params.id,{path,mimeType,verificationSource,verificationNote}=req.body||{},parts=typeof path==='string'?path.split('/'):[],ext=mimeType==='application/pdf'?'pdf':mimeType==='image/png'?'png':'jpg';
 if(!/^[0-9a-f-]{36}$/i.test(id)||parts.length!==2||parts[0]!==id||!/^[0-9a-f-]{36}\.(pdf|png|jpg)$/i.test(parts[1])||!parts[1].endsWith('.'+ext)||!['application/pdf','image/png','image/jpeg'].includes(mimeType)||typeof verificationSource!=='string'||verificationSource.trim().length<3||verificationSource.length>240||typeof verificationNote!=='string'||verificationNote.trim().length<5||verificationNote.length>1000)return res.status(400).json({error:'Attach official evidence and record the verification source and notes.'});
 const {data:files,error:storageError}=await db.storage.from('upec-exam-registration-evidence').list(id,{search:parts[1],limit:10});
 if(storageError)throw storageError;const file=(files||[]).find(x=>x.name===parts[1]),size=Number(file?.metadata?.size);
 if(!Number.isInteger(size)||size<1||size>5242880)return res.status(409).json({error:'Evidence upload is incomplete or exceeds 5 MB.'});
 const {data,error}=await db.from('upec_exam_registrations').update({evidence_storage_path:path,evidence_mime_type:mimeType,evidence_size_bytes:size,verification_source:verificationSource.trim(),verification_note:verificationNote.trim(),updated_at:new Date().toISOString()}).eq('id',id).eq('status','pending_verification').select('id,status,evidence_storage_path,verification_source').maybeSingle();
 if(error)throw error;if(!data)return res.status(409).json({error:'Registration is already verified or unavailable.'});res.json({registration:data});
}));
router.get('/exam-registrations/:id/evidence/preview',permit('applications.review'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid record ID.'});
 const {data,error}=await db.from('upec_exam_registrations').select('evidence_storage_path,evidence_mime_type').eq('id',req.params.id).maybeSingle();
 if(error)throw error;if(!data?.evidence_storage_path)return res.status(404).json({error:'Evidence not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-exam-registration-evidence').createSignedUrl(data.evidence_storage_path,60);
 if(previewError)throw previewError;res.json({url:preview.signedUrl,mimeType:data.evidence_mime_type,expiresInSeconds:60});
}));
router.patch('/exam-registrations/:id/verify',permit('applications.review'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid record ID.'});
 const {data:record,error:lookupError}=await db.from('upec_exam_registrations').select('evidence_storage_path,verification_source,verification_note').eq('id',req.params.id).maybeSingle();
 if(lookupError)throw lookupError;if(!record)return res.status(404).json({error:'Registration not found.'});
 if(!record.evidence_storage_path||!record.verification_source||!record.verification_note)return res.status(409).json({error:'Attach official evidence and record the verification source before verification.'});
 const {data,error}=await db.from('upec_exam_registrations').update({status:'verified',verified_by:req.actor.sub,verified_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',req.params.id).eq('status','pending_verification').select('id,status').maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Pending record not found.'});res.json({registration:data});
}));

router.get('/finance/registration-receipts',permit('finance.manage'),wrap(async(req,res)=>{
 const status=String(req.query.status||'pending');if(!['pending','approved','rejected','all'].includes(status))return res.status(400).json({error:'Invalid receipt status.'});
 let query=db.from('upec_registration_payment_evidence').select('id,student_account_id,invoice_id,transfer_amount_ngn,bank_reference,review_status,rejection_reason,created_at,reviewed_at,reviewed_by,mime_type,file_size_bytes',{count:'exact'}).order('created_at',{ascending:false});
 if(status!=='all')query=query.eq('review_status',status);
 const {data,error,count}=await query.limit(200);if(error)throw error;
 const studentIds=[...new Set((data||[]).map(x=>x.student_account_id))],invoiceIds=[...new Set((data||[]).map(x=>x.invoice_id))];
 const [students,invoices]=await Promise.all([
  studentIds.length?db.from('local_accounts').select('id,full_name,email,student_id').in('id',studentIds):{data:[],error:null},
  invoiceIds.length?db.from('upec_registration_invoices').select('id,programme_code,academic_session,fee_amount_ngn,amount_paid_ngn').in('id',invoiceIds):{data:[],error:null}
 ]);
 if(students.error)throw students.error;if(invoices.error)throw invoices.error;
 const sm=new Map((students.data||[]).map(x=>[x.id,x])),im=new Map((invoices.data||[]).map(x=>[x.id,x]));
 res.json({receipts:(data||[]).map(x=>({...x,student:sm.get(x.student_account_id)||null,invoice:im.get(x.invoice_id)||null})),total:count||0});
}));
router.get('/finance/registration-receipts/:id/preview',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const {data,error}=await db.from('upec_registration_payment_evidence').select('storage_path').eq('id',req.params.id).maybeSingle();
 if(error)throw error;if(!data)return res.status(404).json({error:'Receipt not found.'});
 const {data:preview,error:previewError}=await db.storage.from('upec-application-payment').createSignedUrl(data.storage_path,60);
 if(previewError)throw previewError;res.json({previewUrl:preview.signedUrl,expiresInSeconds:60});
}));
router.patch('/finance/registration-receipts/:id/review',permit('finance.manage'),wrap(async(req,res)=>{
 if(!/^[0-9a-f-]{36}$/i.test(req.params.id))return res.status(400).json({error:'Invalid receipt ID.'});
 const status=req.body?.status,reason=String(req.body?.reason||'');
 if(!['approved','rejected'].includes(status))return res.status(400).json({error:'Choose approve or reject.'});
 if(status==='rejected'&&reason.trim().length<5)return res.status(400).json({error:'A rejection reason of at least five characters is required.'});
 const {data,error}=await db.rpc('upec_review_registration_transfer',{p_evidence_id:req.params.id,p_status:status,p_staff_id:req.actor.sub,p_rejection_reason:status==='rejected'?reason.trim():null});
 if(error?.code==='P0002')return res.status(404).json({error:'Receipt not found.'});
 if(error?.code==='23505')return res.status(409).json({error:'Receipt has already been reviewed.'});
 if(error?.code==='42501')return res.status(403).json({error:'Finance permission required.'});
 if(error?.message?.includes('already reviewed'))return res.status(409).json({error:error.message});
 if(error)throw error;res.json({receipt:data});
}));

export default router;
