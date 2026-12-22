import {supabaseAdmin as db} from './db.js';
import {sendEmail} from './mail.js';
export async function queueEmail({key,to,subject,text}){
 if(!key||!to||!subject||!text)throw Error('Missing notification fields');
 const {data,error}=await db.from('upec_email_outbox').upsert({dedupe_key:key,recipient:to,subject,body:text},{onConflict:'dedupe_key',ignoreDuplicates:true}).select('id');
 if(error)throw error;
 return (data||[]).length>0;
}
export async function processEmailOutbox(){
 const {data,error}=await db.rpc('upec_claim_notification_emails',{p_limit:10});
 if(error)throw error;
 const results={claimed:(data||[]).length,sent:0,failed:0};
 for(const item of data||[]){
  try{
   let deliveryText=item.body;
   const paymentKey=/^fee-due:([0-9a-f-]{36}):(-?3|0|7):(student|guardian)$/i.exec(item.dedupe_key);
   if(paymentKey){
    const {data:bill,error:billError}=await db.from('upec_student_monthly_fees').select('status,amount_due_ngn,amount_paid_ngn').eq('id',paymentKey[1]).maybeSingle();
    if(billError)throw billError;
    const pending=bill?await db.from('upec_monthly_payment_evidence').select('id').eq('monthly_fee_id',paymentKey[1]).eq('review_status','pending').limit(1):{data:[],error:null};
    if(pending.error)throw pending.error;
    if(!bill||!['unpaid','partial'].includes(bill.status)||Number(bill.amount_paid_ngn)>=Number(bill.amount_due_ngn)||pending.data.length){
     const cancelled=await db.from('upec_email_outbox').update({status:'cancelled',claimed_until:null,last_error:'Payment settled or invoice no longer payable before delivery'}).eq('id',item.id).eq('status','sending').eq('attempts',item.attempts);
     if(cancelled.error)throw cancelled.error;
     results.cancelled=(results.cancelled||0)+1;
     continue;
    }
    const money=n=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format(Number(n));
    const recorded=money(bill.amount_paid_ngn),balance=money(Number(bill.amount_due_ngn)-Number(bill.amount_paid_ngn));
    deliveryText=deliveryText.replace(/(Amount already recorded:|Payment already recorded:)\s*[^\n]*/g,'$1 '+recorded).replace(/(Outstanding balance:)\s*[^\n]*/g,'$1 '+balance);
   }
   const key=item.dedupe_key||'';
   const audience=/guardian/i.test(key)?'guardian':/^staff-email-/i.test(key)?'staff':'student';
   let actionUrl,actionLabel;
   const publicOrigin=(process.env.PUBLIC_WEB_URL||process.env.WEB_URL||'https://www.pathwayeduconsult.com').replace(/\/+$/,'');
   if(audience==='student'){
    if(/^fee-due:|^lesson-rate-student:/i.test(key)){actionUrl=publicOrigin+'/student/portal#payments';actionLabel='View payment details';}
    else if(/^exam:/i.test(key)){actionUrl=publicOrigin+'/student/portal#cbt';actionLabel='Open your assessment area';}
    else if(/^review:/i.test(key)){actionUrl=publicOrigin+'/student/portal#applications';actionLabel='Review application update';}
   }else if(audience==='staff'){
    const adminOrigin=String(process.env.ADMIN_APP_URL||'').trim().replace(/\/+$/,'');
    const receiptMatch=/application-payment-receipt:([0-9a-f-]{36})/i.exec(key);
    const referenceMatch=/Application reference:\s*([A-Z0-9-]+)/i.exec(deliveryText);
    if(receiptMatch){
     actionUrl=(adminOrigin.startsWith('https://')?adminOrigin:'https://pathway-admin-portal.onrender.com')+'/#finance?kind=application&receiptId='+encodeURIComponent(receiptMatch[1])+(referenceMatch?'&reference='+encodeURIComponent(referenceMatch[1]):'');
     actionLabel='Review payment receipt';
    }else if(/staff-email-.*application/i.test(key)){
     actionUrl=(adminOrigin.startsWith('https://')?adminOrigin:'https://pathway-admin-portal.onrender.com')+'/#students'+(referenceMatch?'?reference='+encodeURIComponent(referenceMatch[1]):'');
     actionLabel='Review application';
    }
   }
   await sendEmail({to:item.recipient,subject:item.subject,text:deliveryText,audience,...(actionUrl?{actionUrl,actionLabel}:{})});
   const {error:updateError}=await db.from('upec_email_outbox').update({status:'sent',sent_at:new Date().toISOString(),claimed_until:null,last_error:null}).eq('id',item.id).eq('status','sending').eq('attempts',item.attempts);
   if(updateError)throw updateError;results.sent++;
  }catch(err){
   const next=new Date(Date.now()+Math.min(24,2**item.attempts)*60000).toISOString();
   const failureRecord=await db.from('upec_email_outbox').update({status:item.attempts>=5?'failed':'pending',next_attempt_at:next,claimed_until:null,last_error:String(err?.message||err).slice(0,500)}).eq('id',item.id).eq('status','sending').eq('attempts',item.attempts);
   if(failureRecord.error)throw failureRecord.error;
   results.failed++;
  }
 }
 return results;
}
export async function queueExamReminders(){
 const now=new Date(),future=new Date(now.getTime()+24*3600000);
 const {data:exams,error}=await db.from('upec_assessments').select('id,title,opens_at,restricted').eq('status','published').gte('opens_at',now.toISOString()).lte('opens_at',future.toISOString()).limit(100);
 if(error)throw error;
 let queued=0;
 for(const exam of exams||[]){
  let accounts;
  if(exam.restricted){
   const assigned=await db.from('upec_assessment_eligibility').select('student_account_id').eq('assessment_id',exam.id).limit(201);
   if(assigned.error)throw assigned.error;
   if((assigned.data||[]).length>200){
    console.warn('Skipping CBT reminder because its assigned audience exceeds the 200-recipient safety limit:',exam.id);
    continue;
   }
   const ids=[...new Set((assigned.data||[]).map(x=>x.student_account_id))];
   if(!ids.length)continue;
   accounts=await db.from('local_accounts').select('id,email').in('id',ids).not('verified_at','is',null);
  }else{
   // Unrestricted assessments target approved applicants, not every registered account.
   const admitted=await db.from('local_student_applications').select('account_id').eq('status','approved').limit(501);
   if(admitted.error)throw admitted.error;
   if((admitted.data||[]).length>500){
    console.warn('Skipping unrestricted CBT reminder because its approved audience exceeds the 500-recipient safety limit:',exam.id);
    continue;
   }
   const ids=[...new Set((admitted.data||[]).map(row=>row.account_id).filter(Boolean))];
   if(!ids.length)continue;
   accounts=await db.from('local_accounts').select('id,email').in('id',ids).not('verified_at','is',null);
  }
  if(accounts.error)throw accounts.error;
  for(const account of accounts.data||[]){
   if(!account.email)continue;
   const queuedSuccessfully=await queueEmail({key:'exam:'+exam.id+':'+exam.opens_at+':'+account.id,to:account.email,subject:'Examination reminder — '+exam.title+' | University Pathway Educational Consult',text:'Your assigned assessment '+exam.title+' opens on '+new Date(exam.opens_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})+'. Sign in to the student portal for details.'});
   if(queuedSuccessfully)queued++;
   await queuePush({key:'exam-push:'+exam.id+':'+exam.opens_at+':'+account.id,to:account.id,title:'Upcoming assessment: '+exam.title,body:'Your assessment opens '+new Date(exam.opens_at).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})+'. Open your student portal for details.',url:'/student/portal#cbt',data:{type:'examination',assessmentId:exam.id}});
  }
 }
 return {queued};
}

