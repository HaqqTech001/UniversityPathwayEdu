import React, { useState } from 'react';
import { ArrowRight, Check, ChevronRight, Clock3, Copy, Mail, MapPin, MessageSquare, Navigation, Phone, Send } from 'lucide-react';

type Props = { onNavigate: (path: string) => void };
const address='23 Olaiya Street, Sawmill Garage, Ilorin, Kwara State, Nigeria';
const email='unipathway2020@gmail.com';
const phones=['09166664266','09133903600','08088387657'];
const mapsUrl='https://www.google.com/maps/search/?api=1&query=8.467604,4.531080';
const topics=['Admissions & registration','Programme information','Study resources','Academic guidance','Other enquiry'];

export default function ContactPage({ onNavigate }: Props) {
  const [form,setForm]=useState({name:'',email:'',phone:'',topic:topics[0],message:''});
  const [submitting,setSubmitting]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const [copied,setCopied]=useState(false);
  const [copiedEmail,setCopiedEmail]=useState(false);
  const [copiedPhone,setCopiedPhone]=useState('');
  const copyValue=async(value:string,setter:(value:boolean)=>void)=>{try{await navigator.clipboard.writeText(value);setter(true);window.setTimeout(()=>setter(false),1800);}catch{setError('Copy is unavailable in this browser. Select the contact detail and copy it manually.');}};
  const [error,setError]=useState('');
  const copyAddress=async()=>{try{await navigator.clipboard.writeText(address);setCopied(true)}catch{setCopied(false)}};
  const handleSubmit=async(e:React.FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(submitting)return;
    if(form.name.trim().length<2||form.message.trim().length<10||(!form.email.trim()&&!form.phone.trim())){setError('Enter your name, a contact method and a message of at least 10 characters.');return;}
    setError('');setSubmitted(false);setSubmitting(true);
    try{
      const response=await fetch((import.meta.env.VITE_API_URL||'').replace(/\\/$/, '')+'/api/contact/enquiry',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:form.name,email:form.email,phone:form.phone,topic:form.topic,message:form.message})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||'We could not send your enquiry right now.');
      setSubmitted(true);
      setForm({name:'',email:'',phone:'',topic:topics[0],message:''});
    }catch(error){setError(error instanceof Error?error.message:'We could not send your enquiry right now. Please try again.');}
    finally{setSubmitting(false);}
  };
  return <main className="w-full bg-white text-[#111A43]">
    <section className="relative overflow-hidden bg-[#111A43] px-5 py-20 text-white sm:px-8 sm:py-24"><div className="pointer-events-none absolute -right-28 -top-32 h-96 w-96 rounded-full border-[60px] border-white/5"/><div className="relative mx-auto max-w-7xl"><nav aria-label="Breadcrumb" className="mb-7 flex items-center gap-2 text-sm text-white/75"><button type="button" onClick={()=>onNavigate('/')} className="hover:text-white">Home</button><ChevronRight size={15}/><span className="text-[#D5A75B]">Contact</span></nav><span className="text-xs font-extrabold uppercase tracking-[.2em] text-[#D5A75B]">We're here to help</span><h1 className="mt-5 max-w-3xl text-4xl font-extrabold leading-tight sm:text-6xl">Your next academic step starts with a conversation.</h1><p className="mt-6 max-w-2xl text-lg leading-8 text-white/75">Ask about academic preparation, admissions guidance or available programmes. Reach us by phone, email or at our Ilorin office.</p></div></section>
    <section className="relative z-10 mx-auto -mt-8 grid max-w-7xl gap-5 px-5 sm:px-8 md:grid-cols-3" aria-label="Contact details">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-lg"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-[#C62839]"><MapPin/></span><h2 className="mt-5 text-xl font-extrabold">Visit our office</h2><p className="mt-3 text-sm leading-7 text-slate-600">{address}</p><button type="button" onClick={copyAddress} className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#C62839]">{copied?<Check size={16}/>:<Copy size={16}/>} {copied?'Address copied':'Copy address'}</button></div>
      <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-lg"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-[#C62839]"><Phone/></span><h2 className="mt-5 text-xl font-extrabold">Call our team</h2><div className="mt-3 space-y-2">{phones.map(p=><div key={p} className="flex items-center gap-1"><a className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold text-[#111A43] transition-colors hover:bg-[#fff1f2] hover:text-[#C62839]" href={'tel:+234'+p.slice(1)}>{p}</a><button type="button" onClick={()=>{void navigator.clipboard.writeText(p).then(()=>{setCopiedPhone(p);window.setTimeout(()=>setCopiedPhone(''),1800);}).catch(()=>setError('Copy is unavailable in this browser. Select the phone number and copy it manually.'));}} aria-label={'Copy phone number '+p} title="Copy phone number" className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#C62839]">{copiedPhone===p?<Check size={13}/>:<Copy size={13}/>}</button></div>)}</div><p className="mt-4 text-xs text-slate-500">Call to confirm current opening hours before visiting.</p></div>
      <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-lg"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-[#C62839]"><Mail/></span><h2 className="mt-5 text-xl font-extrabold">Send an email</h2><p className="mt-3 text-sm leading-7 text-slate-600">For questions about programmes, applications or academic support.</p><div className="mt-4 flex items-center gap-2"><a className="min-w-0 break-all text-sm font-bold text-[#C62839] underline" href={'mailto:'+email}>{email}</a><button type="button" onClick={()=>void copyValue(email,setCopiedEmail)} aria-label="Copy email address" title="Copy email address" className="inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 p-2 text-[#111A43] transition hover:border-[#C62839] hover:bg-red-50">{copiedEmail?<Check size={15}/>:<Copy size={15}/>}</button></div></div>
    </section>
    <section className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-12">
      <div className="rounded-3xl border border-slate-200 bg-[#F7F8FC] p-6 shadow-sm sm:p-10 lg:col-span-7"><span className="text-xs font-extrabold uppercase tracking-[.2em] text-[#C62839]">Enquiry desk</span><h2 className="mt-3 text-3xl font-extrabold">Tell us how we can help.</h2><p className="mt-4 text-sm leading-7 text-slate-600">Send your enquiry directly to our team. Once you submit, it is delivered securely through our email service.</p>
        <form onSubmit={handleSubmit} className="mt-8 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2"><label className="block text-sm font-bold">Full name <span className="text-[#C62839]">*</span><input required minLength={2} autoComplete="name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#C62839]" placeholder="Your full name"/></label><label className="block text-sm font-bold">Email address<input type="email" autoComplete="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#C62839]" placeholder="you@example.com"/></label></div>
          <div className="grid gap-5 sm:grid-cols-2"><label className="block text-sm font-bold">Phone number<input type="tel" autoComplete="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#C62839]" placeholder="Your phone number"/></label><label className="block text-sm font-bold">Enquiry topic<select value={form.topic} onChange={e=>setForm({...form,topic:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[#C62839]">{topics.map(t=><option key={t} value={t}>{t}</option>)}</select></label></div>
          <label className="block text-sm font-bold">Your message <span className="text-[#C62839]">*</span><textarea required minLength={10} rows={6} value={form.message} onChange={e=>setForm({...form,message:e.target.value})} className="mt-2 w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm leading-7 outline-none focus:ring-2 focus:ring-[#C62839]" placeholder="Share your question or the guidance you need."/></label>
          {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-semibold text-rose-700">{error}</p>}{submitted&&<p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">Your enquiry has been sent successfully. Our team will get back to you.</p>}
          <button type="submit" disabled={submitting} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#C62839] px-7 py-4 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"><Send size={17}/>{submitting?'Sending enquiry…':'Send enquiry'}</button>
        </form>
      </div>
      <aside className="space-y-6 lg:col-span-5"><div className="rounded-3xl bg-[#111A43] p-8 text-white"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#C62839]"><Navigation/></span><h2 className="mt-5 text-2xl font-extrabold">Find us in Ilorin</h2><p className="mt-4 text-sm leading-7 text-white/75">{address}</p><div className="mt-5 overflow-hidden rounded-2xl border border-white/20 bg-white shadow-lg"><iframe title="Google Maps — University Pathway Educational Consult, Ilorin" src="https://www.google.com/maps?q=8.467604,4.531080&z=17&output=embed" loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen className="block h-64 w-full border-0 sm:h-72"/></div><p className="mt-3 text-xs leading-6 text-white/75">Map pin uses the office coordinates. Confirm the exact entrance before visiting.</p><a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-[#111A43] hover:bg-[#F7F8FC]"><Navigation size={16}/> Find address on Google Maps</a></div>
      <div className="rounded-3xl border border-slate-200 bg-white p-8"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-[#C62839]"><MessageSquare/></span><h2 className="mt-5 text-xl font-extrabold">Ready to begin?</h2><p className="mt-3 text-sm leading-7 text-slate-600">Create your student account to access the dashboard and begin your application journey when the student portal is available.</p><button type="button" onClick={()=>onNavigate('/student/register')} className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#111A43] px-6 py-3 text-sm font-bold text-white hover:bg-[#C62839]">Create student account <ArrowRight size={16}/></button></div>
      <div className="rounded-2xl border border-slate-200 bg-[#F7F8FC] p-6"><span className="inline-flex items-center gap-2 text-sm font-bold text-[#111A43]"><Clock3 size={17}/> Visiting the office?</span><p className="mt-2 text-sm leading-7 text-slate-600">Please call ahead to confirm office hours, availability and any documents you may need.</p></div></aside>
    </section>
  </main>;
}
