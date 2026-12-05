import React, { useState } from 'react';
import {Building2,ChartNoAxesCombined,ClipboardList,CreditCard,FileCheck2,Layers3,ReceiptText,WalletCards} from 'lucide-react';
import FinanceSummary from './FinanceSummary';
import BankAccounts from './BankAccounts';
import ProgrammeFees from './ProgrammeFees';
import RegistrationBilling from './RegistrationBilling';
import FeeBilling from './FeeBilling';
import PaymentLedger from './PaymentLedger';
import OnlinePayments from './OnlinePayments';
import RegistrationTransferReceipts from './RegistrationTransferReceipts';

const TABS = [
 {key:'overview',label:'Overview',description:'Revenue, collections and balances',icon:ChartNoAxesCombined},
 {key:'bank',label:'Bank accounts',description:'Institutional collection accounts',icon:Building2},
 {key:'fees',label:'Fee structure',description:'Programme pricing and rates',icon:Layers3},
 {key:'registration',label:'Registration billing',description:'Admission and registration invoices',icon:ReceiptText},
 {key:'transfers',label:'Transfer reviews',description:'Registration transfer evidence',icon:FileCheck2},
 {key:'monthly',label:'Monthly billing',description:'Recurring programme invoices',icon:ClipboardList},
 {key:'ledger',label:'Payment ledger',description:'Recorded and reconciled payments',icon:FileCheck2},
 {key:'online',label:'Online payments',description:'Bachs checkout monitoring',icon:CreditCard},
];

export default function FinanceWorkspace() {
 const [tab,setTab]=useState('overview');
 const active=TABS.find(item=>item.key===tab)||TABS[0];
 return <section className="finance-workspace space-y-5" style={{marginTop:24}} aria-labelledby="finance-workspace-title">
  <header className="rounded-2xl border border-[#dce5f0] bg-white p-5 shadow-sm sm:p-6">
   <div className="flex flex-wrap items-start justify-between gap-4">
    <div><span className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#c62839]">Accounts office</span><h1 id="finance-workspace-title" className="mt-1 text-xl font-black tracking-tight text-[#111A43] sm:text-2xl">Finance &amp; payments</h1><p className="mt-1 max-w-2xl text-sm text-slate-500">Manage fee schedules, invoices, payment verification and institutional collection channels.</p></div>
    <div className="inline-flex items-center gap-2 rounded-xl bg-[#111A43]/[.05] px-3 py-2 text-xs font-bold text-[#111A43]"><WalletCards size={16}/> Finance operations</div>
   </div>
   <nav className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-8" role="tablist" aria-label="Finance sections">
    {TABS.map(item=>{const Icon=item.icon;const selected=tab===item.key;return <button key={item.key} type="button" role="tab" id={`finance-tab-${item.key}`} aria-selected={selected} aria-controls="finance-tabpanel" onClick={()=>setTab(item.key)} className={`flex min-h-[76px] items-start gap-2 rounded-xl border p-3 text-left transition ${selected?'border-[#111A43] bg-[#111A43] text-white shadow-sm':'border-slate-200 bg-[#F7F8FC] text-[#111A43] hover:border-slate-300 hover:bg-white'}`}><Icon size={17} className="mt-0.5 shrink-0"/><span className="min-w-0"><span className="block text-xs font-extrabold">{item.label}</span><span className={`mt-1 hidden text-[10px] leading-4 sm:block ${selected?'text-white/70':'text-slate-500'}`}>{item.description}</span></span></button>})}
   </nav>
  </header>
  <div id="finance-tabpanel" role="tabpanel" aria-labelledby={`finance-tab-${active.key}`} className="min-w-0">
   {tab==='overview'&&<FinanceSummary/>}
   {tab==='bank'&&<BankAccounts/>}
   {tab==='fees'&&<ProgrammeFees/>}
   {tab==='registration'&&<RegistrationBilling/>}
   {tab==='transfers'&&<RegistrationTransferReceipts/>}
   {tab==='monthly'&&<FeeBilling/>}
   {tab==='ledger'&&<PaymentLedger/>}
   {tab==='online'&&<OnlinePayments/>}
  </div>
 </section>;
}
