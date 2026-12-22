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
 const reviews=applicationIds.length?await db.from('local_application_reviews').select('id,application_id,previous_status,new_status,note,created_at').in('application_id',applicationIds).order('created_at',{ascending:false}).limit(100):{data:[],error:null};
 if(reviews.error)throw reviews.error;
 res.json({student:account.data,biodata:biodata.data,applications:applications.data||[],reviews:reviews.data||[]});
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
     delivery.email.queued=await queueEmail({key:'review:'+notificationKey,to:account.data.email,subject:'An update on your University Pathway application — '+plainStatus,text:`Hello,\n\n${message}\n\nReceipt reference: ${id}\n\nStudent Portal: https://pathway-edu-opal.vercel.app/\n\nThank you,\nFinance Team\nUniversity Pathway`};}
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
