import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import EmojiPicker, { type EmojiClickData } from 'emoji-picker-react';
import { AlertCircle, ArrowLeft, FastForward, FileText, Image as ImageIcon, LoaderCircle, MessageSquare, MoreVertical, Paperclip, Pencil, Rewind, Search, Send, Smile, Trash2, UserRound, X, Video } from 'lucide-react';

type Conversation = {
  student_account_id: string;
  body: string;
  created_at: string;
  author_role: string;
  student: { id: string; full_name?: string | null; email?: string | null; phone?: string | null } | null;
};
type Message = {
  id: string;
  author_role: string;
  body: string;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  attachments?: { id: string; file_name: string; mime_type: string; size_bytes: number }[];
};
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const API_ROOT = '/api/staff';

function authToken() {
  const token = sessionStorage.getItem('upec_admin_session');
  if (!token) throw new Error('Your Admin session has expired. Please sign in again.');
  return token;
}
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', 'Bearer ' + authToken());
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(API_BASE + API_ROOT + path, { ...init, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'The messaging request could not be completed.');
  return data as T;
}
function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
}

function AdminSupportVideo({ src }: { src: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.defaultMuted = false;
    video.muted = false;
    video.volume = 1;
  }, [src]);

  const seekBy = (seconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const target = video.currentTime + seconds;
    video.currentTime = Math.max(0, Number.isFinite(video.duration) ? Math.min(video.duration, target) : target);
  };

  return (
    <div className="relative w-full overflow-hidden bg-[#10182b]">
      <video
        ref={videoRef}
        src={src}
        controls
        playsInline
        preload="auto"
        onLoadStart={() => { setLoading(true); setError(false); }}
        onWaiting={() => setLoading(true)}
        onStalled={() => setLoading(true)}
        onLoadedData={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onPlaying={() => setLoading(false)}
        onError={() => { setLoading(false); setError(true); }}
        className="block aspect-video w-full object-contain"
      />
      {loading && !error && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            <LoaderCircle size={13} className="animate-spin" /> Loading video…
          </span>
        </div>
      )}
      {error && (
        <div role="alert" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 bg-black/45 text-xs font-semibold text-white">
          <AlertCircle size={16} /> Video could not be loaded
        </div>
      )}
      <div className="absolute left-3 top-3 z-30 flex items-center gap-1.5">
        <button type="button" onClick={() => seekBy(-10)} aria-label="Back 10 seconds" title="Back 10 seconds" className="inline-flex h-7 items-center gap-1 rounded-full bg-black/70 px-2 text-[10px] font-semibold text-white hover:bg-black/90">
          <Rewind size={13} /> 10s
        </button>
        <button type="button" onClick={() => seekBy(10)} aria-label="Forward 10 seconds" title="Forward 10 seconds" className="inline-flex h-7 items-center gap-1 rounded-full bg-black/70 px-2 text-[10px] font-semibold text-white hover:bg-black/90">
          <FastForward size={13} /> 10s
        </button>
      </div>
    </div>
  );
}

