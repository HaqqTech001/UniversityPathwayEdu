import crypto from 'node:crypto';
import { Router } from 'express';
import { supabaseAdmin as db } from './db.js';
import { sendEmail } from './mail.js';
import { signToken, requireRole } from './security.js';

const router = Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalize = v => String(v || '').trim().toLowerCase();
const hashPassword = password => new Promise((resolve,reject) => crypto.scrypt(password, required('AUTH_PASSWORD_PEPPER'),64,(err,key)=>err?reject(err):resolve(key.toString('hex'))));
const equalHash = (a,b) => {const x=Buffer.from(a,'hex'),y=Buffer.from(b,'hex');return x.length===y.length&&crypto.timingSafeEqual(x,y);};
const hashCode = (id,purpose,code) => crypto.createHmac('sha256', required('OTP_SECRET')).update(id+':'+purpose+':'+code).digest('hex');
const required = key => {if(!process.env[key]||process.env[key].length<32)throw Error(key+' must be at least 32 characters');return process.env[key];};
const respond = (res,status,message) => res.status(status).json({error:message});
const delay = () => new Promise(r=>setTimeout(r,300));
const buckets = new Map();
function throttle(req,res,next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  if (buckets.size > 10000) for (const [ip,b] of buckets) if (b.until <= now) buckets.delete(ip);
  const bucket = buckets.get(key);
  if (!bucket || bucket.until <= now) { buckets.set(key,{count:1,until:now+60000}); return next(); }
  if (++bucket.count > 20) {const retryAfterSeconds=Math.max(1,Math.ceil((bucket.until-now)/1000));res.set('Retry-After',String(retryAfterSeconds));return res.status(429).json({error:'Too many requests. Try again shortly.',retryAfterSeconds});}
  next();
}
router.use(throttle);
const studentIdPattern = /^UP\/\d{4}\/\d{3,}$/i;

async function assignStudentId(accountId, regDate = new Date()) {
  const year = regDate.getFullYear();
  // Authoritative PostgreSQL atomic assignment only (no unsafe JavaScript calculation)
  const { data, error } = await db.rpc('upec_assign_student_id', {
    p_account_id: accountId,
    p_year: year,
  });
  if (error || !data) {
    const err = new Error(error?.message || 'Database atomic Student ID generation failed');
    err.code = error?.code || 'STUDENT_ID_GENERATION_FAILED';
    err.status = 503;
    throw err;
  }
  return data;
}

