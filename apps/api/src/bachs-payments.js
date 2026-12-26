import crypto from 'node:crypto';
import {Bachs,webhooks,BachsWebhookError} from '@bachs/sdk';
import {Router} from 'express';
import {supabaseAdmin as db} from './db.js';
import {requireRole} from './security.js';

const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res)).catch(next);
const validUuid=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value);
const money=value=>Number(Number(value).toFixed(2));
const getBachs=()=>{
 const key=process.env.BACHS_API_KEY;
 const webhookSecret=process.env.BACHS_WEBHOOK_SECRET;
 if(!key||!webhookSecret)throw Object.assign(new Error('Online payment is not fully configured. Please use bank transfer or contact Accounts.'),{status:503});
 return new Bachs({apiKey:key});
};
export const studentBachsPayments=Router();
studentBachsPayments.use(requireRole('student'));
studentBachsPayments.get('/attempts',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_bachs_checkout_attempts')
  .select('id,invoice_type,invoice_id,amount_ngn,currency,reference,status,provider_payment_id,created_at,updated_at')
  .eq('student_account_id',req.actor.sub)
  .order('created_at',{ascending:false}).limit(100);
 if(error)throw error;
 res.json({attempts:data||[]});
}));
studentBachsPayments.post('/checkout',wrap(async(req,res)=>{
 const {invoiceType,invoiceId}=req.body||{};
 if(!['registration','monthly'].includes(invoiceType)||!validUuid(invoiceId))return res.status(400).json({error:'Choose a valid invoice.'});
 const table=invoiceType==='monthly'?'upec_student_monthly_fees':'upec_registration_invoices';
 const amountField=invoiceType==='monthly'?'amount_due_ngn':'fee_amount_ngn';
 const {data:invoice,error}=await db.from(table).select('id,student_account_id,amount_paid_ngn,'+amountField+(invoiceType==='monthly'?',status':'')).eq('id',invoiceId).eq('student_account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!invoice)return res.status(404).json({error:'Invoice not found.'});
 if(invoice.status==='waived')return res.status(409).json({error:'This invoice has been waived.'});
 const amount=money(Number(invoice[amountField])-Number(invoice.amount_paid_ngn||0));
 if(amount<=0)return res.status(409).json({error:'This invoice has no outstanding balance.'});
 const {data:account,error:accountError}=await db.from('local_accounts').select('email,full_name').eq('id',req.actor.sub).maybeSingle();
 if(accountError)throw accountError;
 if(!account?.email)return res.status(409).json({error:'Add a valid email address to your student profile before paying online.'});
 // Do not create another charge while this invoice already has an unresolved checkout.
 // A pending or review attempt must be reconciled before a replacement session is allowed.
 const {data:existingAttempt,error:existingAttemptError}=await db.from('upec_bachs_checkout_attempts')
  .select('id,reference,status,checkout_url,created_at')
  .eq('student_account_id',req.actor.sub).eq('invoice_type',invoiceType).eq('invoice_id',invoiceId)
  .in('status',['pending','review']).order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(existingAttemptError)throw existingAttemptError;
 if(existingAttempt)return res.status(409).json({
  error:existingAttempt.status==='review'
   ?'An earlier online payment needs Accounts review. Please check Payment History or contact Accounts before trying again.'
   :'An online checkout is already in progress for this invoice. Return to Payment History and check its status before starting another payment.',
  reference:existingAttempt.reference,
  status:existingAttempt.status
 });
 const appUrl=(process.env.STUDENT_APP_URL||process.env.WEB_APP_URL||'').replace(/\/$/,'');
 if(!appUrl)throw Object.assign(new Error('Student portal return URL is not configured.'),{status:503});
 // Validate gateway configuration before creating a checkout-attempt record.
 // Missing credentials must not leave an orphaned attempt in the finance queue.
 const bachs=getBachs();
 const attemptId=crypto.randomUUID(),reference='UPEC-'+crypto.randomUUID().replace(/-/g,'').toUpperCase();
 const {error:insertError}=await db.from('upec_bachs_checkout_attempts').insert({id:attemptId,student_account_id:req.actor.sub,invoice_type:invoiceType,invoice_id:invoiceId,amount_ngn:amount,reference});
 if(insertError)throw insertError;
 let checkout;
 try{
  checkout=await bachs.checkoutSessions.create({
   pricing:{currency:'NGN',amount:amount.toFixed(2)},
   customer:{email:account.email,name:account.full_name||'UPEC Student'},
   payment_method_types:['NGN_CARD','NGN_BANK_TRANSFER'],
   success_url:appUrl+'/portal/payments',
   cancel_url:appUrl+'/portal/payments?payment=cancelled',
   reference,
   metadata:{upec_payment_attempt_id:attemptId,invoice_id:invoiceId,invoice_type:invoiceType,student_account_id:req.actor.sub}
  },{idempotencyKey:'upec-checkout-'+attemptId});
  if(!checkout.checkout_url)throw new Error('Bachs did not return a hosted checkout URL.');
  const {error:updateError}=await db.from('upec_bachs_checkout_attempts').update({provider_session_id:checkout.checkout_id||null,checkout_url:checkout.checkout_url}).eq('id',attemptId);
  if(updateError)throw updateError;
 }catch(error){
  // A failed/uncertain session creation must never be presented as a confirmed payment.
  // Park it for reconciliation so a student is not encouraged to create a duplicate charge.
  const {error:parkError}=await db.from('upec_bachs_checkout_attempts').update({status:'review',updated_at:new Date().toISOString()}).eq('id',attemptId);
  if(parkError)console.error('Could not park unresolved Bachs checkout attempt:',parkError.message);
  throw error;
 }
 res.status(201).json({checkoutUrl:checkout.checkout_url,reference,attemptId,amountNgn:amount,status:'pending'});
}));

export const staffBachsPayments=Router();
staffBachsPayments.use(requireRole('staff'));
staffBachsPayments.use(wrap(async(req,res,next)=>{
 const {data:member,error}=await db.from('local_staff_members').select('role,permissions,active').eq('account_id',req.actor.sub).maybeSingle();
 if(error)throw error;
 if(!member?.active||!(member.role==='admin'||member.role==='super_admin'||(member.permissions||[]).includes('finance.manage')))return res.status(403).json({error:'Insufficient finance permissions.'});
 next();
}));
staffBachsPayments.get('/',wrap(async(req,res)=>{
 const {data,error}=await db.from('upec_bachs_checkout_attempts').select('id,student_account_id,invoice_type,invoice_id,amount_ngn,reference,status,provider_payment_id,created_at,updated_at').order('created_at',{ascending:false}).limit(200);
 if(error)throw error;
 const ids=[...new Set((data||[]).map(x=>x.student_account_id))];
 const accounts=ids.length?await db.from('local_accounts').select('id,full_name,email').in('id',ids):{data:[],error:null};
 if(accounts.error)throw accounts.error;
 const byId=new Map((accounts.data||[]).map(x=>[x.id,x]));
 res.json({payments:(data||[]).map(x=>({...x,student:byId.get(x.student_account_id)||null}))});
}));


export async function handleBachsWebhook(req,res){
 try{
  const secret=process.env.BACHS_WEBHOOK_SECRET;
  const raw=Buffer.isBuffer(req.body)?req.body:Buffer.from('');
  if(!secret)return res.status(503).json({error:'Webhook verification is not configured.'});
  let event;
  try{event=webhooks.constructEvent(raw,req.headers,secret);}
  catch(error){if(error instanceof BachsWebhookError)return res.status(400).json({error:'Invalid webhook signature.'});throw error;}
  if(!event?.id||!event?.type||!event?.data)return res.status(400).json({error:'Invalid webhook event.'});
  const data=event.data,metadata=data.metadata||{};
  const attemptId=metadata.upec_payment_attempt_id||data.upec_payment_attempt_id;
  if(event.type==='collection.succeeded'){
   let resolvedAttemptId=attemptId;
   // Provider metadata is optional: reconcile by our immutable merchant reference,
   // then by the checkout-session identifier returned at session creation.
   if(!validUuid(resolvedAttemptId)&&data.reference){
    const {data:matched,error:matchError}=await db.from('upec_bachs_checkout_attempts').select('id').eq('reference',data.reference).maybeSingle();
    if(matchError)throw matchError;resolvedAttemptId=matched?.id;
   }
   if(!validUuid(resolvedAttemptId)&&data.checkout_id){
    const {data:matched,error:matchError}=await db.from('upec_bachs_checkout_attempts').select('id').eq('provider_session_id',data.checkout_id).maybeSingle();
    if(matchError)throw matchError;resolvedAttemptId=matched?.id;
   }
   if(!validUuid(resolvedAttemptId)){
    const {error:parkError}=await db.from('upec_bachs_webhook_events').upsert({event_id:event.id,event_type:event.type,payload:event,processed_at:null},{onConflict:'event_id'});
    if(parkError)throw parkError;
    return res.status(202).json({received:true,reviewRequired:true});
   }
   // ACCEPTED/OVERPAID or a non-NGN event is not an exact full settlement.
   // Keep it out of the ledger and expose the attempt for finance reconciliation.
   if(data.status!=='SUCCEEDED'||data.currency!=='NGN'){
    const {error:reviewError}=await db.from('upec_bachs_checkout_attempts').update({status:'review',provider_payment_id:String(data.charge_id||data.id||event.id),updated_at:new Date().toISOString()}).eq('id',resolvedAttemptId);
    if(reviewError)throw reviewError;
    const {error:parkError}=await db.from('upec_bachs_webhook_events').upsert({event_id:event.id,event_type:event.type,payload:event,processed_at:new Date().toISOString()},{onConflict:'event_id'});
    if(parkError)throw parkError;
    return res.status(202).json({received:true,reviewRequired:true});
   }
   const amount=Number(data.amount);
   if(!Number.isFinite(amount))return res.status(400).json({error:'Payment amount missing.'});
   const reference=String(data.reference||data.id||event.id).slice(0,120);
   const {data:result,error}=await db.rpc('upec_process_bachs_payment',{p_event_id:event.id,p_event_type:event.type,p_attempt_id:resolvedAttemptId,p_amount:amount,p_provider_reference:reference,p_provider_payment_id:String(data.charge_id||data.id||event.id),p_payload:event});
   if(error)throw error;
   return res.status(200).json({received:true,result});
  }
  const {error}=await db.from('upec_bachs_webhook_events').upsert({event_id:event.id,event_type:event.type,payload:event,processed_at:new Date().toISOString()},{onConflict:'event_id',ignoreDuplicates:true});
  if(error)throw error;
  return res.status(200).json({received:true});
 }catch(error){console.error('Bachs webhook processing failed:',error?.message||error);return res.status(500).json({error:'Webhook processing failed; Bachs may retry.'});}
}
