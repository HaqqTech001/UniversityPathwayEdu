import {handleBachsWebhook,studentBachsPayments,staffBachsPayments} from './bachs-payments.js';
import {queueMonthlyPaymentReminders} from './payment-reminders.js';
import educationNews from './education-news.js';
import {queueExamReminders,processEmailOutbox,processPushOutbox} from './notification-worker.js';
import publicBlog from './public-blog.js';
import {siteContentPublic} from './site-content.js';
import 'dotenv/config';
import express from 'express';
import localAuth from './local-auth.js';
import studentPortal from './student-portal.js';
import staffPortal from './staff-portal.js';
import {supabaseAdmin,supabaseProjectRef} from './db.js';
import {signToken} from './security.js';
import {getMailer} from './mail.js';
import {sendEmail} from './mail.js';
const requiredSecrets=['JWT_SECRET','OTP_SECRET','AUTH_PASSWORD_PEPPER'];
const invalidSecrets=requiredSecrets.filter(key=>!process.env[key]||process.env[key].trim().length<32||process.env[key].startsWith('replace_with_'));
if(invalidSecrets.length){console.error('UPEC startup blocked: configure '+invalidSecrets.join(', ')+' in apps/api/.env (each requires a distinct random value of at least 32 characters).');process.exit(1);}
try{getMailer();const defaultSender=process.env.MAIL_FROM_NOREPLY?.trim()||process.env.MAIL_FROM?.trim();if(!defaultSender||defaultSender.includes('youraddress'))throw Error('MAIL_FROM_NOREPLY (or legacy MAIL_FROM) is not configured');}catch(error){console.error('UPEC startup blocked: '+error.message);process.exit(1);}

const app=express();
app.disable('x-powered-by');
app.post('/api/webhooks/bachs',express.raw({type:'application/json',limit:'256kb'}),handleBachsWebhook);
app.use(express.json({limit:'32kb'}));
// Keep local Vite development origins enabled even if WEB_ORIGINS defines production hosts.
const localWebOrigins=['http://localhost:5173','http://localhost:5174','http://127.0.0.1:5173','http://127.0.0.1:5174','http://localhost:3000','http://localhost:3100','http://127.0.0.1:3000','http://127.0.0.1:3100'];
// Allow development clients on the local LAN only in development, for tablet testing.
const isDev=process.env.NODE_ENV!=='production';
const isPrivateLanOrigin=(origin)=>{try{const u=new URL(origin);return u.protocol==='http:'&&['3000','3100','5173','5174'].includes(u.port)&&(/^(10|127)\./.test(u.hostname)||/^192\.168\./.test(u.hostname)||/^172\.(1[6-9]|2[0-9]|3[01])\./.test(u.hostname));}catch{return false;}};
const productionWebOrigins=[
 'https://universitypathwayedu-web-live.onrender.com',
 'https://pathwayeduconsult.com',
 'https://www.pathwayeduconsult.com'
];
const allowedWebOrigins=new Set([
 ...localWebOrigins,
 ...productionWebOrigins,
 process.env.PUBLIC_WEB_URL,
 process.env.STUDENT_APP_URL,
 process.env.ADMIN_APP_URL,
 ...(process.env.WEB_ORIGINS||'').split(',')
].map(origin=>String(origin||'').trim().replace(/\\/+$/,'')).filter(Boolean));
app.use((req,res,next)=>{
 const origin=req.headers.origin;
 if(!origin)return req.method==='OPTIONS'?res.sendStatus(204):next();
 res.vary('Origin');
 if(!allowedWebOrigins.has(origin)&&!(isDev&&isPrivateLanOrigin(origin)))return req.method==='OPTIONS'?res.status(403).json({error:'Origin not allowed'}):next();
 res.set('Access-Control-Allow-Origin',origin);
 res.set('Access-Control-Allow-Headers','Content-Type, Authorization');
 res.set('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,DELETE,OPTIONS');
 if(req.method==='OPTIONS')return res.sendStatus(204);
 next();
});
app.use('/api/blog',publicBlog);
app.use('/api/site-content',siteContentPublic);
app.use('/api/news',educationNews);
const contactEnquiryRate=new Map();
app.post('/api/contact/enquiry',async(req,res)=>{
 const now=Date.now(),ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',')[0].trim();
 const recent=contactEnquiryRate.get(ip)||[];
 const active=recent.filter(time=>now-time<60*60*1000);
 if(active.length>=5)return res.status(429).json({error:'Too many enquiries from this connection. Please try again later.'});
 const {name,email,phone,topic,message,website}=req.body||{};
 if(typeof website==='string'&&website.trim())return res.status(200).json({accepted:true});
 const clean=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
 const safeName=clean(name,120),safeEmail=clean(email,254),safePhone=clean(phone,40),safeTopic=clean(topic,120),safeMessage=clean(message,5000);
 if(safeName.length<2||safeMessage.length<10||(!safeEmail&&!safePhone))return res.status(400).json({error:'Enter your name, a valid contact method and a message of at least 10 characters.'});
 if(safeEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail))return res.status(400).json({error:'Enter a valid email address.'});
 if(/[\r\n]/.test(safeEmail))return res.status(400).json({error:'Invalid email address.'});
 contactEnquiryRate.set(ip,[...active,now]);
 try{
  const subject='Website enquiry — '+safeTopic;
  const text=['A new enquiry was submitted through the University Pathway website.','','Name: '+safeName,'Email: '+(safeEmail||'Not provided'),'Phone: '+(safePhone||'Not provided'),'Topic: '+safeTopic,'','Message:',safeMessage].join('\n');
  const result=await sendEmail({to:process.env.CONTACT_ENQUIRY_TO?.trim()||'unipathway2020@gmail.com',subject,text,sender:'support',replyTo:safeEmail||undefined,audience:'staff'});
  res.status(202).json({accepted:true,message:'Your enquiry has been sent successfully.',messageId:result.messageId});
 }catch(error){
  console.error('Contact enquiry email failed:',String(error?.message||error).slice(0,300));
  res.status(503).json({error:'We could not send your enquiry right now. Please try again shortly.'});
 }
});