export default function AdminMessagesPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [attachmentPreviews,setAttachmentPreviews] = useState<Record<string,string>>({});
  const [selectedId, setSelectedId] = useState('');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [editingMessageId,setEditingMessageId]=useState('');
  const [activeMessageMenu,setActiveMessageMenu]=useState('');
  const [editScrollTop,setEditScrollTop]=useState(0);
  const [editDraft,setEditDraft]=useState('');
  const [deleteTarget,setDeleteTarget]=useState<Message|null>(null);
  const [selectedFiles,setSelectedFiles]=useState<File[]>([]);
  const [uploading,setUploading]=useState(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const [stickToBottom,setStickToBottom]=useState(true);
  const [emojiOpen,setEmojiOpen]=useState(false);
  const emojiRef=useRef<HTMLDivElement>(null);
  const draftRef=useRef<HTMLTextAreaElement>(null);
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const threadEnd = useRef<HTMLDivElement>(null);
  const threadScroll = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!editingMessageId && threadScroll.current) threadScroll.current.scrollTop = editScrollTop; }, [editingMessageId, editScrollTop]);

  const loadConversations = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api<{ conversations?: Conversation[] }>('/support/conversations');
      const rows = data.conversations || [];
      setConversations(rows);
      setSelectedId(current => current && rows.some(row => row.student_account_id === current) ? current : rows[0]?.student_account_id || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load support conversations.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadThread = useCallback(async (studentId: string) => {
    if (!studentId) { setMessages([]); return; }
    setThreadLoading(true); setError('');
    try {
      const data = await api<{ messages?: Message[] }>('/support/conversations/' + encodeURIComponent(studentId));
      setMessages(data.messages || []);
    } catch (e) {
      setMessages([]);
      setError(e instanceof Error ? e.message : 'Unable to load this conversation.');
    } finally { setThreadLoading(false); }
  }, []);

  useEffect(() => { void loadConversations(); }, [loadConversations]);
  useEffect(() => { const refresh=()=>{void loadConversations();if(selectedId)void loadThread(selectedId);};window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[loadConversations,loadThread,selectedId]);
  useEffect(() => { void loadThread(selectedId); }, [selectedId, loadThread]);
  useEffect(() => { if(stickToBottom) threadEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages,stickToBottom]);
  useEffect(() => {
    let active = true;
    const images = messages.flatMap(message => message.attachments || []).filter(file => (file.mime_type.startsWith('image/') || file.mime_type.startsWith('video/')) && !attachmentPreviews[file.id]);
    if (!images.length) return;
    Promise.all(images.map(async file => {
      try { const result = await api<{url:string}>('/support/files/' + encodeURIComponent(file.id)); return [file.id, result.url] as const; }
      catch { return null; }
    })).then(results => { if (active) setAttachmentPreviews(current => ({...current, ...Object.fromEntries(results.filter((item): item is readonly [string,string] => item !== null))})); });
    return () => { active = false; };
  }, [messages,attachmentPreviews]);

  const insertEmoji = (emoji: string) => {
    const element = draftRef.current;
    const start = element?.selectionStart ?? draft.length;
    const end = element?.selectionEnd ?? start;
    const next = draft.slice(0, start) + emoji + draft.slice(end);
    if (next.length > 3000) return;
    setDraft(next);
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };
  useEffect(() => {
    if (!emojiOpen) return;
    const close = (event: MouseEvent) => { if (!emojiRef.current?.contains(event.target as Node)) setEmojiOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [emojiOpen]);

  const filtered = useMemo(() => conversations.filter(row => {
    const student = row.student;
    const haystack = [student?.full_name, student?.email, student?.phone, row.body].join(' ').toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  }), [conversations, search]);
  const selected = conversations.find(row => row.student_account_id === selectedId);
  const notify = (message: string, kind: 'success' | 'error' = 'success') =>
    window.dispatchEvent(new CustomEvent('upec-admin-toast', { detail: { message, kind } }));

  const openAttachment = async (fileId: string) => {
    const popup = window.open('about:blank', '_blank');
    if (popup) popup.opener = null;
    try {
      const result = await api<{ url: string }>('/support/files/' + encodeURIComponent(fileId));
      if (!popup) throw new Error('Allow pop-ups for this site to open attachments.');
      popup.location.href = result.url;
    } catch (e) {
      popup?.close();
      const message = e instanceof Error ? e.message : 'Unable to open attachment.';
      setError(message); notify(message, 'error');
    }
  };

  const editMessage=async(message:Message)=>{
    const body=editDraft.trim();if(!selectedId||!body||sending)return;
    setSending(true);setError('');
    try{
      const data=await api<{message:Message}>('/support/conversations/'+encodeURIComponent(selectedId)+'/'+encodeURIComponent(message.id),{method:'PATCH',body:JSON.stringify({body})});
      setMessages(current=>current.map(item=>item.id===message.id?{...item,...data.message}:item));
      setEditingMessageId('');setEditDraft('');notify('Message updated.');
    }catch(e){const messageText=e instanceof Error?e.message:'Unable to edit message.';setError(messageText);notify(messageText,'error');}
    finally{setSending(false);}
  };
  const deleteMessage=async()=>{
    if(!selectedId||!deleteTarget||sending)return;
    setSending(true);setError('');
    try{
      await api<{deleted:boolean}>('/support/conversations/'+encodeURIComponent(selectedId)+'/'+encodeURIComponent(deleteTarget.id),{method:'DELETE'});
      setMessages(current=>current.map(item=>item.id===deleteTarget.id?{...item,body:'',deleted_at:new Date().toISOString(),edited_at:null,attachments:[]}:item));
      setDeleteTarget(null);setEditingMessageId('');setEditDraft('');notify('Message deleted.');
      await loadConversations();
    }catch(e){const messageText=e instanceof Error?e.message:'Unable to delete message.';setError(messageText);notify(messageText,'error');}
    finally{setSending(false);}
  };

  const uploadAttachment=async(file:File)=>{
    const signed=await api<{path:string;uploadUrl:string}>('/support/attachments/upload-url',{method:'POST',body:JSON.stringify({name:file.name,mimeType:file.type,sizeBytes:file.size})});
    if(!signed.uploadUrl?.startsWith('https://')||!signed.path)throw new Error('Secure upload destination unavailable.');
    const uploaded=await fetch(signed.uploadUrl,{method:'PUT',headers:{'Content-Type':file.type},body:file});
    if(!uploaded.ok)throw new Error('Upload failed for '+file.name+'.');
    return {path:signed.path,name:file.name,mime:file.type,size:file.size};
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!selectedId || (!body&&!selectedFiles.length) || sending) return;
    setSending(true);setUploading(!!selectedFiles.length);setError('');
    try {
      const attachments=[];for(const file of selectedFiles)attachments.push(await uploadAttachment(file));
      const data = await api<{ message: Message }>('/support/conversations/' + encodeURIComponent(selectedId), {
        method: 'POST', body: JSON.stringify({ body, attachments }),
      });
      setMessages(current => [...current, data.message]);
      setDraft('');setSelectedFiles([]);if(fileInput.current)fileInput.current.value='';
      await loadConversations();
      notify('Message sent to the student.');
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Unable to send message.';
      setError(message); notify(message, 'error');
    } finally { setSending(false);setUploading(false); }
  };

  return <div className="min-w-0 space-y-4 sm:space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-xl font-extrabold tracking-tight text-[#111A43] sm:text-2xl">Student Support Inbox</h1><p className="mt-1 text-xs text-slate-500">Real conversations from the authenticated student support service.</p></div>
    </header>
    <div className="grid h-[min(84dvh,900px)] min-h-[500px] min-w-0 grid-cols-1 gap-3 overflow-hidden rounded-2xl lg:grid-cols-12">
      <aside className={`min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-4 ${selectedId ? 'hidden lg:flex lg:flex-col' : 'flex flex-col'}`}>
        <div className="border-b border-slate-100 p-3">
          <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search students or messages" className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs outline-none focus:border-[#111A43]"/></div>
          <p className="mt-2 text-[11px] text-slate-500">{conversations.length} conversations · latest 100</p>
        </div>
        <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
          {loading && <p className="p-5 text-xs text-slate-500">Loading conversations…</p>}
          {!loading && filtered.length === 0 && <div className="p-8 text-center"><MessageSquare size={25} className="mx-auto text-slate-300"/><p className="mt-2 text-xs font-semibold text-slate-600">No conversations found</p><p className="mt-1 text-[11px] text-slate-400">Student support messages will appear here.</p></div>}
          {filtered.map(row => {
            const name = row.student?.full_name || row.student?.email || 'Student';
            return <button key={row.student_account_id} type="button" onClick={() => setSelectedId(row.student_account_id)} className={`flex w-full items-start gap-3 p-3 text-left hover:bg-slate-50 ${selectedId === row.student_account_id ? 'border-l-4 border-[#C62839] bg-rose-50/50' : ''}`}>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#111A43] text-white"><UserRound size={18}/></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold text-[#111A43]">{name}</span><span className="block truncate text-[11px] text-slate-500">{row.body || 'Attachment'}</span><span className="mt-1 block text-[10px] text-slate-400">{dateLabel(row.created_at)}</span></span>
              {row.author_role === 'student' && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#C62839]" title="Latest message from student"/>}
            </button>;
          })}
        </div>
      </aside>
      <section className={`min-w-0 min-h-0 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-8 ${selectedId ? 'flex flex-col' : 'hidden lg:flex lg:flex-col'}`}>
        {!selectedId ? <div className="flex flex-1 flex-col items-center justify-center p-8 text-center"><MessageSquare size={32} className="text-slate-300"/><p className="mt-3 text-sm font-bold text-[#111A43]">Select a conversation</p><p className="mt-1 text-xs text-slate-500">Choose a student from the inbox to view and reply.</p></div> : <>
          <div className="flex items-center gap-3 border-b border-slate-100 p-3 sm:p-4">
            <button type="button" onClick={() => setSelectedId('')} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Back to conversations"><ArrowLeft size={17}/></button>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#111A43] text-white"><UserRound size={18}/></span>
            <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-bold text-[#111A43]">{selected?.student?.full_name || selected?.student?.email || 'Student'}</h2><p className="truncate text-[11px] text-slate-500">{selected?.student?.email || selectedId}{selected?.student?.phone ? ' · '+selected.student.phone : ''}</p></div>
          </div>
          <div ref={threadScroll} onScroll={event=>{const el=event.currentTarget;setStickToBottom(el.scrollHeight-el.scrollTop-el.clientHeight<100);}} className="min-h-0 min-w-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain bg-[#F7F8FC] p-3 sm:p-4">
            {threadLoading && <p className="text-center text-xs text-slate-500">Loading messages…</p>}
            {!threadLoading && messages.length === 0 && <div className="py-12 text-center text-xs text-slate-500">No messages in this conversation yet.</div>}
            {messages.map(message => <div key={message.id} className={`flex ${message.author_role === 'staff' ? 'justify-end' : 'justify-start'}`}>
              <div className={`min-w-0 max-w-[88%] overflow-hidden break-words [overflow-wrap:anywhere] rounded-2xl px-3 py-2.5 shadow-sm sm:max-w-[75%] ${message.author_role === 'staff' ? 'rounded-tr-sm bg-[#111A43] text-white' : 'rounded-tl-sm border border-slate-200 bg-white text-slate-700'}`}>
                <p className="whitespace-pre-wrap break-words text-xs leading-relaxed">{message.deleted_at ? <span className="italic opacity-70">This message was deleted</span> : message.body || (message.attachments?.length ? 'Attachment' : '')}</p>
                {!message.deleted_at && message.attachments?.map(file => (
                  <div key={file.id} className="mt-3 w-full min-w-0 overflow-hidden rounded-xl border border-current/15">
                    {file.mime_type.startsWith('image/') && attachmentPreviews[file.id] ? (
                      <a href={attachmentPreviews[file.id]} target="_blank" rel="noopener noreferrer" className="block w-full bg-black/5" aria-label="Open shared image">
                        <img src={attachmentPreviews[file.id]} alt={file.file_name} loading="lazy" decoding="async" className="block aspect-video w-full object-contain"/>
                      </a>
                    ) : file.mime_type.startsWith('video/') && attachmentPreviews[file.id] ? (
                      <AdminSupportVideo src={attachmentPreviews[file.id]} />
                    ) : (
                      <button type="button" onClick={() => void openAttachment(file.id)} className="flex min-h-16 w-full items-center gap-3 p-3 text-left">
                        {file.mime_type.startsWith('image/') ? <ImageIcon size={20}/> : file.mime_type.startsWith('video/') ? <Video size={20}/> : <FileText size={20}/>}
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold">{file.file_name}</span>
                        <span className="shrink-0 text-[10px] opacity-70">Open file ↗</span>
                      </button>
                    )}
                    <div className="flex items-center justify-between gap-2 border-t border-current/10 px-3 py-2 text-[10px]">
                      <span className="min-w-0 truncate">{file.file_name}</span>
                      <button type="button" onClick={() => void openAttachment(file.id)} className="shrink-0 font-semibold underline underline-offset-2">Open</button>
                    </div>
                  </div>
                ))}

                <div className="mt-1 flex items-center justify-end gap-2">
                  {message.deleted_at ? <span className={`text-[10px] italic ${message.author_role==='staff'?'text-slate-300':'text-slate-400'}`}>This message was deleted</span> : <>
                    <time className={`text-[10px] ${message.author_role === 'staff' ? 'text-slate-300' : 'text-slate-400'}`}>{dateLabel(message.created_at)}</time>
                    {message.edited_at&&<span className={`text-[10px] italic ${message.author_role==='staff'?'text-slate-300':'text-slate-400'}`}>Edited</span>}
                    {message.author_role==='staff'&&<div className="relative">
                      <button type="button" aria-label="More message actions" aria-haspopup="menu" aria-expanded={activeMessageMenu===message.id} onClick={()=>setActiveMessageMenu(current=>current===message.id?'':message.id)} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-300 transition hover:bg-white/10 hover:text-white"><MoreVertical size={16}/></button>
                      {activeMessageMenu===message.id&&<div role="menu" className="absolute right-0 top-full z-40 mt-1 w-36 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                        <button type="button" role="menuitem" onClick={()=>{setEditScrollTop(threadScroll.current?.scrollTop||0);setEditingMessageId(message.id);setEditDraft(message.body);setActiveMessageMenu('');}} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#C62839] hover:bg-rose-50"><Pencil size={14}/> Edit</button>
                        <button type="button" role="menuitem" onClick={()=>{setDeleteTarget(message);setActiveMessageMenu('');}} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"><Trash2 size={14}/> Delete</button>
                      </div>}
                    </div>}
                  </>}
                </div>
              </div>
            </div>)}
            <div ref={threadEnd}/>
          </div>
          <form onSubmit={sendMessage} className="shrink-0 space-y-1.5 border-t border-slate-100 bg-white p-2 sm:p-3">
            {selectedFiles.length>0&&<div className="flex min-w-0 flex-wrap gap-2">{selectedFiles.map(file=><span key={file.name+'|'+file.size} className="flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-[#F7F8FC] p-2 text-[10px]"><Paperclip size={14}/><span className="min-w-0 max-w-[180px] truncate">{file.name}</span><button type="button" onClick={()=>setSelectedFiles(v=>v.filter(x=>x!==file))} className="shrink-0 text-rose-600">×</button></span>)}</div>}
            <div className="flex min-w-0 items-end gap-1.5 rounded-2xl border border-slate-200 bg-white px-1.5 py-1 shadow-sm focus-within:border-slate-400 focus-within:ring-2 focus-within:ring-[#111A43]/5">
              <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4" className="hidden" onChange={event=>{const incoming=Array.from(event.target.files||[]);setSelectedFiles(current=>[...current,...incoming.filter(file=>['image/jpeg','image/png','image/webp','application/pdf','video/mp4'].includes(file.type)&&file.size>0&&file.size<=20*1024*1024&&!current.some(x=>x.name===file.name&&x.size===file.size))].slice(0,10));event.target.value='';}}/>
              <button type="button" onClick={()=>fileInput.current?.click()} disabled={sending||selectedFiles.length>=10} aria-label="Attach files" title="Attach files" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-[#111A43]"><Paperclip size={18}/></button>
              <textarea ref={draftRef} value={draft} onChange={e=>{setDraft(e.target.value);e.currentTarget.style.height='24px';e.currentTarget.style.height=Math.min(e.currentTarget.scrollHeight,120)+'px';}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit();}}} rows={1} maxLength={3000} placeholder="Write a reply to this student…" className="max-h-[120px] min-h-[40px] min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-2 py-2 text-sm leading-5 outline-none focus:ring-0"/>
              <div ref={emojiRef} className="relative shrink-0">
                <button type="button" aria-label="Add emoji" aria-expanded={emojiOpen} onClick={()=>setEmojiOpen(value=>!value)} title="Add emoji" className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-[#111A43]"><Smile size={18}/></button>
                {emojiOpen&&<div className="absolute bottom-full right-0 z-50 mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"><EmojiPicker width="min(320px, calc(100vw - 2rem))" height={360} lazyLoadEmojis onEmojiClick={(emoji: EmojiClickData)=>{insertEmoji(emoji.emoji);setEmojiOpen(false);}}/></div>}
              </div>
              <button type="submit" disabled={(!draft.trim()&&!selectedFiles.length)||sending||threadLoading} aria-label={uploading?'Uploading attachments':sending?'Sending message':'Send message'} title={uploading?'Uploading attachments':sending?'Sending message':'Send message'} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C62839] p-0 text-white shadow-sm transition hover:bg-[#ad2030] disabled:cursor-not-allowed disabled:opacity-50"><Send size={17}/></button>
            </div>
          </form>
        </>}
      </section>
    </div>
    {editingMessageId&&<div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-md" onMouseDown={event=>{if(event.target===event.currentTarget&&!sending){setEditingMessageId('');setEditDraft('');}}}>
      <section role="dialog" aria-modal="true" aria-labelledby="admin-edit-message-title" className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/70 bg-white shadow-[0_30px_100px_rgba(15,23,42,0.35)]">
        <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 id="admin-edit-message-title" className="text-sm font-bold text-[#111A43]">Edit message</h2><p className="mt-1 text-xs text-slate-500">The selected message is in focus. Your conversation remains at its current position.</p></div><button type="button" disabled={sending} onClick={()=>{setEditingMessageId('');setEditDraft('');}} aria-label="Close editor" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X size={17}/></button></header>
        <form onSubmit={event=>{event.preventDefault();const target=messages.find(item=>item.id===editingMessageId);if(target)void editMessage(target);}} className="p-5">
          <textarea autoFocus maxLength={3000} rows={6} value={editDraft} onChange={event=>setEditDraft(event.target.value)} className="w-full resize-y rounded-xl border border-slate-200 bg-[#F7F8FC] p-4 text-sm leading-6 text-slate-800 outline-none transition focus:border-[#C62839] focus:ring-4 focus:ring-[#C62839]/10"/>
          <div className="mt-4 flex items-center justify-between"><span className="text-[11px] text-slate-400">{editDraft.length}/3000</span><div className="flex gap-2"><button type="button" disabled={sending} onClick={()=>{setEditingMessageId('');setEditDraft('');}} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button><button type="submit" disabled={!editDraft.trim()||sending} className="rounded-xl bg-[#C62839] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#ad2030] disabled:opacity-50">{sending?'Saving…':'Save changes'}</button></div></div>
        </form>
      </section>
    </div>}
    {deleteTarget&&<div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="delete-support-message-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <h2 id="delete-support-message-title" className="text-base font-bold text-[#111A43]">Delete this message?</h2>
        <p className="mt-2 text-sm text-slate-600">This removes your message and its attachments from the conversation. This action cannot be undone.</p>
        <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={sending} onClick={()=>setDeleteTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button><button type="button" disabled={sending} onClick={()=>void deleteMessage()} className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{sending?'Deleting…':'Delete message'}</button></div>
      </div>
    </div>}
  </div>;
}
