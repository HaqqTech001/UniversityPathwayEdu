import React from 'react';
import { ShieldCheck, Users, KeyRound, Activity } from 'lucide-react';
import LiveStaffDirectory from '../components/LiveStaffDirectory';

export default function AdminStaffPage() {
 return <div className="min-w-0 space-y-4 sm:space-y-5">
  <header className="flex items-start gap-3">
   <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F0F2FA] text-[#111A43]"><ShieldCheck size={20}/></span>
   <div className="min-w-0"><h1 className="text-xl font-extrabold tracking-tight text-[#111A43] sm:text-2xl">Staff &amp; Role Management</h1><p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 sm:text-sm">Manage staff membership, assign platform roles, control individual permissions and review access changes.</p></div>
  </header>
  <div className="grid grid-cols-3 gap-2 sm:gap-3">
   <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"><Users size={16} className="text-[#111A43]"/><p className="mt-2 text-[10px] font-semibold text-slate-500 sm:text-xs">Staff directory</p><p className="mt-0.5 text-xs font-bold text-slate-800 sm:text-sm">Live accounts</p></div>
   <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"><KeyRound size={16} className="text-[#111A43]"/><p className="mt-2 text-[10px] font-semibold text-slate-500 sm:text-xs">Access control</p><p className="mt-0.5 text-xs font-bold text-slate-800 sm:text-sm">Roles &amp; permissions</p></div>
   <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-3"><Activity size={16} className="text-[#111A43]"/><p className="mt-2 text-[10px] font-semibold text-slate-500 sm:text-xs">Accountability</p><p className="mt-0.5 text-xs font-bold text-slate-800 sm:text-sm">Change history</p></div>
  </div>
  <LiveStaffDirectory/>
 </div>;
}
