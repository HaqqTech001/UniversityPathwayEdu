import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
const EmojiPicker = lazy(() => import('emoji-picker-react'));
import {
  AlertCircle, FastForward, FileText, Image as ImageIcon, LoaderCircle, LockKeyhole,
  MessageCircle, MoreVertical, Paperclip, Pencil, Rewind, Send, ShieldCheck, Smile, Trash2, Video, X,
} from 'lucide-react';
import { getStudentToken } from '../context/AuthContext';

type ChatFile = { id: string; file_name: string; mime_type: string; size_bytes: number };
type Message = {
  attachments?: ChatFile[];
  id: string;
  author_role: string;
  body: string;
  created_at: string;
  edited_at?: string | null;
  deleted_at?: string | null;
  attachment_path?: string;
  attachment_name?: string;
  attachment_mime?: string;
  attachment_size?: number;
};
type Upload = { path: string; name: string; mime: string; size: number };

const base = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '');
const MAX_FILES = 10;
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'video/mp4'];

function formatMessageTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
}
function formatMessageDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  if (sameDay(date, today)) return 'Today';
  if (sameDay(date, yesterday)) return 'Yesterday';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' }).format(date);
}
function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Fixed-ratio video card. The browser's decoded first frame is the thumbnail. */
function ChatVideoPreview({ src, label = 'Shared video' }: { src: string; label?: string }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mediaError, setMediaError] = useState(false);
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
    <div ref={frameRef} className="group relative aspect-video w-full overflow-hidden bg-[#10182b] text-white" data-no-pull-refresh>
      <video
        ref={videoRef}
        src={src}
        controls
        playsInline
        preload="auto"
        onLoadStart={() => { setLoading(true); setMediaError(false); }}
        onWaiting={() => setLoading(true)}
        onStalled={() => setLoading(true)}
        // Do not seek during initial load: signed MP4 streams can stall while
        // the browser negotiates a byte-range request. Let the first frame decode naturally.
        onLoadedData={() => setLoading(false)}
        onCanPlay={() => setLoading(false)}
        onError={() => { setLoading(false); setMediaError(true); }}
        onSeeking={() => setLoading(true)}
        onSeeked={() => setLoading(false)}
        onPlaying={() => setLoading(false)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        aria-label={label}
        className="absolute inset-0 h-full w-full bg-[#10182b] object-cover"
      />
      {loading && !mediaError && (
        <div role="status" className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 text-[10px] font-semibold text-white backdrop-blur-sm">
            <LoaderCircle size={13} className="animate-spin" /> {playing ? 'Buffering video…' : 'Loading video…'}
          </span>
        </div>
      )}
      {mediaError && (
        <div role="alert" className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 bg-black/45 text-xs font-semibold text-white">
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

export default function StudentSupportChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [groupPreviews, setGroupPreviews] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState('');
  const [editingMessageId, setEditingMessageId] = useState('');
  const [activeMessageMenu, setActiveMessageMenu] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Message | null>(null);
  const historyScrollTop = useRef(0);
  const [editDraft, setEditDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [localPreviews, setLocalPreviews] = useState<Record<string, string>>({});
  const [uploadedFiles, setUploadedFiles] = useState<Map<File, Upload>>(new Map());
  const [dragging, setDragging] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<'idle' | 'uploading' | 'sending'>('idle');
  const [uploadedCount, setUploadedCount] = useState(0);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const emojiRef = useRef<HTMLDivElement | null>(null);
  const historyRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (!editingMessageId && historyRef.current) historyRef.current.scrollTop = historyScrollTop.current; }, [editingMessageId]);
  const mounted = useRef(true);
  const stickToBottom = useRef(true);
  const previewRequests = useRef(new Set<string>());
  const refreshInFlight = useRef(false);
  const lastMessageSignature = useRef('');

  const request = useCallback(async (payload?: {
    body: string;
    attachments?: { path: string; name: string; mime: string; size: number }[];
  }) => {
    const token = getStudentToken();
    if (!token) throw new Error('Sign in again to use student support.');
    const response = await fetch(base + '/api/student/support/messages', {
      method: payload === undefined ? 'GET' : 'POST',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
    });
    const data = await response.json().catch(() => ({ error: 'Support service returned an invalid response.' }));
    if (!response.ok) throw new Error(data.error || 'Student support is temporarily unavailable.');
    return data;
  }, []);

  const refresh = useCallback(async (silent = false) => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const data = await request();
      if (mounted.current) {
        const nextMessages = Array.isArray(data.messages) ? data.messages : [];
        const signature = nextMessages.map((message: Message) => `${message.id}:${message.created_at}:${(message.attachments || []).map(file => `${file.id}:${file.mime_type}:${file.size_bytes}`).join(',')}:${message.attachment_path || ''}:${message.attachment_mime || ''}`).join('|');
        if (signature !== lastMessageSignature.current) {
          lastMessageSignature.current = signature;
          setMessages(nextMessages);
        }
        if (!silent) setError('');
      }
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'Unable to load messages.');
    } finally {
      refreshInFlight.current = false;
      if (mounted.current) setLoading(false);
    }
  }, [request]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(true);
    }, 15000);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
    };
  }, [refresh]);

  useEffect(() => {
    const updateHeight = () => setViewportHeight(window.visualViewport?.height ?? window.innerHeight);
    updateHeight();
    window.visualViewport?.addEventListener('resize', updateHeight);
    window.visualViewport?.addEventListener('scroll', updateHeight);
    window.addEventListener('resize', updateHeight);
    return () => {
      window.visualViewport?.removeEventListener('resize', updateHeight);
      window.visualViewport?.removeEventListener('scroll', updateHeight);
      window.removeEventListener('resize', updateHeight);
    };
  }, []);

  useEffect(() => {
    const element = historyRef.current;
    if (element && stickToBottom.current) element.scrollTop = element.scrollHeight;
  }, [messages]);

  useEffect(() => {
    const urls: Record<string, string> = {};
    files.forEach(file => {
      if (file.type.startsWith('image/') || file.type.startsWith('video/')) {
        urls[file.name + '|' + file.size + '|' + file.lastModified] = URL.createObjectURL(file);
      }
    });
    setLocalPreviews(urls);
    return () => Object.values(urls).forEach(URL.revokeObjectURL);
  }, [files]);

  useEffect(() => {
    if (!emojiOpen) return;
    const close = (event: PointerEvent) => {
      if (emojiRef.current && !emojiRef.current.contains(event.target as Node)) setEmojiOpen(false);
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setEmojiOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [emojiOpen]);

  const mediaMessages = useMemo(
    () => messages.filter(message => message.attachment_path && (message.attachment_mime?.startsWith('image/') || message.attachment_mime?.startsWith('video/') || message.attachment_mime === 'application/pdf')),
    [messages],
  );
  const groupedFiles = useMemo(
    () => messages.flatMap(message => message.attachments || []),
    [messages],
  );

  const fetchPreview = useCallback(async (id: string, grouped: boolean) => {
    const token = getStudentToken();
    if (!token) return null;
    try {
      const path = grouped ? 'files/' : 'attachments/';
      const response = await fetch(base + '/api/student/support/' + path + encodeURIComponent(id), {
        headers: { Authorization: 'Bearer ' + token },
      });
      if (!response.ok) return null;
      const data = await response.json().catch(() => ({}));
      const rawUrl = typeof data.url === 'string' ? data.url : typeof data.signedUrl === 'string' ? data.signedUrl : '';
      if (!rawUrl) return null;
      let resolved: URL;
      try { resolved = new URL(rawUrl, base); } catch { return null; }
      const isLocalHttp = resolved.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(resolved.hostname);
      if (resolved.protocol !== 'https:' && !isLocalHttp) return null;
      return resolved.href;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    // Only prepare a small recent window automatically. Older attachments are opened on demand.
    const pending = mediaMessages.slice(-6).filter(message => !previews[message.id] && !previewRequests.current.has(message.id));
    pending.forEach(message => previewRequests.current.add(message.id));
    Promise.all(pending.map(async message => ({ id: message.id, url: await fetchPreview(message.id, false) })))
      .then(results => {
        pending.forEach(message => previewRequests.current.delete(message.id));
        const successful = results.filter(item => item.url);
        // A failed preview must not create a new state object: this effect watches previews.
        if (active && successful.length) {
          setPreviews(current => {
            const additions = Object.fromEntries(successful.map(item => [item.id, item.url!]));
            const hasNew = Object.keys(additions).some(id => !current[id]);
            return hasNew ? { ...current, ...additions } : current;
          });
        }
      });
    return () => {
      active = false;
      // React StrictMode can run setup → cleanup → setup in development.
      // Release this effect's in-flight IDs so the second setup can fetch them.
      pending.forEach(message => previewRequests.current.delete(message.id));
    };
  }, [mediaMessages, previews, fetchPreview]);

  useEffect(() => {
    let active = true;
    // Never fan out signed-URL requests for every historical attachment at once.
    const pending = groupedFiles.slice(-8).filter(file => !groupPreviews[file.id] && !previewRequests.current.has(file.id));
    pending.forEach(file => previewRequests.current.add(file.id));
    Promise.all(pending.map(async file => ({ id: file.id, url: await fetchPreview(file.id, true) })))
      .then(results => {
        pending.forEach(file => previewRequests.current.delete(file.id));
        const successful = results.filter(item => item.url);
        // Avoid an empty state update that would retrigger this effect forever.
        if (active && successful.length) {
          setGroupPreviews(current => {
            const additions = Object.fromEntries(successful.map(item => [item.id, item.url!]));
            const hasNew = Object.keys(additions).some(id => !current[id]);
            return hasNew ? { ...current, ...additions } : current;
          });
        }
      });
    return () => {
      active = false;
      // Release IDs on cleanup for StrictMode remounts and changed message windows.
      pending.forEach(file => previewRequests.current.delete(file.id));
    };
  }, [groupedFiles, groupPreviews, fetchPreview]);

  const openAttachment = async (id: string, grouped = false) => {
    let url: string | undefined = grouped ? groupPreviews[id] : previews[id];
    if (!url) {
      setError('Preparing attachment… select it again in a moment.');
      url = await fetchPreview(id, grouped) || undefined;
      if (!url || !mounted.current) {
        if (mounted.current) setError('This attachment could not be opened. Please try again.');
        return;
      }
      if (grouped) setGroupPreviews(current => ({ ...current, [id]: url! }));
      else setPreviews(current => ({ ...current, [id]: url! }));
      setError('Attachment ready. Select it again to open.');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const editMessage = async (message: Message) => {
    const body = editDraft.trim();
    if (!body || sending) return;
    const token = getStudentToken();
    if (!token) { setError('Sign in again to edit messages.'); return; }
    setSending(true); setError('');
    try {
      const response = await fetch(base + '/api/student/support/messages/' + encodeURIComponent(message.id), {
        method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ body }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to edit this message.');
      setMessages(current => current.map(item => item.id === message.id ? { ...item, ...data.message } : item));
      setEditingMessageId(''); setEditDraft(''); setActiveMessageMenu('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to edit message.'); }
    finally { setSending(false); }
  };

  const deleteMessage = async (message: Message) => {
    if (sending) return;
    const token = getStudentToken();
    if (!token) { setError('Sign in again to delete messages.'); return; }
    setSending(true); setError('');
    try {
      const response = await fetch(base + '/api/student/support/messages/' + encodeURIComponent(message.id), { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Unable to delete this message.');
      setMessages(current => current.map(item => item.id === message.id ? { ...item, body: '', deleted_at: data.deleted_at || new Date().toISOString(), edited_at: null, attachments: [], attachment_path: undefined, attachment_name: undefined, attachment_mime: undefined, attachment_size: undefined } : item));
      setDeleteTarget(null); setActiveMessageMenu('');
      setEditingMessageId(''); setEditDraft('');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete message.'); }
    finally { setSending(false); }
  };

  const selectFiles = (selected: File[]) => {
    if (sending) return;
    setError('');
    const next = [...files];
    for (const file of selected) {
      if (next.length >= MAX_FILES) { setError('You can attach up to 10 files per message.'); break; }
      if (!ACCEPTED_TYPES.includes(file.type) || file.size < 1 || file.size > MAX_FILE_SIZE || file.name.length > 180) {
        setError('Choose JPG, PNG, WebP, PDF or MP4 files up to 20 MB each.');
        continue;
      }
      if (!next.some(item => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) next.push(file);
    }
    setFiles(next);
  };

  const upload = async (file: File): Promise<Upload> => {
    const token = getStudentToken();
    if (!token) throw new Error('Sign in again.');
    const signed = await fetch(base + '/api/student/support/attachments/upload-url', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: file.name, mimeType: file.type, sizeBytes: file.size }),
    });
    const info = await signed.json().catch(() => ({}));
    if (!signed.ok) throw new Error(info.error || 'Unable to prepare attachment.');
    if (typeof info.uploadUrl !== 'string' || !info.uploadUrl.startsWith('https://') || typeof info.path !== 'string' || !info.path) {
      throw new Error('The server did not provide a valid secure upload destination.');
    }
    const sent = await fetch(info.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': file.type, 'x-upsert': 'false' },
      body: file,
    });
    if (!sent.ok) throw new Error('Attachment upload failed.');
    return { path: info.path, name: file.name, mime: file.type, size: file.size };
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if ((!body && !files.length) || sending) return;
    setSending(true);
    setError('');
    let failedFileName = '';
    let submitted = false;
    try {
      const attachments: Upload[] = [];
      if (files.length) {
        setUploadProgress('uploading');
        setUploadedCount(0);
      }
      for (const file of files) {
        let uploaded = uploadedFiles.get(file);
        if (!uploaded) {
          failedFileName = file.name;
          uploaded = await upload(file);
          setUploadedFiles(previous => new Map(previous).set(file, uploaded!));
        }
        attachments.push(uploaded);
        setUploadedCount(attachments.length);
        failedFileName = '';
      }
      setUploadProgress('sending');
      await request({
        body,
        attachments: attachments.map(file => ({ path: file.path, name: file.name, mime: file.mime, size: file.size })),
      });
      submitted = true;
      if (mounted.current) {
        setDraft('');
        setFiles([]);
        setUploadedFiles(new Map());
        if (fileRef.current) fileRef.current.value = '';
      }
      await refresh(true);
    } catch (e) {
      if (mounted.current) {
        setError(submitted
          ? 'Your message was sent, but the conversation could not refresh. Pull down to retry loading messages.'
          : (failedFileName ? 'Upload failed for ' + failedFileName + '. ' : '') +
            (e instanceof Error ? e.message : 'Message not sent. Please retry.') +
            ' Completed uploads are retained so you can retry without uploading them again.');
      }
    } finally {
      if (mounted.current) {
        setSending(false);
        setUploadProgress('idle');
        setUploadedCount(0);
      }
    }
  };

  const removeFile = (file: File) => {
    setFiles(current => current.filter(item => item !== file));
    setUploadedFiles(current => {
      const next = new Map(current);
      next.delete(file);
      return next;
    });
  };

  const insertEmoji = (emoji: string) => {
    const element = inputRef.current;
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

  return (
    <section
      aria-label="Student support conversation"
      className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-none border-0 bg-white shadow-none sm:rounded-[22px] sm:border sm:border-[#e1e7f0] sm:shadow-[0_12px_40px_rgba(17,26,67,0.07)]"
    >
      <header className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-b border-[#edf0f5] bg-white px-4 py-3.5 sm:px-6 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#111A43] text-white shadow-sm">
            <MessageCircle size={20} strokeWidth={1.8} />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-bold tracking-[-0.02em] text-[#111A43] sm:text-base">Student Support</h1>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 sm:text-xs">Your private conversation with the support team</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-[#e6ebf3] bg-[#f8f9fc] px-2.5 py-1.5 text-[10px] font-semibold text-[#59647a] sm:inline-flex">
            <LockKeyhole size={12} /> Private channel
          </span>

        </div>
      </header>

      <div className="flex shrink-0 items-center gap-2 border-b border-[#f0f2f6] bg-[#fbfcfe] px-4 py-2.5 sm:px-6">
        <ShieldCheck size={15} className="shrink-0 text-[#2b8066]" />
        <p className="text-[10px] leading-4 text-[#69758b] sm:text-[11px]">
          Messages and attachments are shared securely with authorised student support staff.
        </p>
      </div>

      <div
        ref={historyRef}
        role="log"
        aria-label="Support messages"
        aria-live="polite"
        aria-relevant="additions text"
        onScroll={event => {
          const element = event.currentTarget;
          stickToBottom.current = element.scrollHeight - element.scrollTop - element.clientHeight < 100;
        }}
        className="app-scroll-refresh min-h-0 min-w-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto overscroll-contain bg-[#f7f8fb] px-3 py-5 touch-pan-y sm:px-6 sm:py-6"
      >
        {loading ? (
          <div className="flex h-full min-h-40 flex-col items-center justify-center gap-3 text-center">
            <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#dce2ed] border-t-[#111A43]" />
            <p className="text-xs font-medium text-slate-500">Loading your conversation…</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full min-h-56 flex-col items-center justify-center px-5 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-[22px] border border-[#e6eaf1] bg-white text-[#111A43] shadow-sm">
              <MessageCircle size={27} strokeWidth={1.5} />
            </div>
            <h2 className="mt-5 text-base font-bold tracking-tight text-[#111A43]">How can we help?</h2>
            <p className="mt-2 max-w-sm text-xs leading-6 text-slate-500 sm:text-sm">
              Send a message to the student support team. You can also attach a document, image or short video to explain your question.
            </p>
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[10px] font-semibold text-slate-500 ring-1 ring-[#e8ecf2]">
              <LockKeyhole size={11} /> Your conversation is private
            </span>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5">
            {messages.map((message, index) => {
              const isStudent = message.author_role === 'student';
              const hasMedia = Boolean(message.attachments?.length || message.attachment_path);
              const previous = messages[index - 1];
              const showDay = !previous || formatMessageDay(previous.created_at) !== formatMessageDay(message.created_at);
              return (
                <div key={message.id} className="min-w-0">
                  {showDay && (
                    <div className="mb-5 flex items-center gap-3">
                      <span className="h-px flex-1 bg-[#e5e9f0]" />
                      <span className="rounded-full border border-[#e7ebf2] bg-white px-3 py-1 text-[10px] font-semibold text-[#788398]">{formatMessageDay(message.created_at)}</span>
                      <span className="h-px flex-1 bg-[#e5e9f0]" />
                    </div>
                  )}
                  <div className={'flex min-w-0 items-end gap-2.5 ' + (isStudent ? 'justify-end' : 'justify-start')}>
                    {!isStudent && (
                      <div className="mb-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#111A43] text-white">
                        <MessageCircle size={14} />
                      </div>
                    )}
                    <div className={'flex min-w-0 max-w-[94%] flex-col ' + (hasMedia ? 'w-full sm:max-w-[min(78%,760px)]' : 'sm:max-w-[84%]') + ' ' + (isStudent ? 'items-end' : 'items-start')}>
                      <span className="mb-1.5 px-1 text-[10px] font-semibold text-[#7c879a]">{isStudent ? 'You' : 'Student Support'}</span>
                      <div className={'min-w-0 overflow-hidden rounded-[18px] shadow-[0_2px_8px_rgba(22,34,66,0.045)] ' + (hasMedia ? 'w-full p-0 ' : 'px-3.5 py-3 sm:px-4 ') + (isStudent
                        ? 'rounded-br-[6px] bg-[#111A43] text-white'
                        : 'rounded-bl-[6px] border border-[#e7ebf2] bg-white text-[#26334c]')}>
                        {message.deleted_at ? <p className="px-3.5 py-3 text-xs italic text-slate-400">This message was deleted</p> : message.body && (
                          <p className={'whitespace-pre-wrap break-words text-[13px] leading-[1.7] [overflow-wrap:anywhere] sm:text-sm ' + (hasMedia ? 'px-3.5 py-3 sm:px-4' : '')}>
                            {message.body.split(/(https?:\/\/\S+)/g).map((part, partIndex) =>
                              part.startsWith('https://') || part.startsWith('http://')
                                ? <a key={partIndex} href={part} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">{part}</a>
                                : part,
                            )}
                          </p>
                        )}
                        {!message.deleted_at && message.attachments && message.attachments.length > 0 && (
                          <div className={(message.body ? 'mt-3 ' : '') + 'flex w-full min-w-0 flex-col items-stretch gap-3'}>
                            {message.attachments.map(file => (
                              <div key={file.id} className="w-full max-w-full min-w-0 overflow-hidden bg-black/[0.025]">
                                {file.mime_type.startsWith('image/') && groupPreviews[file.id] ? (
                                  <a href={groupPreviews[file.id]} target="_blank" rel="noopener noreferrer" className="block w-full cursor-zoom-in" aria-label="Open shared image in new tab">
                                    <img src={groupPreviews[file.id]} alt="Shared image" loading="lazy" decoding="async" className="block aspect-video w-full bg-[#edf1f7] object-cover" />
                                  </a>
                                ) : file.mime_type.startsWith('video/') && groupPreviews[file.id] ? (
                                  <ChatVideoPreview src={groupPreviews[file.id]} label="Shared video" />
                                ) : file.mime_type === 'application/pdf' && groupPreviews[file.id] ? (
                                  <a href={groupPreviews[file.id]} target="_blank" rel="noopener noreferrer" className="flex min-h-[76px] w-full items-center gap-3 bg-white px-4 py-3 text-[#26334c] hover:bg-slate-50"><FileText size={24} /><span className="text-xs font-semibold">Open PDF document</span><span className="ml-auto text-xs text-[#c62839]">New tab ↗</span></a>
                                ) : (
                                  <button type="button" onClick={() => void openAttachment(file.id, true)} className="flex w-full min-w-0 items-center gap-3 rounded-lg bg-white px-3 py-3 text-left text-xs font-semibold text-[#26334c] hover:bg-slate-50">
                                     {file.mime_type.startsWith('video/') ? <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-md bg-[#111A43] text-white"><Video size={20} /></span> : file.mime_type.startsWith('image/') ? <ImageIcon size={20} /> : <FileText size={20} />}
                                     <span className="min-w-0 flex-1"><span className="block">{file.mime_type.startsWith('video/') ? 'Video attachment' : file.mime_type.startsWith('image/') ? 'Image attachment' : 'Document attachment'}</span><span className="mt-1 block truncate text-[10px] font-normal text-[#7b8496]">{file.file_name}</span></span>
                                     <span className="shrink-0 text-[10px] font-semibold text-[#c62839]">{file.mime_type.startsWith('video/') ? 'Load preview' : 'Open'}</span>
                                   </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        {!message.deleted_at && message.attachment_path && (
                          <div className={(message.body || message.attachments?.length ? 'mt-3 ' : '') + 'w-full max-w-full min-w-0 overflow-hidden bg-black/[0.025]'}>
                            {message.attachment_mime?.startsWith('image/') && previews[message.id] ? (
                              <a href={previews[message.id]} target="_blank" rel="noopener noreferrer" className="block w-full cursor-zoom-in" aria-label="Open shared image in new tab">
                                <img src={previews[message.id]} alt="Shared image" loading="lazy" decoding="async" className="block aspect-video w-full object-cover" />
                              </a>
                            ) : message.attachment_mime?.startsWith('video/') && previews[message.id] ? (
                              <ChatVideoPreview src={previews[message.id]} label="Shared video" />
                            ) : message.attachment_mime === 'application/pdf' && previews[message.id] ? (
                              <a href={previews[message.id]} target="_blank" rel="noopener noreferrer" className="flex min-h-[76px] w-full items-center gap-3 bg-white px-4 py-3 text-[#26334c] hover:bg-slate-50"><FileText size={24} /><span className="text-xs font-semibold">Open PDF document</span><span className="ml-auto text-xs text-[#c62839]">New tab ↗</span></a>
                            ) : (
                              <button type="button" onClick={() => void openAttachment(message.id)} className="flex w-[min(100%,320px)] items-center gap-2 p-3 text-left text-xs font-semibold"><FileText size={18} /> Open attachment <span className="ml-auto text-[10px] opacity-60">View</span></button>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-end gap-2 px-1">
                        {message.deleted_at ? <span className="text-[10px] italic text-[#98a1b1]">This message was deleted</span> : <>
                          <time className="text-[10px] text-[#98a1b1]" dateTime={message.created_at}>{formatMessageTime(message.created_at)}</time>
                          {message.edited_at && <span className="text-[10px] italic text-[#98a1b1]">Edited</span>}
                          {isStudent && <div className="relative">
                            <button type="button" aria-label="More message actions" aria-haspopup="menu" aria-expanded={activeMessageMenu===message.id} onClick={()=>setActiveMessageMenu(current=>current===message.id?'':message.id)} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#7b8496] transition hover:bg-slate-100 hover:text-[#111A43]"><MoreVertical size={16}/></button>
                            {activeMessageMenu===message.id && <div role="menu" className="absolute right-0 top-full z-40 mt-1 w-36 overflow-hidden rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                              <button type="button" role="menuitem" onClick={()=>{historyScrollTop.current=historyRef.current?.scrollTop||0;setEditingMessageId(message.id);setEditDraft(message.body);setActiveMessageMenu('');}} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#C62839] hover:bg-rose-50"><Pencil size={14}/> Edit</button>
                              <button type="button" role="menuitem" onClick={()=>{setDeleteTarget(message);setActiveMessageMenu('');}} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"><Trash2 size={14}/> Delete</button>
                            </div>}
                          </div>}
                        </>}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {editingMessageId && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/35 p-4 backdrop-blur-md" onMouseDown={event=>{if(event.target===event.currentTarget&&!sending){setEditingMessageId('');setEditDraft('');}}}}>
        <section role="dialog" aria-modal="true" aria-labelledby="student-edit-message-title" className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/70 bg-white shadow-[0_30px_100px_rgba(15,23,42,0.35)]">
          <header className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 id="student-edit-message-title" className="text-sm font-bold text-[#111A43]">Edit message</h2><p className="mt-1 text-xs text-slate-500">Your message is in focus. The conversation behind it is paused.</p></div><button type="button" disabled={sending} onClick={()=>{setEditingMessageId('');setEditDraft('');}} aria-label="Close editor" className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X size={17}/></button></header>
          <form onSubmit={event=>{event.preventDefault();const target=messages.find(item=>item.id===editingMessageId);if(target)void editMessage(target);}} className="p-5">
            <textarea autoFocus maxLength={3000} rows={6} value={editDraft} onChange={event=>setEditDraft(event.target.value)} className="w-full resize-y rounded-xl border border-slate-200 bg-[#F7F8FC] p-4 text-sm leading-6 text-slate-800 outline-none transition focus:border-[#C62839] focus:ring-4 focus:ring-[#C62839]/10"/>
            <div className="mt-4 flex items-center justify-between"><span className="text-[11px] text-slate-400">{editDraft.length}/3000</span><div className="flex gap-2"><button type="button" disabled={sending} onClick={()=>{setEditingMessageId('');setEditDraft('');}} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button><button type="submit" disabled={!editDraft.trim()||sending} className="rounded-xl bg-[#C62839] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#ad2030] disabled:opacity-50">{sending?'Saving…':'Save changes'}</button></div></div>
          </form>
        </section>
      </div>}
      {deleteTarget && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-sm" role="presentation">
        <div role="dialog" aria-modal="true" aria-labelledby="student-delete-message-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
          <h2 id="student-delete-message-title" className="text-base font-bold text-[#111A43]">Delete this message?</h2><p className="mt-2 text-sm text-slate-600">The message will remain in the conversation as a deleted-message notice.</p>
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={sending} onClick={()=>setDeleteTarget(null)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600">Cancel</button><button type="button" disabled={sending} onClick={()=>void deleteMessage(deleteTarget)} className="rounded-xl bg-[#C62839] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{sending?'Deleting…':'Delete message'}</button></div>
        </div>
      </div>}
      {files.length > 0 && (
        <div className="shrink-0 border-t border-[#edf0f5] bg-white px-3 pt-3 sm:px-5">
          <div className="mx-auto max-w-[900px]">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#7a8599]">Attachments <span className="font-medium tracking-normal">({files.length}/{MAX_FILES})</span></p>
              <button type="button" disabled={sending} onClick={() => { setFiles([]); setUploadedFiles(new Map()); }} className="text-[10px] font-semibold text-[#a12b3b] disabled:opacity-40">Remove all</button>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-2">
              {files.map((file, index) => {
                const key = file.name + '|' + file.size + '|' + file.lastModified;
                const preview = localPreviews[key];
                return (
                  <div key={key + index} className="flex w-[190px] shrink-0 items-center gap-2 rounded-xl border border-[#e8ecf2] bg-[#fafbfc] p-2">
                    {preview && file.type.startsWith('image/')
                      ? <img src={preview} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
                      : <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#edf0f6] text-[#59647a]">{file.type.startsWith('video/') ? <Video size={16} /> : file.type.startsWith('image/') ? <ImageIcon size={16} /> : <FileText size={16} />}</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[10px] font-semibold text-[#33405a]" title={file.name}>{file.name}</span>
                      <span className="mt-0.5 block text-[9px] text-slate-400">{uploadedFiles.has(file) ? 'Uploaded · ' : ''}{formatFileSize(file.size)}</span>
                    </span>
                    <button type="button" aria-label={'Remove ' + file.name} disabled={sending} onClick={() => removeFile(file)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-red-50 hover:text-[#c62839] disabled:opacity-40"><X size={13} /></button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <footer className="relative z-20 shrink-0 border-t border-[#e9edf3] bg-white px-2 pb-[max(5px,env(safe-area-inset-bottom))] pt-2 sm:px-5 sm:py-3">
        <div className="mx-auto max-w-[1000px]">
          {error && (
            <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-2.5 text-[11px] leading-5 text-red-700">
              <AlertCircle size={15} className="mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1">{error}</span>
              <button type="button" onClick={() => setError('')} aria-label="Dismiss message" className="shrink-0"><X size={14} /></button>
            </div>
          )}
          <form
            onSubmit={send}
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
            onDrop={event => { event.preventDefault(); setDragging(false); selectFiles(Array.from(event.dataTransfer.files)); }}
            className={'flex items-end gap-1.5 rounded-[22px] border bg-white px-2 py-1.5 shadow-[0_3px_14px_rgba(17,26,67,0.06)] transition ' + (dragging ? 'border-[#c62839] ring-2 ring-[#c62839]/15' : 'border-[#dfe5ee] focus-within:border-[#9ba9c2] focus-within:ring-2 focus-within:ring-[#111A43]/[0.06]')}
          >
            <input ref={fileRef} type="file" accept={ACCEPTED_TYPES.join(',')} multiple className="hidden" onChange={event => { selectFiles(Array.from(event.target.files || [])); event.target.value = ''; }} />
            <button type="button" disabled={sending || files.length >= MAX_FILES} onClick={() => fileRef.current?.click()} aria-label="Attach files" title="Attach files" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#738097] transition hover:bg-[#f2f4f8] hover:text-[#111A43] disabled:opacity-40"><Paperclip size={18} /></button>
            <div className="flex min-w-0 flex-1 items-end">
              <textarea
                ref={inputRef}
                rows={1}
                maxLength={3000}
                value={draft}
                onChange={event => {
                  setDraft(event.target.value);
                  event.target.style.height = '24px';
                  event.target.style.height = Math.min(event.target.scrollHeight, 120) + 'px';
                }}
                onKeyDown={event => {
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="Message support…"
                aria-label="Write a message"
                className="block max-h-[120px] min-h-[24px] w-full resize-none overflow-y-auto border-0 bg-transparent px-1.5 py-1 text-[13px] leading-5 text-[#26334c] outline-none placeholder:text-[#9aa4b4] focus:ring-0 sm:text-sm"
              />
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              <div ref={emojiRef} className="relative">
                <button type="button" aria-label="Add emoji" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(value => !value)} title="Add emoji" className="flex h-9 w-9 items-center justify-center rounded-xl text-[#738097] transition hover:bg-[#f2f4f8] hover:text-[#111A43]"><Smile size={17} /></button>
                {emojiOpen && (
                  <div className="absolute bottom-full left-0 z-50 mb-3 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[#e5e9f0] bg-white shadow-2xl">
                    <Suspense fallback={<div className="flex h-[360px] w-[min(320px,calc(100vw-2rem))] items-center justify-center text-xs text-slate-500">Loading emojis…</div>}>
                    <EmojiPicker width="min(320px, calc(100vw - 2rem))" height={360} lazyLoadEmojis onEmojiClick={emoji => insertEmoji(emoji.emoji)} />
                  </Suspense>
                  </div>
                )}
              </div>
              <button
                type="submit"
                disabled={sending || (!draft.trim() && !files.length)}
                aria-label={uploadProgress === 'uploading' ? 'Uploading attachments' : uploadProgress === 'sending' || sending ? 'Sending message' : 'Send message'}
                title={uploadProgress === 'uploading' ? 'Uploading attachments' : uploadProgress === 'sending' || sending ? 'Sending message' : 'Send message'}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#c62839] text-white shadow-sm transition hover:bg-[#a91f30] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#c8cdd6] disabled:shadow-none"
              >
                <span className="sr-only">{uploadProgress === 'uploading' ? 'Uploading ' + uploadedCount + '/' + files.length : uploadProgress === 'sending' ? 'Sending…' : sending ? 'Sending…' : 'Send'}</span>
                <Send size={14} />
              </button>
            </div>
          </form>
          <p className="mt-1 px-1 text-center text-[9px] text-[#a0a8b6]">Enter to send · Shift + Enter for a new line</p>
        </div>
      </footer>
    </section>
  );
}
