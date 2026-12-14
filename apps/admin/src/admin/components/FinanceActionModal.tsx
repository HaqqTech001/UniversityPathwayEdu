import React from 'react';
type Props={open:boolean;title:string;description?:string;confirmLabel?:string;cancelLabel?:string;busy?:boolean;danger?:boolean;onClose:()=>void;onConfirm?:()=>void;children?:React.ReactNode;confirmDisabled?:boolean};
export default function FinanceActionModal({open,title,description,confirmLabel='Continue',cancelLabel='Cancel',busy=false,danger=false,onClose,onConfirm,children,confirmDisabled=false}:Props){
 if(!open)return null;
 return <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
  <section role="dialog" aria-modal="true" aria-labelledby="finance-action-title" className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
   <header className="shrink-0 border-b border-slate-100 px-5 py-4 sm:px-6"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><h2 id="finance-action-title" className="text-base font-extrabold text-[#111A43] sm:text-lg">{title}</h2>{description&&<p className="mt-1 text-sm leading-6 text-slate-500">{description}</p>}</div><button type="button" disabled={busy} onClick={onClose} aria-label="Close dialog" className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">✕</button></div></header>
   <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
   {(onConfirm||cancelLabel)&&<footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-4 sm:flex-row sm:justify-end sm:px-6"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{cancelLabel}</button>{onConfirm&&<button type="button" disabled={busy||confirmDisabled} onClick={onConfirm} className={'rounded-xl px-4 py-2.5 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50 '+(danger?'bg-[#C62839] hover:bg-[#a91f2e]':'bg-[#111A43] hover:bg-[#1b2a66]')}>{busy?'Please wait…':confirmLabel}</button>}</footer>}
  </section>
 </div>;
}
