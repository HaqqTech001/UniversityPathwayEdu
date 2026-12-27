import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { startUpecProcessing } from '../../utils/upecProcessing';
import {
  BookOpen, FileText, Video, Globe, ClipboardList, Search, Plus, Upload,
  Eye, X, CheckCircle2, AlertCircle, Loader2, Filter, Download, ExternalLink,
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
  allow_downloads: boolean;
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
  return (value / (1024 * 1024)).toFixed(1) + ' MB';
}
function typeLabel(type: ResourceType) {
  return ({ document: 'Document', video: 'Video', website: 'Website', exercise: 'Exercise' })[type];
}
function typeIcon(type: ResourceType) {
  if (type === 'video') return <Video size={16} />;
  if (type === 'website') return <Globe size={16} />;
  if (type === 'exercise') return <ClipboardList size={16} />;
  return <FileText size={16} />;
}

export default function AdminResourcesPage({ canPublish = false }: { canPublish?: boolean }) {
  const [resources, setResources] = useState<Resource[]>([]);
  const [hasMoreResources, setHasMoreResources] = useState(false);
  const [loadingMoreResources, setLoadingMoreResources] = useState(false);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [programmes, setProgrammes] = useState<Programme[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [programmeFilter, setProgrammeFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<Resource | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState<ResourceForm>({
    subjectId: '', title: '', description: '', resourceType: 'website', resourceUrl: '',
  });
  const [saving, setSaving] = useState(false);
  const [uploadStep, setUploadStep] = useState('');
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [resourceData, catalogue] = await Promise.all([
        api<{ resources?: Resource[]; hasMore?: boolean }>('/resources'),
        api<Catalogue>('/catalogue'),
      ]);
      const nextResources = resourceData.resources || [];
      setResources(nextResources);
      setHasMoreResources(Boolean(resourceData.hasMore));
      setSubjects((catalogue.subjects || []).filter((item) => item.active));
      setProgrammes((catalogue.programmes || []).filter((item) => item.active));
      setSelectedId((current) => current && nextResources.some((item) => item.id === current)
        ? current
        : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load learning resources.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { const refresh=()=>{void load();};window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[load]);

  const loadMoreResources = async () => {
    if (loadingMoreResources || !hasMoreResources) return;
    setLoadingMoreResources(true);
    setError('');
    try {
      const result = await api<{ resources?: Resource[]; hasMore?: boolean }>('/resources?offset=' + resources.length);
      const incoming = result.resources || [];
      setResources(current => {
        const known = new Set(current.map(item => item.id));
        return [...current, ...incoming.filter(item => !known.has(item.id))];
      });
      setHasMoreResources(Boolean(result.hasMore));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load more resources.');
    } finally {
      setLoadingMoreResources(false);
    }
  };

  const subjectMap = useMemo(() => new Map(subjects.map((item) => [item.id, item])), [subjects]);
  const programmeMap = useMemo(() => new Map(programmes.map((item) => [item.id, item])), [programmes]);
  const getProgramme = (resource: Resource) => {
    const subject = subjectMap.get(resource.subject_id);
    return subject ? programmeMap.get(subject.programme_id) : undefined;
  };
  const filtered = useMemo(() => resources.filter((resource) => {
    const subject = subjectMap.get(resource.subject_id);
    const programme = subject ? programmeMap.get(subject.programme_id) : undefined;
    const term = query.trim().toLowerCase();
    if (programmeFilter !== 'all' && programme?.id !== programmeFilter) return false;
    if (subjectFilter !== 'all' && resource.subject_id !== subjectFilter) return false;
    if (typeFilter !== 'all' && resource.resource_type !== typeFilter) return false;
    if (statusFilter !== 'all' && resource.status !== statusFilter) return false;
    if (term && ![resource.title, resource.description, subject?.name, programme?.name]
      .some((value) => (value || '').toLowerCase().includes(term))) return false;
    return true;
  }), [resources, subjectMap, programmeMap, query, programmeFilter, subjectFilter, typeFilter, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
  const selected = resources.find((item) => item.id === selectedId) || null;
  const publishedCount = resources.filter((item) => item.status === 'published').length;
  const draftCount = resources.length - publishedCount;
  const linkCount = resources.filter((item) => item.resource_type !== 'document').length;

  useEffect(() => { setPage(1); }, [query, programmeFilter, subjectFilter, typeFilter, statusFilter, pageSize]);

  useEffect(() => {
    if (selectedId && !filtered.some((resource) => resource.id === selectedId)) {
      setSelectedId(filtered[0]?.id || null);
    }
  }, [filtered, selectedId]);

  const notify = (message: string, kind: 'success' | 'error' = 'success') => {
    window.dispatchEvent(new CustomEvent('upec-admin-toast', { detail: { message, kind } }));
  };

  const resetUpload = () => {
    setUploadOpen(false);
    setEditingResource(null);
    setUploadMode('file');
    setFile(null);
    setForm({ subjectId: '', title: '', description: '', resourceType: 'website', resourceUrl: '' });
    setUploadStep('');
  };

  const submitResource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (!form.subjectId) { setError('Choose the subject this resource belongs to.'); return; }
    if (!editingResource && uploadMode === 'file' && !file) { setError('Choose a file to upload.'); return; }
    if (uploadMode === 'file' && file && file.size > FILE_LIMIT) { setError('The selected file exceeds the 8 MB upload limit.'); return; }
    const processing = startUpecProcessing(editingResource ? 'Saving your learning resource changes…' : 'Uploading and saving the learning resource…');
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (editingResource) {
        setUploadStep('Saving resource changes…');
        await api('/resources/' + encodeURIComponent(editingResource.id), {
          method: 'PATCH',
          body: JSON.stringify({
            subjectId: form.subjectId,
            title: form.title,
            description: form.description,
            resourceUrl: editingResource.storage_path ? undefined : form.resourceUrl,
            resourceType: editingResource.storage_path ? 'document' : form.resourceType,
          }),
        });
        notify('Resource details updated.');
      } else if (uploadMode === 'link') {
        setUploadStep('Saving resource link…');
        await api('/resources', {
          method: 'POST',
          body: JSON.stringify({
            subjectId: form.subjectId,
            title: form.title,
            description: form.description,
            resourceUrl: form.resourceUrl,
            resourceType: form.resourceType,
          }),
        });
      } else if (file) {
        setUploadStep('Preparing secure upload…');
        const initialized = await api<{ resourceId: string; uploadUrl: string; maxBytes: number }>('/resources/upload-init', {
          method: 'POST',
          body: JSON.stringify({
            subjectId: form.subjectId,
            title: form.title,
            description: form.description,
            mimeType: file.type,
            fileSize: file.size,
          }),
        });
        setUploadStep('Uploading ' + file.name + '…');
        const uploadResponse = await fetch(initialized.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type },
          body: file,
        });
        if (!uploadResponse.ok) throw new Error('File transfer failed. The draft upload record may need attention; retry after refreshing.');
        setUploadStep('Verifying uploaded file…');
        await api('/resources/' + encodeURIComponent(initialized.resourceId) + '/upload-verify', { method: 'POST', body: JSON.stringify({}) });
      }
      resetUpload();
      if (!editingResource) notify('Learning resource saved as a draft. Review it before publishing.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save this resource.');
    } finally {
      setSaving(false);
      setUploadStep('');
      processing.end();
    }
  };

  const changeDownloadPermission = async (resource: Resource) => {
    if (statusBusyId) return;
    const nextValue = !resource.allow_downloads;
    const processing = startUpecProcessing('Updating student download permissions…');
    setStatusBusyId(resource.id);
    setError('');
    try {
      const result = await api<{ resource: { allow_downloads: boolean } }>('/resources/' + encodeURIComponent(resource.id) + '/download-permission', {
        method: 'PATCH',
        body: JSON.stringify({ allowDownloads: nextValue }),
      });
      setResources(current => current.map(item => item.id === resource.id
        ? { ...item, allow_downloads: result.resource.allow_downloads }
        : item));
      notify(nextValue ? 'Student downloads enabled.' : 'Student downloads disabled.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update download permission.');
    } finally {
      setStatusBusyId(null);
      processing.end();
    }
  };

  const changeStatus = async (resource: Resource) => {
    if (statusBusyId) return;
    const nextStatus: ResourceStatus = resource.status === 'published' ? 'draft' : 'published';
    if (nextStatus === 'published' && !window.confirm('Publish this resource? Approved students will be able to access it.')) return;
    const processing = startUpecProcessing(nextStatus === 'published' ? 'Publishing the learning resource for students…' : 'Updating learning resource availability…');
    setStatusBusyId(resource.id);
    setError('');
    try {
      await api('/resources/' + encodeURIComponent(resource.id) + '/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      notify(nextStatus === 'published' ? 'Resource published for eligible students.' : 'Resource moved back to draft.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update resource status.');
    } finally {
      setStatusBusyId(null);
      processing.end();
    }
  };

  const editResource = (resource: Resource) => {
    if (resource.status !== 'draft') {
      notify('Unpublish this resource before editing it.', 'error');
      return;
    }
    setError('');
    setEditingResource(resource);
    setUploadMode(resource.storage_path ? 'file' : 'link');
    setFile(null);
    setForm({
      subjectId: resource.subject_id,
      title: resource.title,
      description: resource.description || '',
      resourceType: resource.resource_type === 'document' ? 'website' : resource.resource_type,
      resourceUrl: resource.resource_url || '',
    });
    setUploadOpen(true);
  };

  const deleteResource = async (resource: Resource) => {
    if (resource.status !== 'draft') {
      notify('Unpublish this resource before deleting it.', 'error');
      return;
    }
    if (!window.confirm('Permanently delete "' + resource.title + '" and its stored file, if any? This cannot be undone.')) return;
    const processing = startUpecProcessing('Deleting the selected learning resource…');
    setDeletingId(resource.id);
    setError('');
    try {
      const result = await api<{ storageCleanupPending?: boolean }>('/resources/' + encodeURIComponent(resource.id), { method: 'DELETE' });
      setSelectedId(current => current === resource.id ? null : current);
      notify(result.storageCleanupPending
        ? 'Draft deleted, but its stored file needs administrator cleanup.'
        : 'Draft resource deleted.', result.storageCleanupPending ? 'error' : 'success');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete this resource.');
    } finally {
      setDeletingId(null);
      processing.end();
    }
  };

  const openResource = async (resource: Resource) => {
    // Open the tab synchronously from the click so popup blockers do not reject
    // the signed URL navigation after the API request completes.
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    setOpeningId(resource.id);
    setError('');
    try {
      const result = await api<{ url: string }>('/resources/' + encodeURIComponent(resource.id) + '/open');
      if (!popup) throw new Error('Your browser blocked the new tab. Allow pop-ups for this site and try again.');
      popup.location.href = result.url;
    } catch (err) {
      popup?.close();
      setError(err instanceof Error ? err.message : 'Unable to open this resource.');
    } finally {
      setOpeningId(null);
    }
  };

  const activeSubject = selected ? subjectMap.get(selected.subject_id) : undefined;
  const activeProgramme = selected ? getProgramme(selected) : undefined;

  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-extrabold text-[#111A43] sm:text-2xl">Learning Resources</h1><p className="mt-1 text-xs text-slate-500">Manage study documents, lessons and practice materials.</p></div><div className="flex gap-2"><button type="button" onClick={()=>{setError('');setUploadOpen(true)}} className="inline-flex items-center gap-2 rounded-xl bg-[#C62839] px-4 py-2.5 text-xs font-bold text-white"><Plus size={15}/>Upload resource</button></div></header>
      {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}{notice&&<div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">{[{label:'All resources',value:resources.length,icon:<BookOpen size={17}/>,tone:'text-[#111A43] bg-[#111A43]/[0.07]'},{label:'Published',value:publishedCount,icon:<CheckCircle2 size={17}/>,tone:'text-emerald-700 bg-emerald-50'},{label:'Drafts',value:draftCount,icon:<FileText size={17}/>,tone:'text-amber-700 bg-amber-50'},{label:'External links',value:linkCount,icon:<Globe size={17}/>,tone:'text-blue-700 bg-blue-50'}].map(item=><article key={item.label} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm"><span className={'flex h-10 w-10 items-center justify-center rounded-xl '+item.tone}>{item.icon}</span><div><p className="text-2xl font-black leading-none text-[#111A43]">{item.value}</p><p className="mt-1 text-[11px] font-semibold text-slate-500">{item.label}</p></div></article>)}</section>
      <section className="flex items-center gap-2"><label className="relative min-w-0 flex-1"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Find a document, lesson or subject…" className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 text-sm outline-none focus:border-[#111A43] focus:ring-2 focus:ring-[#111A43]/10"/></label><button type="button" onClick={()=>setFilterOpen(true)} aria-label="Filter resources" className="relative flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-[#111A43]"><Filter size={17}/><span className="hidden sm:inline">Filters</span>{(programmeFilter!=='all'||subjectFilter!=='all'||typeFilter!=='all'||statusFilter!=='all')&&<i className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#C62839]"/>}</button></section>
      <section className="flex min-h-[360px] max-h-[min(72dvh,820px)] min-w-0 flex-col gap-3 overflow-hidden"><div className="shrink-0 flex items-center justify-between"><div><h2 className="text-sm font-extrabold text-[#111A43]">Resource library</h2><p className="mt-0.5 text-[11px] text-slate-500">{filtered.length} matching resources</p></div><span className="text-[10px] text-slate-400">Select a card for details</span></div>
      {loading?<div className="min-h-0 flex-1 grid grid-cols-2 gap-3 overflow-y-auto overscroll-contain sm:grid-cols-3 xl:grid-cols-4">{[1,2,3,4,5,6].map(n=><div key={n} className="h-52 animate-pulse rounded-2xl bg-slate-100"/>)}</div>:pageItems.length===0?<div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center"><BookOpen size={28} className="mx-auto text-slate-300"/><p className="mt-3 text-sm font-bold text-slate-700">{resources.length?'No matching resources':'Your resource library is empty'}</p><p className="mt-1 text-xs text-slate-500">Try changing your search or filters, or upload a resource.</p></div>:<div className="min-h-0 flex-1 grid grid-cols-2 content-start gap-3 overflow-y-auto overscroll-contain sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">{pageItems.map(resource=>{const subject=subjectMap.get(resource.subject_id);const programme=getProgramme(resource);const ext=resource.storage_path?.split('.').pop()?.toUpperCase()||'LINK';return <button key={resource.id} type="button" onClick={()=>setSelectedId(resource.id)} className="group overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#111A43]/20"><div className={'relative flex h-36 items-center justify-center '+(resource.resource_type==='video'?'bg-gradient-to-br from-[#111A43] to-[#354779]':resource.resource_type==='exercise'?'bg-gradient-to-br from-amber-50 to-orange-100':resource.resource_type==='website'?'bg-gradient-to-br from-sky-50 to-blue-100':'bg-gradient-to-br from-slate-100 to-slate-200')}>{resource.resource_type==='document'?<div className="h-[108px] w-[82px] -rotate-2 rounded-md border border-slate-200 bg-white p-2.5 shadow-xl transition group-hover:rotate-0"><div className="flex justify-between border-b border-slate-100 pb-2"><span className="h-1.5 w-8 rounded bg-[#C62839]"/><span className="text-[7px] font-black text-slate-400">{ext}</span></div><div className="mt-3 space-y-2"><span className="block h-1 rounded bg-slate-200"/><span className="block h-1 w-4/5 rounded bg-slate-200"/><span className="block h-1 rounded bg-slate-200"/><span className="block h-1 w-2/3 rounded bg-slate-100"/></div></div>:<span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/85 text-[#111A43] shadow">{typeIcon(resource.resource_type)}</span>}<span className={'absolute left-3 top-3 rounded-md px-2 py-1 text-[9px] font-bold '+(resource.status==='published'?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800')}>{resource.status}</span><span className="absolute bottom-3 right-3 rounded-md bg-white/90 px-2 py-1 text-[9px] font-bold text-slate-600">{typeLabel(resource.resource_type)}</span></div><div className="p-3.5"><h3 className="line-clamp-2 min-h-10 text-xs font-extrabold leading-5 text-[#111A43] group-hover:text-[#C62839]">{resource.title}</h3><p className="mt-1 line-clamp-2 min-h-8 text-[10px] leading-4 text-slate-500">{resource.description||'No summary provided.'}</p><div className="mt-2 border-t border-slate-100 pt-2"><p className="truncate text-[10px] font-bold text-slate-600">{subject?.name||'Subject unavailable'}</p><div className="mt-1 flex justify-between gap-2 text-[9px] text-slate-400"><span className="truncate">{programme?.name||'Programme'}</span><span className="shrink-0">{formatDate(resource.created_at)}</span></div></div></div></button>})}</div>}
      {!loading&&filtered.length>0&&<div className="shrink-0 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[11px] text-slate-500"><span>Showing {(page-1)*pageSize+1}–{Math.min(page*pageSize,filtered.length)} of {filtered.length}</span><div className="flex items-center gap-2"><select value={pageSize} onChange={e=>setPageSize(Number(e.target.value))} className="rounded-lg border border-slate-200 px-2 py-1.5"><option value={15}>15 / page</option><option value={30}>30 / page</option><option value={50}>50 / page</option></select><button type="button" disabled={page<=1} onClick={()=>setPage(v=>Math.max(1,v-1))} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Previous</button><span>{page}/{pageCount}</span><button type="button" disabled={page>=pageCount} onClick={()=>setPage(v=>Math.min(pageCount,v+1))} className="rounded-lg border px-3 py-1.5 disabled:opacity-40">Next</button></div></div>}
      {hasMoreResources&&<div className="text-center"><button type="button" onClick={()=>void loadMoreResources()} disabled={loadingMoreResources} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-[#111A43]">{loadingMoreResources?'Loading…':'Load more resources'}</button></div>}</section>
      {filterOpen&&<div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/50 p-3" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setFilterOpen(false)}}><section role="dialog" aria-modal="true" aria-labelledby="resource-filter-title" className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"><div className="flex items-center justify-between border-b border-slate-100 p-5"><div><h2 id="resource-filter-title" className="text-sm font-extrabold text-[#111A43]">Filter resources</h2><p className="mt-1 text-[11px] text-slate-500">Select the entries to display.</p></div><button type="button" onClick={()=>setFilterOpen(false)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={17}/></button></div><div className="grid gap-3 p-5 sm:grid-cols-2"><label className="text-xs font-bold text-slate-700">Programme<select value={programmeFilter} onChange={e=>{setProgrammeFilter(e.target.value);setSubjectFilter('all')}} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All programmes</option>{programmes.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="text-xs font-bold text-slate-700">Subject<select value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All subjects</option>{subjects.filter(x=>programmeFilter==='all'||x.programme_id===programmeFilter).map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label className="text-xs font-bold text-slate-700">Type<select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All types</option><option value="document">Documents</option><option value="video">Videos</option><option value="website">Websites</option><option value="exercise">Exercises</option></select></label><label className="text-xs font-bold text-slate-700">Status<select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-normal"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option></select></label></div><div className="flex items-center justify-between border-t border-slate-100 px-5 py-4"><button type="button" onClick={()=>{setProgrammeFilter('all');setSubjectFilter('all');setTypeFilter('all');setStatusFilter('all')}} className="text-xs font-bold text-[#C62839]">Reset filters</button><button type="button" onClick={()=>setFilterOpen(false)} className="rounded-xl bg-[#111A43] px-5 py-2.5 text-xs font-bold text-white">Show {filtered.length} resources</button></div></section></div>}
      {selected&&<div className="fixed inset-0 z-[94] flex items-center justify-center overflow-y-auto bg-slate-950/55 p-3 sm:p-5" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setSelectedId(null)}}><section role="dialog" aria-modal="true" aria-labelledby="resource-detail-title" className="my-auto grid w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl md:grid-cols-[0.85fr_1.15fr]"><div className="flex min-h-48 items-center justify-center bg-gradient-to-br from-[#111A43] to-[#354779] p-7"><div className="w-full max-w-[210px] rounded-xl bg-white p-5 text-[#111A43] shadow-xl"><div className="flex justify-between border-b border-slate-100 pb-3 text-[9px] font-black uppercase tracking-wider"><span className="text-[#C62839]">Learning material</span><span className="text-slate-400">{typeLabel(selected.resource_type)}</span></div><div className="py-5"><div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100">{typeIcon(selected.resource_type)}</div><h3 className="break-words text-sm font-extrabold">{selected.title}</h3><p className="mt-2 line-clamp-4 text-[10px] leading-4 text-slate-500">{selected.description||'Learning resource'}</p></div><p className="border-t border-slate-100 pt-3 text-[8px] font-bold uppercase tracking-widest text-slate-400">Learning library</p></div></div><div className="min-w-0 p-5 sm:p-6"><div className="flex items-start justify-between gap-3"><div><p className="text-[10px] font-extrabold uppercase tracking-widest text-[#C62839]">Resource details</p><h2 id="resource-detail-title" className="mt-2 break-words text-lg font-extrabold text-[#111A43]">{selected.title}</h2></div><button type="button" onClick={()=>setSelectedId(null)} aria-label="Close details" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18}/></button></div><p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-600">{selected.description||'No summary has been added.'}</p><dl className="mt-5 grid grid-cols-2 gap-4 border-y border-slate-100 py-4 text-xs"><div><dt className="text-[10px] text-slate-400">Subject</dt><dd className="mt-1 font-bold text-slate-700">{activeSubject?.name||'Unavailable'}</dd></div><div><dt className="text-[10px] text-slate-400">Programme</dt><dd className="mt-1 font-bold text-slate-700">{activeProgramme?.name||'Unavailable'}</dd></div><div><dt className="text-[10px] text-slate-400">Upload date</dt><dd className="mt-1 font-bold text-slate-700">{formatDate(selected.created_at)}</dd></div><div><dt className="text-[10px] text-slate-400">Status</dt><dd className="mt-1 font-bold capitalize text-slate-700">{selected.status}</dd></div></dl><div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3"><div><p className="text-xs font-bold text-[#111A43]">Allow student access / downloads</p><p className="mt-0.5 text-[10px] text-slate-500">{selected.allow_downloads ? 'Students can open and download this resource.' : 'Students cannot open or download this resource while this is off.'}</p></div><button type="button" role="switch" aria-checked={selected.allow_downloads} disabled={statusBusyId===selected.id} onClick={()=>void changeDownloadPermission(selected)} className={'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-50 '+(selected.allow_downloads?'bg-emerald-600':'bg-slate-300')}><span className={'inline-block h-5 w-5 rounded-full bg-white shadow transition '+(selected.allow_downloads?'translate-x-6':'translate-x-1')}/><span className="sr-only">Allow student downloads</span></button></div><div className="mt-5 flex flex-wrap gap-2"><button type="button" onClick={()=>void openResource(selected)} disabled={openingId===selected.id} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#111A43] px-4 py-3 text-xs font-bold text-white disabled:opacity-50">{openingId===selected.id?<Loader2 size={14} className="animate-spin"/>:selected.resource_type==='document'?<Download size={15}/>:<ExternalLink size={15}/>} {selected.resource_type==='document'?'Download document':'Open resource'}</button>{selected.status==='draft'&&<button type="button" onClick={()=>editResource(selected)} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-700">Edit</button>}{canPublish&&<button type="button" onClick={()=>void changeStatus(selected)} disabled={statusBusyId===selected.id} className="rounded-xl border border-slate-200 px-4 py-3 text-xs font-bold text-slate-700">{selected.status==='published'?'Unpublish':'Publish'}</button>}{selected.status==='draft'&&<button type="button" onClick={()=>void deleteResource(selected)} disabled={deletingId===selected.id} className="rounded-xl border border-rose-200 px-4 py-3 text-xs font-bold text-rose-700">{deletingId===selected.id?'Deleting…':'Delete'}</button>}</div><p className="mt-4 text-[10px] leading-4 text-slate-400">Student access requires publication and this download permission to be enabled.</p></div></section></div>}
      {uploadOpen && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-slate-950/50 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) resetUpload(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="resource-upload-title" className="my-auto w-full max-w-2xl rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 p-5"><div><h2 id="resource-upload-title" className="text-lg font-bold text-[#111A43]">{editingResource ? 'Edit learning resource' : 'Add learning resource'}</h2><p className="mt-1 text-xs text-slate-500">{editingResource ? 'Update draft details. Uploaded files cannot be replaced here.' : 'New resources are saved as drafts and require review before publication.'}</p></div><button type="button" disabled={saving} onClick={resetUpload} aria-label="Close upload dialog" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 disabled:opacity-40"><X size={18} /></button></div>
            <form onSubmit={submitResource} className="space-y-4 p-5">
              {!editingResource && <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1"><button type="button" onClick={() => setUploadMode('file')} className={'rounded-lg px-3 py-2 text-xs font-bold ' + (uploadMode === 'file' ? 'bg-white text-[#111A43] shadow-sm' : 'text-slate-500')}>Upload a file</button><button type="button" onClick={() => setUploadMode('link')} className={'rounded-lg px-3 py-2 text-xs font-bold ' + (uploadMode === 'link' ? 'bg-white text-[#111A43] shadow-sm' : 'text-slate-500')}>Add a link</button></div>}
              <label className="block text-xs font-semibold text-slate-700">Subject<select required disabled={subjects.length === 0} value={form.subjectId} onChange={(event) => setForm((value) => ({ ...value, subjectId: event.target.value }))} className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm disabled:cursor-not-allowed disabled:bg-slate-50"><option value="">{subjects.length ? 'Choose subject' : 'No academic subjects available'}</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name} — {programmeMap.get(subject.programme_id)?.name || 'Programme'}</option>)}</select>{subjects.length === 0 && <span className="mt-1.5 block text-[11px] font-normal leading-relaxed text-amber-700">No active academic subjects are configured yet. Add subjects under Academic Setup, then close and reopen this form to refresh the list.</span>}</label>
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