app.use('/api/auth',localAuth);
app.use('/api/student',studentPortal);
app.use('/api/student/finance/bachs',studentBachsPayments);
app.use('/api/staff',staffPortal);
app.use('/api/staff/finance/bachs',staffBachsPayments);
app.post('/api/internal/notifications/process',async(req,res)=>{
 const expected=process.env.NOTIFICATION_WORKER_SECRET;
 const token=req.headers.authorization;
 if(!expected||expected.length<32||token!=='Bearer '+expected)return res.status(403).json({error:'Forbidden'});
 try{
  let reminders={queued:0,skipped:false};
  try{reminders=await queueExamReminders();}
  catch(error){console.error('Exam reminder queue unavailable:',error);reminders={queued:0,skipped:true};}
  let paymentReminders={queued:0,skipped:0};
  try{paymentReminders=await queueMonthlyPaymentReminders();}
  catch(error){console.error('Payment reminder queue unavailable:',error);paymentReminders={queued:0,skipped:true};}
  const delivery=await processEmailOutbox();
  let pushDelivery={configured:false,claimed:0,sent:0,failed:0};
  try{pushDelivery=await processPushOutbox();}
  catch(error){console.error('Browser push delivery worker failed:',error);pushDelivery={configured:Boolean(process.env.ONESIGNAL_APP_ID&&process.env.ONESIGNAL_REST_API_KEY),claimed:0,sent:0,failed:0,error:'Push delivery worker failed'};}
  res.json({reminders,paymentReminders,delivery,pushDelivery});
 }catch(error){console.error('Notification worker failed',error);res.status(503).json({error:'Notification worker unavailable'});}
});
app.get('/health',(_req,res)=>res.json({status:'ok',service:'upec-api'}));
if(process.env.ENABLE_DEV_TOKENS==='true' && process.env.NODE_ENV!=='production'){
  app.post('/api/dev/token',(req,res)=>{
    const {sub,role}=req.body||{};
    if(typeof sub!=='string'||!/^[-\w]{1,100}$/.test(sub)||!['admin','candidate'].includes(role))return res.status(400).json({error:'Invalid test identity'});
    res.json({token:signToken({sub,role})});
  });
}
app.get('/api/backend/status',async(_req,res)=>{
  const [connection,assessmentSchema] = await Promise.all([
    supabaseAdmin.from('local_accounts').select('id',{head:true,count:'exact'}),
    supabaseAdmin.from('upec_assessments').select('id,correction_release_mode,corrections_release_at,corrections_released_at,corrections_released_by',{head:true})
  ]);
  res.status(connection.error ? 503 : 200).json({
    database:connection.error?'not_ready':'connected',
    service:'supabase',
    projectRef:supabaseProjectRef,
    assessmentCorrectionColumns:assessmentSchema.error?'not_ready':'ready',
    assessmentSchemaDetail:assessmentSchema.error?.message,
    detail:connection.error?.message
  });
});
app.use((err,req,res,next)=>{
 // Never dump the error object: body-parser errors can carry the original request
 // body, and application requests contain personal, guardian and payment data.
 // Log only non-sensitive diagnostic metadata; do not log headers, body or stack.
 const status=err?.status>=400&&err.status<500?err.status:500;
 const errorType=typeof err?.type==='string'?err.type:'application_error';
 const errorCode=typeof err?.code==='string'?err.code:'';
 console.error('API request failed',{
  method:req.method,
  path:req.path,
  status,
  errorType,
  errorCode
 });
 const raw=String(err?.message||'')+' '+String(err?.details||'')+' '+String(err?.cause?.message||'');
 const networkFailure=/fetch failed|ConnectTimeoutError|UND_ERR_CONNECT_TIMEOUT|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i.test(raw);
 if(networkFailure)return res.status(503).json({error:"We couldn't confirm that action. Please refresh and check its status before trying again.",code:'DATABASE_CONNECTION_UNAVAILABLE',retryable:true});
 if(errorType==='entity.parse.failed'||errorType==='entity.too.large')return res.status(status).json({error:'Invalid or oversized request. Please review your information and try again.'});
 res.status(status).json({error:status===500?'Internal server error':err.message});
});
const port=Number(process.env.PORT||4000);
app.listen(port,()=>console.log('UPEC API listening on '+port));
