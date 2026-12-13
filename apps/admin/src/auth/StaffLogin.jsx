import React,{useState} from 'react';
import {staffSignIn} from './api';
import {startUpecProcessing} from '../utils/upecProcessing';
import {notifyPortal} from '../components/PortalToasts';
export default function StaffLogin({onSuccess,logoSrc='/pathway-logos/pathway-header.png'}){
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const [showPassword,setShowPassword]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 React.useEffect(()=>{if(error)notifyPortal('error',error);},[error]);
 const submit=async(event)=>{
  event.preventDefault();if(busy)return;setBusy(true);setError('');
  const processing=startUpecProcessing('Signing you in…');
  try{await staffSignIn(email.trim(),password);const verified=await onSuccess();if(verified===false)setError('Your sign-in could not be verified. Please try again.');else{notifyPortal('success','You are now signed in.');await new Promise(resolve=>window.setTimeout(resolve,650));}}
  catch(err){setError(err instanceof Error?err.message:'Unable to sign in');}
  finally{setBusy(false);processing.end();}
 };
 return <main className="ops-login-screen">
  <div className="ops-login-layout">
   <aside className="ops-login-feature" aria-label="Staff operations overview">
    <div className="ops-login-feature-content">
     <span className="ops-login-overline">ADMIN DESK</span>
     <h1>Manage.<br/>Support.<br/>Empower.</h1>
     <p>Admissions. Students. Programmes. Finance. Support. All in one place.</p>
     <div className="ops-login-feature-grid">
      <div><span aria-hidden="true">♙</span>Student<br/>Management</div>
      <div><span aria-hidden="true">▣</span>Programme<br/>Publishing</div>
      <div><span aria-hidden="true">▤</span>Application<br/>Processing</div>
      <div><span aria-hidden="true">▥</span>Reports &amp;<br/>Analytics</div>
     </div>
    </div>
    <div className="ops-login-feature-footer">UNIVERSITY PATHWAY EDUCATIONAL CONSULT <small>EDUCATION · GUIDANCE · OPPORTUNITY</small></div>
   </aside>
   <section className="ops-login-card" aria-labelledby="ops-login-title">
    <div className="ops-login-logo" aria-label="University Pathway Educational Consult">
     <img
      src={logoSrc}
      alt="University Pathway Educational Consult"
      width="300"
      height="100"
      loading="eager"
      decoding="async"
      onError={(event)=>{const image=event.currentTarget;if(!image.dataset.fallback){image.dataset.fallback='true';image.src='/logo/pathway-footer.png';}else{image.style.display='none';const fallback=image.parentElement?.querySelector('[data-logo-fallback]');if(fallback)fallback.style.display='block';}}}
     />
     <span data-logo-fallback style={{display:'none',fontWeight:900,letterSpacing:'.08em',fontSize:'18px',color:'#111a43',textAlign:'center'}}>UNIVERSITY PATHWAY<br/><small style={{fontSize:'10px',letterSpacing:'.18em'}}>EDUCATIONAL CONSULT</small></span>
    </div>
    <h2 id="ops-login-title">Staff Sign In</h2>
    <p className="ops-login-intro">Access the University Pathway Admin Desk to manage admissions, programmes, students and more.</p>
    <form onSubmit={submit} className="ops-login-form">
     <label htmlFor="ops-login-email">Email address</label><input id="ops-login-email" required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/>
     <label htmlFor="ops-login-password">Password</label>
     <div className="ops-login-password"><input id="ops-login-password" required type={showPassword?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} /><button type="button" aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?'Hide':'Show'}</button></div>

     <button className="ops-login-submit" disabled={busy} type="submit">{busy?'Signing in…':'Sign In →'}</button>
    </form>
    <div className="ops-login-security"><strong>◇ Secure Staff Access</strong><p>For authorised UPEC staff only. Only authorised staff can sign in here.</p></div>
   </section>
  </div>
 </main>;
}
