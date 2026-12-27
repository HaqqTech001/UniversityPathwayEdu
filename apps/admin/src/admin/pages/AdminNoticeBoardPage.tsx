import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { notifyPortal } from '../../components/PortalToasts';
import { startUpecProcessing } from '../../utils/upecProcessing';
import { Megaphone, Plus, Search, Send, Eye, FileText, X } from 'lucide-react';

type Notice = { id: string; title: string; body: string; audience: 'students'|'everyone'; status: 'draft'|'published'; published_at: string|null; created_at: string };
const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '') + '/api/staff/academic/notices';
function authHeaders(json = false): HeadersInit {
  const token = sessionStorage.getItem('upec_admin_session');
  if (!token) throw new Error('Your Admin session has expired. Please sign in again.');
  return { Authorization: 'Bearer ' + token, ...(json ? { 'Content-Type': 'application/json' } : {}) };
}
async function readError(response: Response) { const data = await response.json().catch(() => ({})); return data.error || data.message || 'Request failed (' + response.status + ').'; }

export default function AdminNoticeBoardPage() {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<'students'|'everyone'>('students');
  const [showForm, setShowForm] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch(API, { headers: authHeaders() });
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json();
      setNotices(Array.isArray(data.notices) ? data.notices : []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load notices.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const refresh=()=>{void load();};window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[load]);
  useEffect(() => { if (!showForm) return; const previousOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !saving) setShowForm(false); }; window.addEventListener('keydown', onKeyDown); return () => { document.body.style.overflow = previousOverflow; window.removeEventListener('keydown', onKeyDown); }; }, [showForm, saving]);

  const filtered = useMemo(() => notices.filter(n => (n.title + ' ' + n.body).toLowerCase().includes(query.toLowerCase())), [notices, query]);
  const save = async (publish: boolean) => {
    if (title.trim().length < 5 || body.trim().length < 10) { setError('Enter a title (at least 5 characters) and announcement content (at least 10 characters).'); return; }
    const processing = startUpecProcessing(publish ? 'Publishing your announcement to the student notice board…' : 'Saving your announcement…');
    setSaving(true); setError('');
    try {
      const response = await fetch(API, { method: 'POST', headers: authHeaders(true), body: JSON.stringify({ title: title.trim(), body: body.trim(), audience }) });
      if (!response.ok) throw new Error(await readError(response));
      const data = await response.json();
      if (publish && data.notice?.id) {
        const published = await fetch(API + '/' + data.notice.id + '/status', { method: 'PATCH', headers: authHeaders(true), body: JSON.stringify({ status: 'published' }) });
        if (!published.ok) throw new Error(await readError(published));
      }
      setTitle(''); setBody(''); setAudience('students'); setShowForm(false); await load();
      notifyPortal('success', publish ? 'Announcement published successfully.' : 'Announcement saved successfully.');
    } catch (e) { const message=e instanceof Error ? e.message : 'Unable to save notice.'; setError(message); notifyPortal('error',message); }
    finally { setSaving(false); processing.end(); }
  };
  const setStatus = async (notice: Notice) => {
    const processing = startUpecProcessing(notice.status === 'published' ? 'Updating your announcement…' : 'Publishing your announcement…');
    setError('');
    try {
      const response = await fetch(API + '/' + notice.id + '/status', { method: 'PATCH', headers: authHeaders(true), body: JSON.stringify({ status: notice.status === 'published' ? 'draft' : 'published' }) });
      if (!response.ok) throw new Error(await readError(response));
      await load();
      notifyPortal('success', notice.status === 'published' ? 'Announcement moved to drafts.' : 'Announcement published successfully.');
    } catch (e) { const message=e instanceof Error ? e.message : 'Unable to update notice.'; setError(message); notifyPortal('error',message); }
    finally { processing.end(); }
  };
  const published = notices.filter(n => n.status === 'published').length;
  const drafts = notices.length - published;

  return <div className="min-w-0 space-y-5">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><h1 className="text-xl font-extrabold text-[#111A43] sm:text-2xl">Notice Board &amp; Announcements</h1><p className="mt-1 text-sm text-slate-500">Create, publish and manage official student announcements.</p></div>
      <div className="flex gap-2"><button type="button" onClick={() => { setError(""); setShowForm(true); }} className="inline-flex items-center gap-2 rounded-xl bg-[#C62839] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#ad2030] focus:outline-none focus:ring-4 focus:ring-rose-100"><Plus size={16}/>Create notice</button></div>
    </header>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm sm:rounded-2xl sm:p-4"><p className="truncate text-[10px] font-semibold leading-tight text-slate-500 sm:text-xs">Total</p><p className="mt-1 text-xl font-black leading-tight text-[#111A43] sm:text-2xl">{notices.length}</p></div>
      <div className="min-w-0 rounded-xl border border-emerald-100 bg-gradient-to-br from-white to-emerald-50/70 p-2.5 shadow-sm sm:rounded-2xl sm:p-4"><p className="truncate text-[10px] font-semibold leading-tight text-slate-500 sm:text-xs">Published</p><p className="mt-1 text-xl font-black leading-tight text-emerald-700 sm:text-2xl">{published}</p></div>
      <div className="min-w-0 rounded-xl border border-amber-100 bg-gradient-to-br from-white to-amber-50/70 p-2.5 shadow-sm sm:rounded-2xl sm:p-4"><p className="truncate text-[10px] font-semibold leading-tight text-slate-500 sm:text-xs">Drafts</p><p className="mt-1 text-xl font-black leading-tight text-amber-700 sm:text-2xl">{drafts}</p></div>
    </div>
    {showForm && createPortal(<div className="fixed inset-0 z-[9999] flex h-[100dvh] items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/70 p-0 backdrop-blur-[3px] sm:items-center sm:p-5" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) setShowForm(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="notice-create-title" className="my-0 flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden rounded-none border border-white/60 bg-white shadow-2xl sm:my-auto sm:max-h-[calc(100dvh-2.5rem)] sm:rounded-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-r from-white to-rose-50/60 px-5 py-4 sm:px-6">
          <div className="flex items-start gap-3"><div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-[#C62839]"><Megaphone size={19}/></div><div><p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#C62839]">Notice board</p><h2 id="notice-create-title" className="mt-1 text-lg font-extrabold text-[#111A43]">Create announcement</h2><p className="mt-1 text-xs text-slate-500">Compose a notice and choose who should receive it.</p></div></div>
          <button type="button" onClick={() => !saving && setShowForm(false)} disabled={saving} aria-label="Close create notice modal" className="rounded-lg p-2 text-slate-400 transition hover:bg-white hover:text-slate-700 disabled:opacity-40"><X size={19}/></button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</div>}
          <label className="grid gap-1.5 text-xs font-bold text-slate-700">Announcement title<input autoFocus maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal outline-none transition focus:border-[#C62839] focus:ring-4 focus:ring-rose-50" placeholder="e.g. Important registration update"/></label>
          <label className="grid gap-1.5 text-xs font-bold text-slate-700">Audience<select value={audience} onChange={e=>setAudience(e.target.value as 'students'|'everyone')} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal outline-none transition focus:border-[#C62839] focus:ring-4 focus:ring-rose-50"><option value="students">Students</option><option value="everyone">Everyone</option></select></label>
          <label className="grid gap-1.5 text-xs font-bold text-slate-700">Announcement content<textarea rows={6} maxLength={6000} value={body} onChange={e=>setBody(e.target.value)} className="resize-y rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-normal leading-6 outline-none transition focus:border-[#C62839] focus:ring-4 focus:ring-rose-50" placeholder="Write the full announcement..."/></label>
          <div className="flex items-center justify-between gap-3 text-[11px] text-slate-400"><span>Keep the message clear and actionable.</span><span>{body.length}/6000</span></div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" onClick={() => setShowForm(false)} disabled={saving} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">Cancel</button>
          <button type="button" disabled={saving} onClick={()=>void save(false)} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#111A43] transition hover:bg-slate-50 disabled:opacity-50">Save draft</button>
          <button type="button" disabled={saving} onClick={()=>void save(true)} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C62839] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#ad2030] disabled:cursor-not-allowed disabled:opacity-50"><Send size={15}/>{saving?'Saving…':'Publish notice'}</button>
        </div>
      </section>
    </div>, document.body)}
    <section className="flex min-h-[calc(100dvh-250px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <div className="shrink-0 flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-bold text-[#111A43]">Live notice records</h2><p className="text-xs text-slate-500">Records are loaded from the UPEC database.</p></div><div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search notices..." className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm sm:w-64"/></div></div>
      {loading ? <div className="min-h-0 flex-1 overflow-auto p-10 text-center text-sm text-slate-500">Loading notices...</div> : filtered.length===0 ? <div className="min-h-0 flex-1 overflow-auto p-10 text-center"><FileText size={28} className="mx-auto text-slate-300"/><p className="mt-2 text-sm font-semibold text-slate-700">No notices found</p><p className="mt-1 text-xs text-slate-500">{notices.length?'Try another search.':'Create the first announcement to get started.'}</p></div> : <div className="min-h-0 flex-1 overflow-auto overscroll-contain"><table className="w-full min-w-[640px] text-left text-sm"><thead className="sticky top-0 z-10 bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Announcement</th><th className="px-4 py-3">Audience</th><th className="px-4 py-3">Created</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead><tbody className="divide-y divide-slate-100">{filtered.map(n=><tr key={n.id}><td className="max-w-md px-4 py-3"><p className="font-semibold text-[#111A43]">{n.title}</p><p className="mt-1 line-clamp-2 text-xs text-slate-500">{n.body}</p></td><td className="px-4 py-3 text-slate-600">{n.audience==='everyone'?'Everyone':'Students'}</td><td className="px-4 py-3 text-slate-500">{new Date(n.created_at).toLocaleDateString()}</td><td className="px-4 py-3"><span className={'rounded-full px-2.5 py-1 text-xs font-bold '+(n.status==='published'?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-700')}>{n.status}</span></td><td className="px-4 py-3"><button onClick={()=>void setStatus(n)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#111A43]"><Eye size={13}/>{n.status==='published'?'Unpublish':'Publish'}</button></td></tr>)}</tbody></table></div>}
    </section>
  </div>;
}