export async function queuePush({key,to,title,body,url='/student/portal#notifications',data={}}){
 if(!key||!to||!title||!body)throw Error('Missing push notification fields');
 const {data:queued,error}=await db.from('upec_push_outbox').upsert({
  dedupe_key:key,recipient_account_id:to,title,body,url,data
 },{onConflict:'dedupe_key',ignoreDuplicates:true}).select('id');
 if(error)throw error;
 return (queued||[]).length>0;
}

export async function processPushOutbox(){
 const appId=process.env.ONESIGNAL_APP_ID?.trim();
 const apiKey=process.env.ONESIGNAL_REST_API_KEY?.trim();
 if(!appId||!apiKey)return {configured:false,claimed:0,sent:0,failed:0};
 const {data,error}=await db.rpc('upec_claim_push_notifications',{p_limit:20});
 if(error)throw error;
 const result={configured:true,claimed:(data||[]).length,sent:0,failed:0};
 for(const item of data||[]){
  try{
   const response=await fetch('https://api.onesignal.com/notifications',{
    method:'POST',
    headers:{'Content-Type':'application/json','Authorization':'Key '+apiKey},
    body:JSON.stringify({
     app_id:appId,
     target_channel:'push',
     include_aliases:{external_id:[item.recipient_account_id]},
     headings:{en:item.title},
     contents:{en:item.body},
     ...(item.url&&process.env.PUBLIC_WEB_URL?{url:new URL(item.url,process.env.PUBLIC_WEB_URL).toString()}:{}),
     data:item.data||{}
    }),
    signal:AbortSignal.timeout(15000)
   });
   const payload=await response.json().catch(()=>({}));
   if(!response.ok)throw Error('OneSignal '+response.status+': '+String(payload.errors?.[0]||payload.message||'Delivery rejected'));
   const {error:updateError}=await db.from('upec_push_outbox').update({
    status:'sent',sent_at:new Date().toISOString(),claimed_until:null,last_error:null,
    provider_message_id:payload.id||null
   }).eq('id',item.id).eq('status','sending').eq('attempts',item.attempts);
   if(updateError)throw updateError;
   result.sent++;
  }catch(err){
   const next=new Date(Date.now()+Math.min(24,2**item.attempts)*60000).toISOString();
   const {error:updateError}=await db.from('upec_push_outbox').update({
    status:item.attempts>=5?'failed':'pending',next_attempt_at:next,claimed_until:null,
    last_error:String(err?.message||err).slice(0,500)
   }).eq('id',item.id).eq('status','sending').eq('attempts',item.attempts);
   if(updateError)throw updateError;
   result.failed++;
  }
 }
 return result;
}
