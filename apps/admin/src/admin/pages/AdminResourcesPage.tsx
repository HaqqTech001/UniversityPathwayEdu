import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  BookOpen, FileText, Video, Globe, ClipboardList, Search, Plus, Upload,
  Eye, RefreshCw, X, CheckCircle2, AlertCircle, Loader2, Filter, Download, ExternalLink, FileDown,
} from 'lucide-react';

type ResourceType = 'document' | 'video' | 'website' | 'exercise';
type ResourceStatus = 'draft' | 'published';
type Resource = {
  id: string;
  subject_id: string;
  author_account_id: string;
  title: string;
  description: string;
  resource_url: string | null;
  storage_path: string | null;
  resource_type: ResourceType;
  status: ResourceStatus;
  created_at: string;
};
type Subject = { id: string; programme_id: string; name: string; code: string | null; active: boolean };
type Programme = { id: string; name: string; code: string; active: boolean };
type Catalogue = { subjects?: Subject[]; programmes?: Programme[] };
type ResourceForm = {
  subjectId: string;
  title: string;
  description: string;
  resourceType: 'video' | 'website' | 'exercise';
  resourceUrl: string;
};

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const API_ROOT = '/api/staff/academic';
const FILE_LIMIT = 8 * 1024 * 1024;
const FILE_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
].join(',');