async function issueCode(account, purpose) {
  const { data: last, error: readError } = await db.from('local_auth_challenges').select('created_at').eq('account_id', account.id).eq('purpose', purpose).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (readError) throw readError;
  if (last && Date.now() - new Date(last.created_at).getTime() < 60000) throw Object.assign(Error('Wait before requesting another code'), { status: 429, retryAfterSeconds: Math.max(1, Math.ceil((60000 - (Date.now() - new Date(last.created_at).getTime())) / 1000)) });
  const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
  const { data: challenge, error } = await db.from('local_auth_challenges')
    .insert({ account_id: account.id, purpose, token_hash: hashCode(account.id, purpose, code), expires_at: new Date(Date.now() + 10 * 60000).toISOString() })
    .select('id')
    .single();
  if (error) throw error;

  const studentId = account.student_id || account.studentId || '';
  const studentIdHtml = (purpose === 'signup' && studentId) ? `
    <div style="margin:20px 0;padding:18px 20px;background:#f0f4ff;border:1px solid #c9d8ff;border-radius:10px">
      <div style="font-size:11px;font-weight:bold;letter-spacing:1px;color:#123578;text-transform:uppercase">Official Student ID</div>
      <div style="font-size:26px;font-weight:bold;color:#111A43;letter-spacing:2px;margin:6px 0;font-family:monospace">${studentId}</div>
      <p style="font-size:12px;color:#3b4a6b;margin:0">Keep this Student ID safe. You can use either this Student ID (${studentId}) or your registered email address to sign in to your student portal.</p>
    </div>` : '';

  const studentIdText = (purpose === 'signup' && studentId) ? `\n\nYour official Student ID is: ${studentId}\nYou can use this Student ID or your email address to sign in to your student portal.\n` : '';

  try {
    await sendEmail({
    sender: 'noreply',
    to: account.email,
    subject: purpose === 'signup' ? `Your verification code & Student ID (${studentId || 'UPEC'}) — University Pathway` : 'Password recovery — University Pathway Educational Consult',
    text: `${purpose === 'signup' ? 'Verify your email address' : 'Reset your University Pathway account password'} using this security code: ${code}. It expires in 10 minutes. Never share it.${studentIdText}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:32px;background:#fff;color:#15203b"><div style="font-size:13px;font-weight:bold;letter-spacing:2px;color:#9d1c36">UNIVERSITY PATHWAY EDUCATIONAL CONSULT</div><h1 style="font-size:25px;margin-top:20px">${purpose === 'signup' ? 'Welcome & Verify Your Email' : 'Reset Your Password'}</h1>${studentIdHtml}<p>${purpose === 'signup' ? 'Enter this verification code in your student portal to confirm your email address and activate your account:' : 'Enter this recovery code in your student portal to choose a new password:'}</p><div style="font-size:36px;font-weight:bold;letter-spacing:9px;padding:18px;background:#f4f6fa;text-align:center;color:#111A43;border-radius:8px">${code}</div><p style="margin-top:16px">This code expires in 10 minutes. Never share it with anyone.</p><p style="font-size:12px;color:#697586;margin-top:24px;border-top:1px solid #eee;padding-top:16px">University Pathway Educational Consult · Automated security email</p></div>`,
  });
  } catch (deliveryError) {
    // Do not leave an unusable OTP active when the provider rejects delivery.
    const { error: invalidateError } = await db.from('local_auth_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('id', challenge.id)
      .is('consumed_at', null);
    if (invalidateError) console.error('Could not invalidate undelivered email challenge:', invalidateError.code || 'database_error');
    throw deliveryError;
  }
}
async function sendWelcomeEmail(account) {
  const { data: profile, error } = await db.from('local_accounts')
    .select('full_name').eq('id', account.id).maybeSingle();
  if (error) throw error;
  const firstName = String(profile?.full_name || 'there').trim().split(/\s+/)[0] || 'there';
  const safeName = firstName.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  await sendEmail({
    sender: 'noreply',
    to: account.email,
    subject: 'Welcome to University Pathway Educational Consult',
    text: `Hello ${firstName},\n\nYour email address has been verified and your University Pathway student account is now active.\n\nYour next step is to sign in, complete your student profile, and then proceed with your programme registration.\n\nWelcome aboard,\nUniversity Pathway Educational Consult`,
    html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:32px;background:#fff;color:#15203b"><div style="font-size:13px;font-weight:bold;letter-spacing:2px;color:#9d1c36">UNIVERSITY PATHWAY EDUCATIONAL CONSULT</div><h1 style="font-size:25px;margin-top:20px;color:#111A43">Welcome, ${safeName}!</h1><p>Your email address has been verified and your student account is now active.</p><p>Your next step is to sign in and complete your student profile. You can then proceed with your programme registration.</p><p style="margin-top:28px">We look forward to supporting your academic journey.</p><p style="font-size:12px;color:#697586;margin-top:24px;border-top:1px solid #eee;padding-top:16px">University Pathway Educational Consult</p></div>`
  });
}
async function verifyCode(account,purpose,code) {
  const {data:challenge,error}=await db.from('local_auth_challenges').select('*').eq('account_id',account.id).eq('purpose',purpose).is('consumed_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle();
  if(error)throw error;
  if(!challenge || challenge.attempts>=5 || new Date(challenge.expires_at).getTime()<Date.now())return false;
  const {data:updated,error:updateError}=await db.from('local_auth_challenges').update({attempts:challenge.attempts+1}).eq('id',challenge.id).eq('attempts',challenge.attempts).is('consumed_at',null).select('id').maybeSingle();
  if(updateError)throw updateError;
  if(!updated)return false;
  if(!equalHash(challenge.token_hash,hashCode(account.id,purpose,code)))return false;
  // Consume with a compare-and-set and require the row to be returned.
  // A second concurrent request with the same valid OTP must not also succeed.
  const {data:consumed,error:consumeError}=await db.from('local_auth_challenges')
    .update({consumed_at:new Date().toISOString()})
    .eq('id',challenge.id)
    .is('consumed_at',null)
    .select('id')
    .maybeSingle();
  if(consumeError)throw consumeError;
  return !!consumed;
}
const wrap = fn => (req,res,next)=>Promise.resolve(fn(req,res)).catch(err=>{
  if(err?.status===429){const retryAfterSeconds=Math.max(1,Number(err.retryAfterSeconds)||60);res.set('Retry-After',String(retryAfterSeconds));return res.status(429).json({error:err.message||'Please wait before requesting another code.',retryAfterSeconds});}
  next(err);
});
router.post('/register',wrap(async(req,res)=>{
  const {fullName,phone,password}=req.body||{},email=normalize(req.body?.email);
  if(!emailPattern.test(email))return respond(res,400,'Enter a valid email address.');
  if(String(fullName||'').trim().length<2)return respond(res,400,'Enter your full name.');
  if(String(phone||'').trim().length<5)return respond(res,400,'Enter a valid phone number.');
  if(typeof password!=='string'||password.length<10||password.length>128)return respond(res,400,'Password must have at least 10 characters.');
  
  const password_hash = await hashPassword(password);
  let accountId = null;
  let studentId = null;

  // 1. Try PostgreSQL transactional registration RPC first
  let rpcSuccess = false;
  try {
    const { data: txData, error: txError } = await db.rpc('upec_register_student_account', {
      p_email: email,
      p_full_name: fullName.trim(),
      p_phone: phone.trim(),
      p_password_hash: password_hash,
      p_year: new Date().getFullYear(),
    });
    if (!txError && txData?.student_id) {
      accountId = txData.id;
      studentId = txData.student_id;
      rpcSuccess = true;
    } else if (txError && txError.message?.includes('EMAIL_REGISTERED')) {
      return respond(res, 409, 'Email already registered');
    }
  } catch (_) {}

  // 2. Safe resilient path if transactional RPC is not yet loaded
  if (!rpcSuccess) {
    const { data: existing, error: findError } = await db.from('local_accounts').select('id,email,verified_at,student_id').eq('email', email).maybeSingle();
    if (findError) throw findError;

    if (existing) {
      if (existing.verified_at) return respond(res, 409, 'Email already registered');
      // Never let an unauthenticated registration retry replace the password or
      // personal details of an existing pending account. The mailbox owner must
      // complete OTP verification first; password recovery remains available later.
      accountId = existing.id;
      if (existing.student_id) studentId = existing.student_id;
    } else {
      const { data: created, error: insertError } = await db.from('local_accounts').insert({
        email,
        full_name: fullName.trim(),
        phone: phone.trim(),
        password_hash,
      }).select('id,email').single();
      if (insertError) {
        if (insertError.code === '23505') return respond(res, 409, 'Email already registered');
        throw insertError;
      }
      accountId = created.id;
    }

    // Call authoritative PostgreSQL atomic generation
    try {
      studentId = await assignStudentId(accountId);
    } catch (genError) {
      console.error('Authoritative Student ID allocation failed:', genError.message);
      // FAIL SAFELY: Never return fabricated ID, never send email claiming ID exists, return 503 retryable
      return res.status(503).json({
        error: 'Student ID allocation service is temporarily unavailable. Your registration details have been securely recorded; please retry registration shortly.',
        retryable: true,
      });
    }
  }

  // Only dispatch verification email after Student ID is authoritatively persisted
  try {
    await issueCode({ id: accountId, email, student_id: studentId }, 'signup');
  } catch (err) {
    if (err?.status === 429) {
      return res.status(200).json({
        message: 'A verification code was recently requested. Check your inbox before requesting another.',
        studentId,
        resendAfterSeconds: Math.max(1, Number(err.retryAfterSeconds) || 60),
      });
    }
    console.error('Registration email delivery failed', err?.code || err?.message || 'delivery_error');
    return res.status(202).json({
      message: 'Account created. Verification email could not be delivered yet; please request another code from the verification screen.',
      studentId,
      emailPending: true,
      resendAfterSeconds: 60,
    });
  }

  res.status(201).json({ message: 'Verification code sent', studentId, resendAfterSeconds: 60 });
}));
router.post('/resend',wrap(async(req,res)=>{
  const rawIdentifier=String(req.body?.email||req.body?.identifier||'').trim();
  const purpose=req.body?.purpose==='recovery'?'recovery':'signup';
  let account = null;
  if (studentIdPattern.test(rawIdentifier)) {
    const {data, error} = await db.from('local_accounts').select('id,email,verified_at,student_id').ilike('student_id', rawIdentifier.toUpperCase()).maybeSingle();
    if (error && error.code !== '42703') throw error;
    account = data;
  } else {
    const email = normalize(rawIdentifier);
    if(!emailPattern.test(email))return respond(res,400,'Invalid email or Student ID');
    const {data,error}=await db.from('local_accounts').select('id,email,verified_at,student_id').eq('email',email).maybeSingle();
    if(error)throw error;
    account = data;
  }
  if(account && (purpose==='recovery'||!account.verified_at))await issueCode(account,purpose);
  res.json({message:'If eligible, a code has been sent'});
}));
router.post('/verify',wrap(async(req,res)=>{
  const email=normalize(req.body?.email),code=String(req.body?.code||''),purpose=req.body?.purpose;
  if(!emailPattern.test(email)||!/^\d{6}$/.test(code)||purpose!=='signup')return respond(res,400,'Invalid verification request');
  const {data:account,error}=await db.from('local_accounts').select('id,email,verified_at,student_id').eq('email',email).maybeSingle();
  if(error)throw error;
  if(!account||!(await verifyCode(account,'signup',code)))return respond(res,400,'Invalid or expired code');
  
  let studentId = account.student_id;
  if (!studentId) {
    try { studentId = await assignStudentId(account.id); } catch (_) {}
  }
  
  const {error:saveError}=await db.from('local_accounts').update({verified_at:new Date().toISOString()}).eq('id',account.id);
  if(saveError)throw saveError;

  // Verification is already committed; welcome delivery is best-effort and must not
  // turn a successful verification into a failed response or send on every login.
  try { await sendWelcomeEmail(account); }
  catch(welcomeError) {
    console.error('Welcome email delivery failed after successful verification:',welcomeError?.code||'delivery_error');
  }
  res.json({message:'Email verified', studentId: studentId || null});
}));
router.post('/login',wrap(async(req,res)=>{
  const rawIdentifier=String(req.body?.identifier||req.body?.email||'').trim();
  const password=req.body?.password;
  if(!rawIdentifier||typeof password!=='string')return respond(res,400,'Enter your email address or Student ID, and your password.');

  let account = null;
  const isStudentId = studentIdPattern.test(rawIdentifier);

  if (isStudentId) {
    const upperId = rawIdentifier.toUpperCase();
    let {data, error} = await db.from('local_accounts').select('*').ilike('student_id', upperId).maybeSingle();
    if (error && error.code !== '42703') throw error;
    account = data;

    if (!account) {
      const { data: identRow, error: identErr } = await db.from('student_identifiers').select('account_id').ilike('student_id', upperId).maybeSingle();
      if (identErr && identErr.code !== '42P01') throw identErr;
      if (identRow?.account_id) {
        const { data: accData, error: accErr } = await db.from('local_accounts').select('*').eq('id', identRow.account_id).maybeSingle();
        if (accErr) throw accErr;
        account = accData;
      }
    }
  } else {
    const email=normalize(rawIdentifier);
    if(!emailPattern.test(email))return respond(res,400,'Enter a valid email address or Student ID in UP/YYYY/SERIAL format.');
    const {data,error}=await db.from('local_accounts').select('*').eq('email',email).maybeSingle();
    if(error)throw error;
    account = data;
  }

  const candidate=await hashPassword(password);
  // Constant-time check to prevent timing and enumeration attacks
  const passwordsMatch = account ? equalHash(account.password_hash, candidate) : false;

  if(!account || !passwordsMatch){
    await delay();
    return respond(res,401,'Incorrect email/Student ID or password.');
  }
  if(!account.verified_at){
    const {data:lastChallenge,error:lastChallengeError}=await db.from('local_auth_challenges')
      .select('created_at').eq('account_id',account.id).eq('purpose','signup')
      .order('created_at',{ascending:false}).limit(1).maybeSingle();
    if(lastChallengeError)throw lastChallengeError;
    const createdAt=lastChallenge?.created_at?new Date(lastChallenge.created_at).getTime():0;
    const retryAfterSeconds=createdAt
      ? Math.max(0,Math.ceil((60000-(Date.now()-createdAt))/1000))
      : 0;
    return res.status(403).json({
      error:'Your email address has not been verified yet.',
      code:'EMAIL_NOT_VERIFIED',
      email:account.email,
      retryAfterSeconds
    });
  }

  let studentId = account.student_id;
  if (!studentId) {
    try { studentId = await assignStudentId(account.id, new Date(account.created_at || Date.now())); } catch (_) {}
  }

  res.json({
    token:signToken({sub:account.id,role:'student'},7*24*60*60),
    user:{
      id:account.id,
      studentId:studentId || null,
      email:account.email,
      fullName:account.full_name,
      phone:account.phone,
      isEmailVerified:true
    }
  });
}));
router.post('/resolve-identifier',wrap(async(req,res)=>{
  const identifier=String(req.body?.identifier||'').trim();
  const password=req.body?.password;
  if(!identifier)return respond(res,400,'Identifier is required.');

  if(typeof password==='string'){
    let account = null;
    if(studentIdPattern.test(identifier)){
      const upperId = identifier.toUpperCase();
      const {data, error} = await db.from('local_accounts').select('id,email,password_hash').ilike('student_id',upperId).maybeSingle();
      if(error && error.code !== '42703') throw error;
      account = data;
    } else {
      const email = normalize(identifier);
      const {data, error} = await db.from('local_accounts').select('id,email,password_hash').eq('email',email).maybeSingle();
      if(error) throw error;
      account = data;
    }
    const candidate=await hashPassword(password);
    const valid = account && equalHash(account.password_hash, candidate);
    if(!valid){
      await delay();
      return respond(res,401,'Invalid login credentials.');
    }
    return res.json({resolved:true, email:account.email});
  }

  // Without password: check format only without disclosing account existence
  if(studentIdPattern.test(identifier)){
    return res.json({validFormat:true, type:'student_id'});
  }
  if(emailPattern.test(normalize(identifier))){
    return res.json({validFormat:true, type:'email'});
  }
  return respond(res,400,'Format must be a valid email or Student ID (UP/YYYY/SERIAL).');
}));
router.post('/recover',wrap(async(req,res)=>{
  const rawIdentifier=String(req.body?.email||req.body?.identifier||'').trim();
  if(!rawIdentifier) return respond(res,400,'Enter your email address or Student ID.');
  let account = null;

  if(studentIdPattern.test(rawIdentifier)){
    const {data, error} = await db.from('local_accounts').select('id,email,student_id').ilike('student_id', rawIdentifier.toUpperCase()).maybeSingle();
    if(error && error.code !== '42703') throw error;
    account = data;
    if(!account){
      const {data:identRow, error:identErr} = await db.from('student_identifiers').select('account_id').ilike('student_id', rawIdentifier.toUpperCase()).maybeSingle();
      if(identErr && identErr.code !== '42P01') throw identErr;
      if(identRow?.account_id){
        const {data:accData, error:accErr} = await db.from('local_accounts').select('id,email,student_id').eq('id', identRow.account_id).maybeSingle();
        if(accErr) throw accErr;
        account = accData;
      }
    }
  } else {
    const email=normalize(rawIdentifier);
    if(!emailPattern.test(email))return respond(res,400,'Invalid email or Student ID');
    const {data,error}=await db.from('local_accounts').select('id,email,student_id').eq('email',email).maybeSingle();
    if(error)throw error;
    account = data;
  }
  // Always sends recovery code to account.email (registered email)
  if(account)await issueCode(account,'recovery');
  res.json({message:'If the account exists, a recovery code has been sent'});
}));
router.post('/reset',wrap(async(req,res)=>{
  const email=normalize(req.body?.email),code=String(req.body?.code||''),password=req.body?.password;
  if(!emailPattern.test(email)||!/^\d{6}$/.test(code)||typeof password!=='string'||password.length<10||password.length>128)return respond(res,400,'Invalid recovery request');
  const {data:account,error}=await db.from('local_accounts').select('id,email').eq('email',email).maybeSingle();
  if(error)throw error;
  if(!account||!(await verifyCode(account,'recovery',code)))return respond(res,400,'Invalid or expired code');
  const {error:saveError}=await db.from('local_accounts').update({password_hash:await hashPassword(password)}).eq('id',account.id);
  if(saveError)throw saveError;
  res.json({message:'Password updated'});
}));

router.post('/google',wrap(async(req,res)=>{
  const credential=String(req.body?.credential||'').trim();
  const clientId=process.env.GOOGLE_CLIENT_ID;
  if(!clientId)return respond(res,503,'Google sign-in is not configured yet.');
  if(!credential||credential.length>10000)return respond(res,400,'Google sign-in could not be verified.');

  let verification;
  try {
    verification=await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(credential),{
      headers:{Accept:'application/json'},
      signal:AbortSignal.timeout(10000)
    });
  } catch (error) {
    if(error?.name==='TimeoutError'||error?.name==='AbortError')return respond(res,503,'Google sign-in is taking too long. Please try again.');
    return respond(res,503,'Google sign-in is temporarily unavailable. Please try again.');
  }
  if(!verification.ok)return respond(res,401,'Google sign-in could not be verified. Please try again.');
  let identity;
  try { identity=await verification.json(); }
  catch { return respond(res,401,'Google sign-in could not be verified. Please try again.'); }
  const issuerOk=['accounts.google.com','https://accounts.google.com'].includes(identity.iss);
  const expiry=Number(identity.exp||0);
  const email=normalize(identity.email);
  const verified=identity.email_verified===true||identity.email_verified==='true';
  if(identity.aud!==clientId||!issuerOk||!identity.sub||!emailPattern.test(email)||!verified||expiry*1000<=Date.now()){
    return respond(res,401,'Google could not verify this account. Please use a verified Google email address.');
  }

  let shouldSendWelcome = false;
  let {data:account,error:lookupError}=await db.from('local_accounts')
    .select('id,email,full_name,phone,verified_at,student_id,google_sub')
    .eq('google_sub',identity.sub).maybeSingle();
  if(lookupError)throw lookupError;

  if(!account){
    const {data:emailAccount,error:emailError}=await db.from('local_accounts')
      .select('id,email,full_name,phone,verified_at,student_id,google_sub')
      .eq('email',email).maybeSingle();
    if(emailError)throw emailError;
    if(emailAccount){
      if(emailAccount.google_sub&&emailAccount.google_sub!==identity.sub){
        return respond(res,409,'This email is already linked to another Google account. Sign in using your existing method.');
      }
      shouldSendWelcome = !emailAccount.verified_at;
      const {data:linked,error:linkError}=await db.from('local_accounts').update({
        google_sub:identity.sub,
        verified_at:emailAccount.verified_at||new Date().toISOString(),
        full_name:emailAccount.full_name||String(identity.name||email.split('@')[0]).trim(),
        updated_at:new Date().toISOString()
      }).eq('id',emailAccount.id)
        .select('id,email,full_name,phone,verified_at,student_id,google_sub').single();
      if(linkError)throw linkError;
      account=linked;
    }else{
      shouldSendWelcome = true;
      const randomPassword=crypto.randomBytes(48).toString('hex');
      const {data:created,error:createError}=await db.from('local_accounts').insert({
        email,
        full_name:String(identity.name||email.split('@')[0]).trim().slice(0,160),
        phone:'',
        password_hash:await hashPassword(randomPassword),
        verified_at:new Date().toISOString(),
        google_sub:identity.sub
      }).select('id,email,full_name,phone,verified_at,student_id,google_sub').single();
      if(createError){
        if(createError.code==='23505')return respond(res,409,'This Google account is already registered. Please try signing in again.');
        throw createError;
      }
      account=created;
    }
  }

  if(!account.verified_at){
    shouldSendWelcome = true;
    const {data:verifiedAccount,error:verifyError}=await db.from('local_accounts').update({verified_at:new Date().toISOString(),updated_at:new Date().toISOString()})
      .eq('id',account.id).select('id,email,full_name,phone,verified_at,student_id,google_sub').single();
    if(verifyError)throw verifyError;
    account=verifiedAccount;
  }
  let studentId=account.student_id;
  if(!studentId)studentId=await assignStudentId(account.id,new Date());
  if(shouldSendWelcome){
    try { await sendWelcomeEmail(account); }
    catch(welcomeError) {
      console.error('Google account welcome email delivery failed:',welcomeError?.code||'delivery_error');
    }
  }
  res.json({
    token:signToken({sub:account.id,role:'student'},7*24*60*60),
    user:{id:account.id,studentId:studentId||null,email:account.email,fullName:account.full_name,phone:account.phone||'',isEmailVerified:true}
  });
}));

router.get('/me',requireRole('student'),wrap(async(req,res)=>{
  let {data,error}=await db.from('local_accounts').select('id,email,full_name,phone,verified_at,student_id').eq('id',req.actor.sub).single();
  if(error && error.code==='42703'){
    const fallback=await db.from('local_accounts').select('id,email,full_name,phone,verified_at').eq('id',req.actor.sub).single();
    data=fallback.data;
    error=fallback.error;
  }
  if(error||!data)return respond(res,401,'Unauthorized');
  res.json({user:{id:data.id,studentId:data.student_id||null,email:data.email,fullName:data.full_name,phone:data.phone,isEmailVerified:!!data.verified_at}});
}));
export { assignStudentId, studentIdPattern };
export default router;