function authHeaders(): HeadersInit {
  const token = sessionStorage.getItem('upec_admin_session');
  if (!token) throw new Error('Your staff session has expired. Please sign in again.');
  return { Authorization: 'Bearer ' + token };
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(authHeaders());
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(API_BASE + API_ROOT + path, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The resource request could not be completed.');
  return data as T;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' }).format(date);
}
function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value < 1024 * 1024) return (value / 1024).toFixed(0) + ' KB';
  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-[#111A43] sm:text-2xl">Learning Resources</h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">A central library for study documents, lessons and practice materials.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => void load(true)} disabled={refreshing} aria-label="Refresh resources" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} /></button>
          <button type="button" onClick={() => { setError(''); setUploadOpen(true); }} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#C62839] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#ad2030]"><Plus size={15} /> Upload resource</button>
        </div>
      </header>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertCircle size={17} className="mt-0.5 shrink-0" /><span>{error}</span></div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      <section aria-label="Resource metrics" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: 'All resources', value: resources.length, icon: <BookOpen size={17} />, color: 'text-[#111A43]', bg: 'bg-[#111A43]/[0.07]' },
          { label: 'Published', value: publishedCount, icon: <CheckCircle2 size={17} />, color: 'text-emerald-700', bg: 'bg-emerald-50' },
          { label: 'Drafts', value: draftCount, icon: <FileText size={17} />, color: 'text-amber-700', bg: 'bg-amber-50' },
          { label: 'External links', value: linkCount, icon: <Globe size={17} />, color: 'text-blue-700', bg: 'bg-blue-50' },
        ].map((item) => (
          <article key={item.label} className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm sm:p-4">
            <span className={'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ' + item.bg + ' ' + item.color}>{item.icon}</span>
            <div className="min-w-0"><p className="text-2xl font-black leading-none tabular-nums text-[#111A43]">{item.value}</p><p className="mt-1 truncate text-[11px] font-semibold text-slate-500">{item.label}</p></div>
          </article>
        ))}
      </section>

      <section className="flex items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a document, lesson or subject…" className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm text-slate-700 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-[#111A43] focus:ring-2 focus:ring-[#111A43]/10" />
        </label>
        <button type="button" onClick={() => setFilterOpen(true)} className="relative inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-[#111A43] shadow-sm hover:bg-slate-50">
          <Filter size={16} /> <span className="hidden sm:inline">Filters</span>
          {(programmeFilter !== 'all' || subjectFilter !== 'all' || typeFilter !== 'all' || statusFilter !== 'all') && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#C62839]" />}
        </button>
      </section>

      <section className="space-y-3">
        <div className="flex items-end justify-between gap-3">
          <div><h2 className="text-sm font-extrabold text-[#111A43]">Resource library</h2><p className="mt-0.5 text-[11px] text-slate-500">{filtered.length} matching resources</p></div>
          <span className="text-[11px] text-slate-400">{refreshing ? 'Updating…' : 'Select a card to view details'}</span>
        </div>
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{[1,2,3,4,5,6,7,8].map(n => <div key={n} className="h-56 animate-pulse rounded-2xl bg-slate-200/70" />)}</div>
        ) : pageItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-14 text-center">
            <BookOpen size={30} className="mx-auto text-slate-300" />
            <h3 className="mt-3 text-sm font-bold text-slate-700">{resources.length ? 'No resources match your search' : 'Your resource library is empty'}</h3>
            <p className="mt-1 text-xs text-slate-500">{resources.length ? 'Try another search or adjust your filters.' : 'Upload your first study document or add a learning link.'}</p>
            {resources.length ? <button type="button" onClick={() => { setQuery(''); setProgrammeFilter('all'); setSubjectFilter('all'); setTypeFilter('all'); setStatusFilter('all'); }} className="mt-3 text-xs font-bold text-[#C62839]">Clear search and filters</button> : <button type="button" onClick={() => setUploadOpen(true)} className="mt-3 rounded-lg bg-[#C62839] px-4 py-2 text-xs font-bold text-white">Upload resource</button>}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {pageItems.map((resource) => {
              const subject = subjectMap.get(resource.subject_id);
              const programme = getProgramme(resource);
              const isDoc = resource.resource_type === 'document';
              const ext = resource.storage_path?.split('/').pop()?.split('.').pop()?.toUpperCase() || 'FILE';
              return (
                <button key={resource.id} type="button" onClick={() => setSelectedId(resource.id)} className="group min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#111A43]/30 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#111A43]/20">
                  <div className={'relative flex h-36 items-center justify-center overflow-hidden p-4 ' + (isDoc ? 'bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200' : resource.resource_type === 'video' ? 'bg-gradient-to-br from-[#111A43] to-[#27396f]' : resource.resource_type === 'exercise' ? 'bg-gradient-to-br from-amber-50 to-orange-100' : 'bg-gradient-to-br from-sky-50 to-blue-100')}>
                    {isDoc ? (
                      <div className="relative h-[108px] w-[82px] rotate-[-2deg] rounded-md border border-slate-200 bg-white p-2.5 shadow-[0_8px_18px_rgba(15,23,42,0.16)] transition group-hover:rotate-0">
                        <div className="mb-2 flex items-center justify-between"><span className="h-1.5 w-8 rounded bg-[#C62839]/80" /><span className="text-[6px] font-black text-slate-400">{ext}</span></div>
                        <div className="space-y-1.5"><span className="block h-1 w-full rounded bg-slate-200" /><span className="block h-1 w-4/5 rounded bg-slate-200" /><span className="block h-1 w-full rounded bg-slate-200" /><span className="block h-1 w-3/4 rounded bg-slate-200" /></div>
                        <div className="mt-3 space-y-1"><span className="block h-1 w-full rounded bg-slate-100" /><span className="block h-1 w-full rounded bg-slate-100" /><span className="block h-1 w-2/3 rounded bg-slate-100" /></div>
                        <span className="absolute bottom-2 right-2 rounded bg-[#111A43]/[0.07] px-1 py-0.5 text-[6px] font-bold text-[#111A43]">{ext}</span>
                      </div>
                    ) : <span className={'flex h-16 w-16 items-center justify-center rounded-2xl bg-white/80 shadow-sm ' + (resource.resource_type === 'video' ? 'text-[#C62839]' : 'text-[#111A43]')}>{React.cloneElement(typeIcon(resource.resource_type), { size: 30 })}</span>}
                    <span className={'absolute left-3 top-3 rounded-md px-2 py-1 text-[9px] font-extrabold uppercase tracking-wide ' + (resource.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800')}>{resource.status}</span>
                    <span className="absolute bottom-3 right-3 rounded-md bg-white/90 px-2 py-1 text-[9px] font-bold text-slate-600">{typeLabel(resource.resource_type)}</span>
                  </div>
                  <div className="space-y-2 p-3.5">
                    <h3 className="line-clamp-2 min-h-[2.5rem] break-words text-xs font-extrabold leading-5 text-[#111A43] group-hover:text-[#C62839]">{resource.title}</h3>
                    <p className="line-clamp-2 min-h-[2rem] text-[10px] leading-4 text-slate-500">{resource.description || 'No summary provided.'}</p>
                    <div className="border-t border-slate-100 pt-2">
                      <p className="truncate text-[10px] font-bold text-slate-600">{subject?.name || 'Subject unavailable'}</p>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[9px] text-slate-400"><span className="truncate">{programme?.name || 'Programme'}</span><span className="shrink-0">{formatDate(resource.created_at)}</span></div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
        {!loading && filtered.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-[11px] text-slate-500">
          <span>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of {filtered.length}</span>
          <div className="flex items-center gap-2"><select aria-label="Cards per page" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5"><option value={15}>15 / page</option><option value={30}>30 / page</option><option value={50}>50 / page</option></select><button type="button" disabled={page <= 1} onClick={() => setPage(v => Math.max(1,v-1))} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Previous</button><span>Page {page}/{pageCount}</span><button type="button" disabled={page >= pageCount} onClick={() => setPage(v => Math.min(pageCount,v+1))} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Next</button></div>
        </div>}
        {hasMoreResources && <div className="flex justify-center"><button type="button" onClick={() => void loadMoreResources()} disabled={loadingMoreResources} className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-[#111A43] disabled:opacity-50">{loadingMoreResources ? 'Loading…' : 'Load more resources'}</button></div>}
      </section>

      {filterOpen && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/50 p-3 sm:p-5" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFilterOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="resource-filter-title" className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 id="resource-filter-title" className="text-sm font-extrabold text-[#111A43]">Filter resources</h2><p className="mt-0.5 text-[11px] text-slate-500">Choose the library entries you want to see.</p></div><button type="button" onClick={() => setFilterOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={17} /></button></div>
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            <label className="text-xs font-bold text-slate-700">Programme<select value={programmeFilter} onChange={(event) => { setProgrammeFilter(event.target.value); setSubjectFilter('all'); }} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All programmes</option>{programmes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-xs font-bold text-slate-700">Subject<select value={subjectFilter} onChange={(event) => setSubjectFilter(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All subjects</option>{subjects.filter(item => programmeFilter === 'all' || item.programme_id === programmeFilter).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-xs font-bold text-slate-700">Resource type<select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All types</option><option value="document">Documents</option><option value="video">Videos</option><option value="website">Websites</option><option value="exercise">Exercises</option></select></label>
            <label className="text-xs font-bold text-slate-700">Publication status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option></select></label>
          </div>
          <div className="flex items-center justify-between border-t border-slate-100 px-5 py-4"><button type="button" onClick={() => { setProgrammeFilter('all'); setSubjectFilter('all'); setTypeFilter('all'); setStatusFilter('all'); }} className="text-xs font-bold text-[#C62839]">Reset filters</button><button type="button" onClick={() => setFilterOpen(false)} className="rounded-xl bg-[#111A43] px-5 py-2.5 text-xs font-bold text-white">Show {filtered.length} resources</button></div>
        </section>
      </div>}

      {selected && <div className="fixed inset-0 z-[94] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedId(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="resource-detail-title" className="my-auto grid w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl md:grid-cols-[0.85fr_1.15fr]">
          <div className="flex min-h-[220px] items-center justify-center bg-gradient-to-br from-[#111A43] to-[#27396f] p-8 text-white md:min-h-[430px]">
            <div className="w-full max-w-[220px] rounded-xl bg-white p-5 text-[#111A43] shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3"><span className="text-[9px] font-black uppercase tracking-widest text-[#C62839]">Learning material</span><span className="text-[9px] font-black text-slate-400">{selected.resource_type === 'document' ? selected.storage_path?.split('.').pop()?.toUpperCase() || 'FILE' : typeLabel(selected.resource_type)}</span></div>
              <div className="py-5"><div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[#111A43]/[0.07] text-[#111A43]">{typeIcon(selected.resource_type)}</div><h3 className="text-sm font-extrabold leading-5">{selected.title}</h3><p className="mt-2 line-clamp-4 text-[10px] leading-4 text-slate-500">{selected.description || 'Learning resource'}</p></div>
              <div className="border-t border-slate-100 pt-3 text-[8px] font-bold uppercase tracking-widest text-slate-400">University learning library</div>
            </div>
          </div>
          <div className="min-w-0 p-5 sm:p-6">
            <div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#C62839]">Resource information</p><h2 id="resource-detail-title" className="mt-2 break-words text-lg font-extrabold leading-6 text-[#111A43]">{selected.title}</h2></div><button type="button" onClick={() => setSelectedId(null)} aria-label="Close resource details" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button></div>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{selected.description || 'No summary has been added for this resource.'}</p>
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 border-y border-slate-100 py-4 text-xs">
              <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Subject</dt><dd className="mt-1 font-bold text-slate-700">{activeSubject?.name || 'Unavailable'}</dd></div>
              <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Programme</dt><dd className="mt-1 font-bold text-slate-700">{activeProgramme?.name || 'Unavailable'}</dd></div>
              <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Uploaded</dt><dd className="mt-1 font-bold text-slate-700">{formatDate(selected.created_at)}</dd></div>
              <div><dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Status</dt><dd className="mt-1 font-bold capitalize text-slate-700">{selected.status}</dd></div>
              <div className="col-span-2"><dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Resource type</dt><dd className="mt-1 font-bold text-slate-700">{typeLabel(selected.resource_type)}</dd></div>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" onClick={() => void openResource(selected)} disabled={openingId === selected.id} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#111A43] px-4 py-3 text-xs font-bold text-white hover:bg-[#1b285c] disabled:opacity-50">{openingId === selected.id ? <Loader2 size={14} className="animate-spin" /> : selected.resource_type === 'document' ? <Download size={15} /> : <ExternalLink size={15} />}{selected.resource_type === 'document' ? 'Download document' : 'Open resource'}</button>
              {selected.status === 'draft' && <button type="button" onClick={() => editResource(selected)} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-700">Edit</button>}
              {canPublish && <button type="button" onClick={() => void changeStatus(selected)} disabled={statusBusyId === selected.id} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-700">{selected.status === 'published' ? 'Unpublish' : 'Publish'}</button>}
              {selected.status === 'draft' && <button type="button" onClick={() => void deleteResource(selected)} disabled={deletingId === selected.id} className="rounded-xl border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700">{deletingId === selected.id ? 'Deleting…' : 'Delete'}</button>}
            </div>
            <p className="mt-4 text-[10px] leading-4 text-slate-400">Downloads are available to staff with access to this resource. Student access remains governed by publication status.</p>
          </div>
        </section>
      </div>}

      {uploadOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) resetUpload(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="resource-upload-title" className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 p-5"><div><h2 id="resource-upload-title" className="text-lg font-bold text-[#111A43]">{editingResource ? 'Edit learning resource' : 'Add learning resource'}</h2><p className="mt-1 text-xs text-slate-500">{editingResource ? 'Update draft details. Uploaded files cannot be replaced here.' : 'New resources are saved as drafts and require review before publication.'}</p></div><button type="button" disabled={saving} onClick={resetUpload} aria-label="Close upload dialog" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-40"><X size={18} /></button></div>
            <form onSubmit={submitResource} className="space-y-4 p-5">
              {!editingResource && <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1"><button type="button" onClick={() => setUploadMode('file')} className={'rounded-lg px-3 py-2 text-xs font-bold ' + (uploadMode === 'file' ? 'bg-white text-[#111A43] shadow-sm' : 'text-slate-500')}>Upload a file</button><button type="button" onClick={() => setUploadMode('link')} className={'rounded-lg px-3 py-2 text-xs font-bold ' + (uploadMode === 'link' ? 'bg-white text-[#111A43] shadow-sm' : 'text-slate-500')}>Add a link</button></div>}
              <label className="block text-xs font-semibold text-slate-700">Subject<select required value={form.subjectId} onChange={(event) => setForm((value) => ({ ...value, subjectId: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="">Choose subject</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} — {programmeMap.get(subject.programme_id)?.name || 'Programme'}</option>)}</select></label>
              <label className="block text-xs font-semibold text-slate-700">Resource title<input required minLength={5} maxLength={180} value={form.title} onChange={(event) => setForm((value) => ({ ...value, title: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="e.g. Introduction to Mechanics" /></label>
              <label className="block text-xs font-semibold text-slate-700">Description<textarea maxLength={3000} rows={3} value={form.description} onChange={(event) => setForm((value) => ({ ...value, description: event.target.value }))} className="mt-1.5 w-full resize-y rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="Briefly describe what students will learn…" /></label>
              {uploadMode === 'file' && !editingResource ? (
                <div><label className="block text-xs font-semibold text-slate-700">Choose file <input required type="file" accept={FILE_TYPES} onChange={(event) => setFile(event.target.files?.[0] || null)} className="mt-1.5 block w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-[#111A43] file:px-3 file:py-2 file:text-xs file:font-bold file:text-white" /></label><p className="mt-1.5 text-[11px] text-slate-500">PDF, PNG, JPG, DOCX or PPTX. Maximum size: 8 MB. {file ? 'Selected: ' + file.name + ' (' + formatBytes(file.size) + ')' : ''}</p></div>
              ) : uploadMode === 'link' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="block text-xs font-semibold text-slate-700">Link type<select value={form.resourceType} onChange={(event) => setForm((value) => ({ ...value, resourceType: event.target.value as ResourceForm['resourceType'] }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"><option value="website">Website / reference</option><option value="video">Video lecture</option><option value="exercise">Online exercise</option></select></label><label className="block text-xs font-semibold text-slate-700">HTTPS resource URL<input required type="url" value={form.resourceUrl} onChange={(event) => setForm((value) => ({ ...value, resourceUrl: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm" placeholder="https://…" /></label></div>
              ) : <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">The uploaded file will remain unchanged. You can update its title, description and subject.</p>}
              {uploadStep && <div role="status" className="flex items-center gap-2 rounded-lg bg-blue-50 p-3 text-xs font-semibold text-blue-800"><Loader2 size={15} className="animate-spin" />{uploadStep}</div>}
              {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end"><button type="button" disabled={saving} onClick={resetUpload} className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 disabled:opacity-50">Cancel</button><button type="submit" disabled={saving || subjects.length === 0} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#C62839] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50">{saving ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}{saving ? 'Saving…' : editingResource ? 'Save changes' : 'Save as draft'}</button></div>
              {subjects.length === 0 && <p className="text-[11px] text-amber-700">No active subjects are available. Add or activate a subject in Academic Management first.</p>}
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
