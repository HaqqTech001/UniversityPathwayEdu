import React, { useEffect, useMemo, useState } from 'react';
import ExamRegistrationManager from '../components/ExamRegistrationManager';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Edit2,
  Eye,
  FileText,
  FileCheck,
  Filter,
  GraduationCap,
  Layers,
  MoreVertical,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';

type Area = 'Programmes' | 'Subjects' | 'Classes' | 'Timetable' | 'Attendance' | 'Assignments' | 'Exam Registrations';
type AcademicRecord = {
  id: string;
  title: string;
  subtitle?: string;
  status?: string;
  details: Record<string, string>;
};

const isIjmbProgramme = (programme?: { name?: string; code?: string } | null) =>
  /IJMB/i.test(`${programme?.name || ''} ${programme?.code || ''}`);

const sections = [
  { name: 'Programmes' as const, icon: GraduationCap, description: 'Academic pathways, degrees, and certificate programmes' },
  { name: 'Subjects' as const, icon: BookOpen, description: 'Curriculum courses, modules, and subject offerings' },
  { name: 'Classes' as const, icon: Users, description: 'Student cohorts, streams, and academic class groups' },
  { name: 'Timetable' as const, icon: CalendarDays, description: 'Cohort schedules, weekly periods, and lecture matrices' },
  { name: 'Attendance' as const, icon: ClipboardCheck, description: 'Class attendance tracking and session logs' },
  { name: 'Assignments' as const, icon: FileText, description: 'Coursework tasks, submission deadlines, and evaluation' },
  { name: 'Exam Registrations' as const, icon: FileCheck, description: 'Official JAMB, WAEC and IJMB registration records and evidence verification' },
];

const fieldMap: Record<string, { key: string; label: string; type: string; optional?: boolean }[]> = {
  Classes: [
    { key: 'programme_id', label: 'Programme', type: 'programme' },
    { key: 'name', label: 'Class name', type: 'text' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'academic_session', label: 'Academic session', type: 'text' },
    { key: 'stream', label: 'Stream (optional)', type: 'text', optional: true },
  ],
  Attendance: [
    { key: 'programme_id', label: 'Programme', type: 'programme' },
    { key: 'learning_mode', label: 'Learning mode', type: 'mode' },
    { key: 'student_id', label: 'Student', type: 'student' },
    { key: 'attendance_date', label: 'Date', type: 'date' },
    { key: 'status', label: 'Attendance status', type: 'attendance' },
    { key: 'notes', label: 'Attendance notes / correction reason', type: 'text' },
  ],
  Assignments: [
    { key: 'programme_id', label: 'Programme', type: 'programme' },
    { key: 'learning_mode', label: 'Learning mode', type: 'mode' },
    { key: 'subject_id', label: 'Subject', type: 'subject' },
    { key: 'title', label: 'Title', type: 'text' },
    { key: 'instructions', label: 'Instructions', type: 'text', optional: true },
    { key: 'due_at', label: 'Due date', type: 'datetime-local' },
    { key: 'status', label: 'Publication status', type: 'assignment' },
  ],
};

const formatAcademicDate=(value:string)=>{
  if(!value)return '—';
  const parsed=new Date(/^\\d{4}-\\d{2}-\\d{2}$/.test(value)?value+'T12:00:00+01:00':value);
  return Number.isNaN(parsed.getTime())?value:new Intl.DateTimeFormat('en-NG',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Lagos'}).format(parsed);
};
const formatAcademicDateTime=(value:string)=>{
  if(!value)return '—';
  const parsed=new Date(value);
  return Number.isNaN(parsed.getTime())?value:new Intl.DateTimeFormat('en-NG',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Africa/Lagos'}).format(parsed);
};

const toast = (message: string, kind: 'info' | 'error' | 'success' = 'info') =>
  window.dispatchEvent(new CustomEvent('upec-admin-toast', { detail: { message, kind } }));

export default function AdminAcademicPage() {
  const [activeTab, setActiveTab] = useState<'overview' | Area>('overview');
  const [selected, setSelected] = useState<AcademicRecord | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [statusFilter, setStatusFilter] = useState('All');
  const [programmeFilter, setProgrammeFilter] = useState('All');
  const [filterOpen, setFilterOpen] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  useEffect(()=>{const refresh=()=>setRefreshCount(value=>value+1);window.addEventListener('upec-admin-refresh-active-module',refresh);return()=>window.removeEventListener('upec-admin-refresh-active-module',refresh);},[]);

  const [catalogue, setCatalogue] = useState<{ programmes: any[]; subjects: any[] }>({
    programmes: [],
    subjects: [],
  });
  const [loading, setLoading] = useState(true);
  const [academicData, setAcademicData] = useState<Record<string, any[]>>({});

  // Editing state
  const [editing, setEditing] = useState<AcademicRecord | null | undefined>(undefined);
  const [form, setForm] = useState({ name: '', code: '', description: '', programmeId: '', parentCode: '', active: true });
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [otherForm, setOtherForm] = useState<Record<string, string | number | boolean>>({});

  // Student roster for attendance
  const [students, setStudents] = useState<{ id: string; name: string; programme: string; photoUrl?: string | null }[]>([]);
  const [studentPicker, setStudentPicker] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');
  const [attendanceStudent, setAttendanceStudent] = useState<string | null>(null);
  const [attendanceDateFilter,setAttendanceDateFilter]=useState('');
  const [attendanceStatusFilter,setAttendanceStatusFilter]=useState('All');

  // Timetable plans and matrix state
  const [timetableClass, setTimetableClass] = useState('');
  const [timetablePlans, setTimetablePlans] = useState<any[]>([]);
  const [planModal, setPlanModal] = useState(false);
  const [planEditing, setPlanEditing] = useState<any>(null);
  const [planForm, setPlanForm] = useState({ programme_id: '', learning_mode: 'physical', title: '', description: '' });
  const [timetableMode, setTimetableMode] = useState('physical');
  const [timetableOpen, setTimetableOpen] = useState(false);
  const [timetableSaving, setTimetableSaving] = useState(false);
  const [timetableDraft, setTimetableDraft] = useState<Record<string, string>>({});

  const request = async (path: string, init: RequestInit = {}) => {
    const token = sessionStorage.getItem('upec_admin_session');
    if (!token) throw Error('Please sign in to the staff portal.');
    const response = await fetch(
      (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '') + '/api/staff/academic' + path,
      {
        ...init,
        headers: {
          Authorization: 'Bearer ' + token,
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        },
      }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(data.error || 'Academic request failed.');
    return data;
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([
      request('/catalogue'),
      request('/attendance/students'),
      request('/timetable-plans'),
      ...['classes', 'timetable', 'attendance', 'assignments'].map((key) =>
        request('/' + key).then((data) => ({ key, records: data.records || [] }))
      ),
    ])
      .then(([data, roster, plans, ...lists]) => {
        if (active) {
          setTimetablePlans(plans.plans || []);
          setStudents(roster.students || []);
          setCatalogue({ programmes: data.programmes || [], subjects: data.subjects || [] });
          setAcademicData(Object.fromEntries(lists.map((item) => [item.key, item.records])));
        }
      })
      .catch((e) => {
        if (active) toast(e instanceof Error ? e.message : 'Unable to load academic records.', 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshCount]);

  const filteredAttendanceRows = useMemo(() => (academicData.attendance || []).filter((row:any) =>
    (!attendanceStudent || row.student_id === attendanceStudent) &&
    (!attendanceDateFilter || row.attendance_date === attendanceDateFilter) &&
    (attendanceStatusFilter === 'All' || row.status === attendanceStatusFilter) &&
    (!programmeFilter || programmeFilter === 'All' || row.programme_id === programmeFilter) &&
    (!query.trim() || (students.find(student=>student.id===row.student_id)?.name||'').toLowerCase().includes(query.trim().toLowerCase()) || row.student_id.toLowerCase().includes(query.trim().toLowerCase()))
  ),[academicData.attendance,attendanceStudent,attendanceDateFilter,attendanceStatusFilter,programmeFilter,query,students]);

  const currentArea = activeTab === 'overview' ? null : (activeTab as Area);
  const resourceKey = currentArea?.toLowerCase() || '';

  const records: AcademicRecord[] = useMemo(() => {
    if (!currentArea) return [];
    const source =
      currentArea === 'Programmes'
        ? catalogue.programmes
        : currentArea === 'Subjects'
        ? catalogue.subjects
        : academicData[resourceKey] || [];
    return source.map((item) => ({
      id: item.id,
      title: item.name || item.title || item.attendance_date || item.starts_at || 'Record',
      subtitle: item.code || item.stream || item.status || '',
      status: item.active === false ? 'Inactive' : item.status || 'Active',
      details: Object.fromEntries(
        Object.entries(item)
          .filter(([key]) => key !== 'id')
          .map(([key, value]) => [key, String(value ?? '')])
      ),
    }));
  }, [currentArea, catalogue, academicData, resourceKey]);

  const beginEdit = (item?: AcademicRecord) => {
    setEditing(item || null);
    setOtherForm(
      item
        ? Object.fromEntries(
            Object.entries(item.details)
              .filter(([key]) => !['created_at', 'class_id'].includes(key))
              .map(([key, value]) => [key, key === 'due_at' && value ? value.slice(0, 16) : value])
          )
        : currentArea === 'Classes'
        ? { programme_id: catalogue.programmes[0]?.id || '', academic_session: [...new Set((academicData.classes || []).map((row: any) => String(row.academic_session || '')).filter(Boolean))].sort().reverse()[0] || '' }
        : {}
    );
    setForm({
      name: item?.details.name || item?.title || '',
      code: item?.details.code || item?.subtitle || '',
      description: item?.details.description || '',
      programmeId: item?.details.programme_id || catalogue.programmes[0]?.id || '',
      parentCode: item?.details.parent_code || '',
      active: item?.status !== 'Inactive',
    });
  };

  const save = async () => {
    if (!currentArea) return;
    if (currentArea === 'Subjects' && !form.programmeId) {
      toast('Create a programme before adding subjects.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (
        currentArea !== 'Programmes' &&
        currentArea !== 'Subjects' &&
        fieldMap[currentArea]?.some((field) => !field.optional && !String(otherForm[field.key] ?? '').trim())
      ) {
        toast('Complete all required fields.', 'error');
        return;
      }
      const resource = resourceKey;
      const body =
        currentArea === 'Programmes' || currentArea === 'Subjects'
          ? {
              name: form.name.trim(),
              ...(currentArea === 'Subjects' ? {
                code: isIjmbProgramme(catalogue.programmes.find((p) => p.id === form.programmeId))
                  ? form.code.trim().toUpperCase()
                  : null,
              } : {}),
              description: form.description.trim(),
              active: form.active,
              ...(currentArea === 'Programmes' ? { parentCode: form.parentCode || null } : {}),
              ...(currentArea === 'Subjects' ? { programmeId: form.programmeId } : {}),
            }
          : Object.fromEntries(
              Object.entries(otherForm)
                .filter(([key, value]) => !['id', 'created_at', 'class_id'].includes(key) && value !== '' && value !== null)
                .map(([key, value]) => [
                  key,
                  key === 'weekday' ? Number(value) : key === 'due_at' ? new Date(String(value)).toISOString() : value,
                ])
            );
      await request('/' + resource + (editing?.id ? '/' + editing.id : ''), {
        method: editing?.id ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      });
      toast('Academic record saved.', 'success');
      setEditing(undefined);
      setSelected(null);
      setRefreshCount((n) => n + 1);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: AcademicRecord) => {
    if (!currentArea || !window.confirm('Delete ' + item.title + ' permanently?')) return;
    setDeleting(true);
    try {
      await request('/' + resourceKey + '/' + item.id, { method: 'DELETE' });
      toast('Academic record deleted.', 'success');
      setSelected(null);
      setRefreshCount((n) => n + 1);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    return records.filter((item) => {
      const matchesStatus = statusFilter === 'All' || item.status === statusFilter;
      const matchesProgramme =
        programmeFilter === 'All' ||
        item.details.programme_id === programmeFilter ||
        item.details.programme === programmeFilter;
      const matchesQuery =
        !query.trim() ||
        [item.title, item.subtitle, ...Object.values(item.details)].some((value) =>
          String(value || '').toLowerCase().includes(query.trim().toLowerCase())
        );
      return matchesStatus && matchesProgramme && matchesQuery;
    });
  }, [records, query, statusFilter, programmeFilter]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [query, statusFilter, programmeFilter, pageSize, currentArea]);

  const activePlan = timetablePlans.find((plan) => plan.id === timetableClass);
  const timetableRows = (academicData.timetable || []).filter((row) => row.plan_id === timetableClass);
  const timetableCell = (day: number, period: number) =>
    timetableRows.find((row) => row.weekday === day && row.period === period);
  const timetableValue = (day: number, period: number) =>
    timetableDraft[day + '-' + period] ?? timetableCell(day, period)?.subject_id ?? '';

  const saveTimetable = async () => {
    if (!timetableClass) {
      toast('Open a timetable first.', 'error');
      return;
    }
    setTimetableSaving(true);
    try {
      const rows = Object.entries(timetableDraft);
      for (const [key, subjectId] of rows) {
        const [weekday, period] = key.split('-').map(Number);
        const old = timetableCell(weekday, period);
        if (old && subjectId !== old.subject_id) {
          if (!subjectId) await request('/timetable/' + old.id, { method: 'DELETE' });
          else await request('/timetable/' + old.id, { method: 'PATCH', body: JSON.stringify({ subject_id: subjectId }) });
        } else if (!old && subjectId) {
          const startHour = 8 + period - 1;
          await request('/timetable', {
            method: 'POST',
            body: JSON.stringify({
              plan_id: timetableClass,
              subject_id: subjectId,
              weekday,
              period,
              learning_mode: timetableMode,
              starts_at: String(startHour).padStart(2, '0') + ':00',
              ends_at: String(startHour + 1).padStart(2, '0') + ':00',
            }),
          });
        }
      }
      setTimetableDraft({});
      setRefreshCount((v) => v + 1);
      toast('Timetable saved successfully.', 'success');
    } catch (e: any) {
      toast(e.message, 'error');
      setRefreshCount((v) => v + 1);
    } finally {
      setTimetableSaving(false);
    }
  };

  const savePlan = async () => {
    if (!planForm.programme_id || !planForm.title.trim() || planForm.description.trim().length < 5) {
      toast('Select programme and complete title and description.', 'error');
      return;
    }
    setTimetableSaving(true);
    try {
      await request('/timetable-plans' + (planEditing ? '/' + planEditing.id : ''), {
        method: planEditing ? 'PATCH' : 'POST',
        body: JSON.stringify(planEditing ? { title: planForm.title, description: planForm.description } : planForm),
      });
      setPlanModal(false);
      setPlanEditing(null);
      setRefreshCount((v) => v + 1);
      toast('Timetable details saved.', 'success');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setTimetableSaving(false);
    }
  };

  const deletePlan = async (plan: any) => {
    if (!window.confirm('Delete ' + plan.title + ' and all its timetable periods?')) return;
    try {
      await request('/timetable-plans/' + plan.id, { method: 'DELETE' });
      setTimetableClass('');
      setTimetableOpen(false);
      setRefreshCount((v) => v + 1);
      toast('Timetable plan deleted.', 'success');
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  const resetFilters = () => {
    setQuery('');
    setStatusFilter('All');
    setProgrammeFilter('All');
    setFilterOpen(false);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      {!currentArea ? (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-black text-[#111A43] tracking-tight">Academic Record</h1>
            <p className="mt-1 text-xs text-slate-500">Manage programmes, subjects, classes, attendance, timetables and coursework.</p>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <button type="button" onClick={() => { setActiveTab('overview'); setSelected(null); setAttendanceStudent(null); setTimetableOpen(false); }} aria-label="Back to Academic Record" title="Back" className="mt-0.5 shrink-0 rounded-lg border border-slate-200 bg-white p-2 text-[#111A43] hover:bg-slate-50">
              <ArrowLeft size={17} />
            </button>
            <div className="min-w-0">
              <h1 className="text-xl font-black tracking-tight text-[#111A43] sm:text-2xl">{currentArea}</h1>
              <p className="mt-1 text-xs text-slate-500">{sections.find((section) => section.name === currentArea)?.description}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => {
                if (currentArea === 'Timetable') {
                  setPlanEditing(null);
                  setPlanForm({ programme_id: catalogue.programmes[0]?.id || '', learning_mode: 'physical', title: '', description: '' });
                  setPlanModal(true);
                } else beginEdit();
              }} className="inline-flex items-center gap-1.5 rounded-xl bg-[#c62839] px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#a51b2b]">
                <Plus size={14} /><span>{currentArea === 'Timetable' ? 'Create' : currentArea === 'Classes' ? 'Add Class' : currentArea === 'Programmes' ? 'Add Programme' : currentArea === 'Subjects' ? 'Add Subject' : currentArea === 'Attendance' ? 'Add Attendance' : 'Add Assignment'}</span>
              </button>
          </div>
        </div>
      )}

      {!currentArea && (
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
        <div className="bg-white rounded-xl border border-slate-200/80 p-3 shadow-xs flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#111A43] text-white flex items-center justify-center shrink-0 shadow-xs">
            <GraduationCap size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-[#111A43]">{loading ? '—' : catalogue.programmes.length}</div>
            <div className="text-xs font-bold text-slate-700 truncate">Programmes</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Programme records</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#c62839] text-white flex items-center justify-center shrink-0 shadow-xs">
            <BookOpen size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-[#111A43]">{loading ? '—' : catalogue.subjects.length}</div>
            <div className="text-xs font-bold text-slate-700 truncate">Subjects</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Curriculum Offerings</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-indigo-700 text-white flex items-center justify-center shrink-0 shadow-xs"><Users size={22} /></div>
          <div className="min-w-0"><div className="text-xl font-black text-[#111A43]">{loading ? '—' : (academicData.classes || []).length}</div><div className="text-xs font-bold text-slate-700 truncate">Classes</div><div className="text-[11px] text-slate-400 mt-0.5">Student Cohorts</div></div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-[#d5a75b] text-white flex items-center justify-center shrink-0 shadow-xs">
            <CalendarDays size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-[#111A43]">{loading ? '—' : timetablePlans.length}</div>
            <div className="text-xs font-bold text-slate-700 truncate">Timetables</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Timetable plans</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-purple-700 text-white flex items-center justify-center shrink-0 shadow-xs">
            <ClipboardCheck size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-[#111A43]">{loading ? '—' : (academicData.attendance || []).length}</div>
            <div className="text-xs font-bold text-slate-700 truncate">Attendance</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Recorded Sessions</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <FileText size={22} />
          </div>
          <div className="min-w-0">
            <div className="text-xl font-black text-[#111A43]">{loading ? '—' : (academicData.assignments || []).length}</div>
            <div className="text-xs font-bold text-slate-700 truncate">Assignments</div>
            <div className="text-[11px] text-slate-400 mt-0.5">Assignment records</div>
          </div>
        </div>
      </div>
      )}

      {/* =========================================================================
          TAB CONTENT: OVERVIEW
          ========================================================================= */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 pt-1">
            <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-slate-400">Academic workspaces</span>
            <span className="h-px flex-1 bg-gradient-to-r from-slate-200 via-slate-100 to-transparent" />
          </div>
          <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {sections.map(({ name, icon: Icon, description }) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setActiveTab(name);
                  setSelected(null);
                }}
                className="group p-3.5 bg-white rounded-xl border border-slate-200/80 shadow-xs text-left hover:border-[#c62839] hover:shadow-md transition-all cursor-pointer flex flex-col justify-between min-h-[112px]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-xl bg-[#F7F8FC] group-hover:bg-red-50 text-[#111A43] group-hover:text-[#c62839] flex items-center justify-center transition-colors">
                      <Icon size={20} />
                    </div>
                    <span className="text-xs font-bold text-slate-400 group-hover:text-[#c62839] flex items-center gap-1">
                      Manage →
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-[#111A43] mt-3 group-hover:text-[#c62839] transition-colors">
                    {name}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{description}</p>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-semibold mt-3">
                  <span>
                    {name === 'Programmes'
                      ? `${catalogue.programmes.length} Registered`
                      : name === 'Subjects'
                      ? `${catalogue.subjects.length} Courses`
                      : name === 'Timetable'
                      ? `${timetablePlans.length} Plans`
                      : name === 'Classes'
                      ? `${(academicData.classes || []).length} Classes`
                      : name === 'Attendance'
                      ? `${(academicData.attendance || []).length} Records`
                      : name === 'Assignments'
                      ? `${(academicData.assignments || []).length} Tasks`
                      : `${timetablePlans.length} Plans`}
                  </span>
                  <span className="text-[#111A43] font-bold">Open Module</span>
                </div>
              </button>
            ))}
          </div>

        </div>
      )}

      {/* =========================================================================
          TAB CONTENT: TIMETABLE MATRIX
          ========================================================================= */}
      {activeTab === 'Timetable' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold text-[#111A43]">
                {timetableOpen ? `Schedule Matrix: ${activePlan?.title || 'Selected Timetable'}` : 'Timetable Plans'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {timetableOpen
                  ? `${catalogue.programmes.find((p) => p.id === activePlan?.programme_id)?.name || ''} · ${activePlan?.learning_mode || 'Physical'} Mode`
                  : 'Manage weekly lecture periods across academic cohorts and learning modes'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {timetableOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setTimetableOpen(false);
                    setTimetableDraft({});
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#111A43] transition-colors"
                >
                  ← Back to Plans
                </button>
              )}

              {timetableOpen ? (
                <button
                  type="button"
                  onClick={() => void saveTimetable()}
                  disabled={timetableSaving || !Object.keys(timetableDraft).length}
                  className="px-4 py-2 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer"
                >
                  {timetableSaving ? 'Saving…' : 'Save Timetable Changes'}
                </button>
              ) : null}
            </div>
          </div>

          {!timetableOpen ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {timetablePlans.map((plan) => {
                const progName = catalogue.programmes.find((p) => p.id === plan.programme_id)?.name || 'Pathway';
                const scheduledPeriods = (academicData.timetable || []).filter((x) => x.plan_id === plan.id).length;
                return (
                  <div
                    key={plan.id}
                    className="p-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between min-h-[170px]"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#c62839]">
                          {progName}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#F7F8FC] text-[#111A43] capitalize">
                          {plan.learning_mode}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#111A43] mt-2">{plan.title}</h3>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">{plan.description}</p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-xs text-slate-400 font-semibold">{scheduledPeriods} scheduled periods</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setTimetableClass(plan.id);
                            setTimetableOpen(true);
                            setTimetableDraft({});
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#111A43] hover:bg-[#1c2e6b] text-white text-xs font-bold transition-colors cursor-pointer"
                        >
                          Open Matrix
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPlanEditing(plan);
                            setPlanForm({
                              programme_id: plan.programme_id,
                              learning_mode: plan.learning_mode,
                              title: plan.title,
                              description: plan.description,
                            });
                            setPlanModal(true);
                          }}
                          className="p-1.5 text-slate-400 hover:text-[#111A43] rounded"
                          title="Edit plan details"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deletePlan(plan)}
                          className="p-1.5 text-slate-400 hover:text-[#c62839] rounded"
                          title="Delete plan"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {!timetablePlans.length && !loading && (
                <div className="col-span-full p-12 bg-white rounded-2xl border border-slate-200/80 text-center text-xs text-slate-400">
                  No timetable plans registered. Create a new plan to set up schedule periods.
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F8FC] border-b border-slate-200">
                    <th className="p-3 text-left font-bold text-[#111A43] w-28">Day</th>
                    {Array.from({ length: 6 }, (_, i) => (
                      <th key={i} className="p-3 text-center font-bold text-[#111A43]">
                        Period {i + 1}
                        <span className="block text-[10px] font-normal text-slate-400">
                          {8 + i}:00 - {9 + i}:00
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, i) => (
                    <tr key={day} className="hover:bg-slate-50/50">
                      <th className="p-3 text-left font-bold text-[#111A43] bg-slate-50/50">{day}</th>
                      {Array.from({ length: 6 }, (_, j) => {
                        const currentVal = timetableValue(i + 1, j + 1);
                        return (
                          <td key={j} className="p-1.5">
                            <select
                              aria-label={`${day} Period ${j + 1}`}
                              value={currentVal}
                              onChange={(e) =>
                                setTimetableDraft((v) => ({ ...v, [`${i + 1}-${j + 1}`]: e.target.value }))
                              }
                              className={`w-full rounded-xl border p-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#111A43] ${
                                currentVal ? 'border-slate-300 bg-white text-[#111A43]' : 'border-slate-200 bg-slate-50 text-slate-400'
                              }`}
                            >
                              <option value="">— Blank Period —</option>
                              {catalogue.subjects
                                .filter((sub) => sub.programme_id === activePlan?.programme_id)
                                .map((sub) => (
                                  <option key={sub.id} value={sub.id}>
                                    {sub.name}
                                  </option>
                                ))}
                            </select>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Select curriculum subjects for required periods. Empty cells remain unallocated.</span>
                <span className="font-bold text-[#111A43]">Click "Save Timetable Changes" after updating.</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =========================================================================
          TAB CONTENT: ATTENDANCE
          ========================================================================= */}
      {activeTab === 'Attendance' && (
        <div className="space-y-4">
          <style>{'@keyframes adminAttendanceFloat{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-8px) rotate(4deg)}}@keyframes adminAttendanceOrbit{to{transform:rotate(360deg)}}.admin-attendance-float{animation:adminAttendanceFloat 4s ease-in-out infinite}.admin-attendance-orbit{animation:adminAttendanceOrbit 22s linear infinite}.admin-attendance-card{transform:perspective(900px) rotateX(2deg);transition:transform .3s ease,box-shadow .3s ease}.admin-attendance-card:hover{transform:perspective(900px) rotateX(0) translateY(-4px);box-shadow:0 18px 34px -20px rgba(17,26,67,.35)}@media(prefers-reduced-motion:reduce){.admin-attendance-float,.admin-attendance-orbit{animation:none!important}.admin-attendance-card{transition:none}}'}</style>
          <header className="relative isolate overflow-hidden rounded-[2rem] border border-white/10 bg-[radial-gradient(ellipse_at_80%_10%,rgba(83,111,190,.55),transparent_38%),linear-gradient(125deg,#0c1438_0%,#17285b_52%,#263e79_100%)] p-5 text-white shadow-[0_24px_55px_-28px_rgba(17,26,67,.75)] sm:p-6">
            <div className="pointer-events-none absolute -right-14 -top-24 h-64 w-64 rounded-full border border-white/10 admin-attendance-orbit"/><div className="pointer-events-none absolute -right-5 -top-14 h-48 w-48 rounded-full border border-dashed border-white/15"/>
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
              <div className="min-w-0"><span className="inline-flex items-center gap-2 rounded-full border border-[#f0bb5b]/30 bg-[#f0bb5b]/10 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.18em] text-[#f6cf83]">Pathway · Attendance control</span>
                <h2 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">{attendanceStudent ? `Attendance: ${students.find((s) => s.id === attendanceStudent)?.name || 'Student'}` : 'Overall Student Attendance'}</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">A live overview of student check-ins, attendance patterns and campus verification. Saturdays remain optional; Sundays are excluded.</p>
              </div>
              <div className="relative flex items-center gap-3">
                <div className="admin-attendance-float relative grid h-20 w-20 place-items-center rounded-[1.6rem] border border-white/20 bg-gradient-to-br from-white/25 to-white/5 shadow-[0_18px_30px_-12px_rgba(0,0,0,.5),inset_0_1px_0_rgba(255,255,255,.3)]"><span className="absolute inset-2 rounded-[1.1rem] border border-white/15"/><CalendarDays className="relative text-[#f6cf83]" size={32}/></div>
                <div className="flex flex-col gap-2">
                  {attendanceStudent && <button type="button" onClick={() => setAttendanceStudent(null)} className="rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-white/20">Overall View</button>}
                  <button type="button" onClick={() => setStudentPicker(true)} className="rounded-xl bg-[#C62839] px-4 py-2.5 text-xs font-extrabold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-[#a51b2b]">Select Student Roster</button>
                </div>
              </div>
            </div>
          </header>

          <div className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs sm:grid-cols-[minmax(0,1fr)_190px_190px_auto]">
            <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search student name or ID…" className="min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111A43] outline-none focus:border-[#111A43]"/>
            <input type="date" value={attendanceDateFilter} onChange={e=>setAttendanceDateFilter(e.target.value)} aria-label="Filter attendance by date" className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111A43]"/>
            <select value={attendanceStatusFilter} onChange={e=>setAttendanceStatusFilter(e.target.value)} aria-label="Filter attendance status" className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-[#111A43]"><option value="All">All statuses</option><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option><option value="excused">Excused</option></select>
            <button type="button" onClick={()=>{setQuery('');setAttendanceDateFilter('');setAttendanceStatusFilter('All');setProgrammeFilter('All');}} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600">Clear filters</button>
          </div>

          {/* Breakdown Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {[
              { state: 'present', label: 'Present', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
              { state: 'absent', label: 'Absent', color: 'text-rose-700 bg-rose-50 border-rose-200' },
              { state: 'late', label: 'Late', color: 'text-amber-700 bg-amber-50 border-amber-200' },
              { state: 'excused', label: 'Excused', color: 'text-blue-700 bg-blue-50 border-blue-200' },
            ].map(({ state, label, color }) => {
              const rows = filteredAttendanceRows.filter((x:any) => x.status === state);
              return (
                <div key={state} className={`admin-attendance-card relative overflow-hidden p-4 rounded-2xl border ${color} shadow-sm`}>
                  <span className="text-xs font-bold block">{label}</span>
                  <span className="text-2xl font-black mt-1 block">{rows.length}</span>
                </div>
              );
            })}
          </div>

          {(() => {
            const rows = filteredAttendanceRows;
            const total = rows.length;
            const states = [
              { state: 'present', label: 'Present', color: 'bg-emerald-500', text: 'text-emerald-700' },
              { state: 'absent', label: 'Absent', color: 'bg-rose-500', text: 'text-rose-700' },
              { state: 'late', label: 'Late', color: 'bg-amber-500', text: 'text-amber-700' },
              { state: 'excused', label: 'Excused', color: 'bg-blue-500', text: 'text-blue-700' },
            ];
            return (
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,1fr)] gap-4">
                <section className="admin-attendance-card rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div><h3 className="text-sm font-extrabold text-[#111A43]">Attendance distribution</h3><p className="mt-1 text-xs text-slate-500">{attendanceStudent ? 'Selected student' : 'All approved students'} · {total} recorded entries</p></div>
                    <span className="text-2xl font-black text-[#111A43]">{total}</span>
                  </div>
                  <div className="mt-6 flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
                    {states.map(({state,color}) => <div key={state} className={color} style={{width: total ? ((rows.filter((row) => row.status === state).length / total) * 100) + '%' : '0%'}} />)}
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-4">
                    {states.map(({state,label,color,text}) => {
                      const count = rows.filter((row) => row.status === state).length;
                      const percent = total ? Math.round((count / total) * 100) : 0;
                      return <div key={state} className="min-w-0"><div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${color}`} /><span className="text-xs font-semibold text-slate-500">{label}</span></div><div className={`mt-1 text-xl font-black ${text}`}>{count}</div><div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${color}`} style={{width: percent + '%'}} /></div><p className="mt-1 text-[10px] text-slate-400">{percent}% of records</p></div>;
                    })}
                  </div>
                </section>
                <section className="admin-attendance-card rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="text-sm font-extrabold text-[#111A43]">Attendance overview</h3>
                  <p className="mt-1 text-xs text-slate-500">Recorded attendance by status</p>
                  <div className="mt-5 space-y-4">
                    {states.map(({state,label,color}) => {
                      const count = rows.filter((row) => row.status === state).length;
                      const width = total ? Math.max(count ? 3 : 0, count / total * 100) : 0;
                      return <div key={state}><div className="mb-1 flex justify-between text-xs"><span className="font-semibold text-slate-600">{label}</span><strong className="text-[#111A43]">{count}</strong></div><div className="h-2.5 rounded-full bg-slate-100"><div className={`h-2.5 rounded-full ${color}`} style={{width: width + '%'}} /></div></div>;
                    })}
                  </div>
                  {!total && <p className="mt-5 text-xs text-slate-400">Attendance charts will populate when records are entered.</p>}
                </section>
              </div>
            );
          })()}
          {/* Records List */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs">
            <h3 className="text-sm font-extrabold text-[#111A43] pb-3 border-b border-slate-100">
              Attendance Records Log
            </h3>
            <div className="mt-3 divide-y divide-slate-100 text-xs">
              {filteredAttendanceRows
                .map((row:any) => {
                  const studentName = students.find((s) => s.id === row.student_id)?.name || row.student_id;
                  return (
                    <div key={row.id} className="w-full py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50">
                      <div>
                        <button type="button" onClick={()=>setAttendanceStudent(row.student_id)} className="text-left font-bold text-[#111A43] hover:text-[#C62839] hover:underline">{studentName}</button>
                        <span className="text-slate-400 text-[11px] font-mono">{formatAcademicDate(row.attendance_date)}</span>
                        <span className="ml-2 text-[10px] font-semibold text-slate-500">{row.check_in_source === 'student' ? 'Student self check-in' : 'Staff entry'}</span>
                        {row.location_verified && <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700"><ShieldCheck size={12}/> Location verified · GPS ±{Number(row.location_accuracy_m||0).toFixed(0)}m</span>}
                        {row.created_at && <span className="ml-2 text-[10px] text-slate-400">{formatAcademicDateTime(row.created_at)}</span>}
                        {row.notes && <span className="block mt-1 text-slate-500">{row.notes}</span>}
                        {Array.isArray(row.audit)&&row.audit.length>0&&<details className="mt-2 max-w-xl rounded-lg border border-slate-100 bg-slate-50 p-2"><summary className="cursor-pointer text-[10px] font-bold text-[#111A43]">Audit history ({row.audit.length})</summary><div className="mt-2 space-y-2">{row.audit.map((entry:any)=><div key={entry.id} className="border-t border-slate-200 pt-2"><p className="text-[10px] font-bold text-slate-700">{entry.action==='corrected'?'Staff correction':'Attendance recorded'} · {entry.actor_role} · {formatAcademicDateTime(entry.created_at)}</p><p className="mt-0.5 text-[10px] text-slate-500">{entry.previous_status?entry.previous_status+' → ':''}{entry.new_status}{entry.reason?' · '+entry.reason:''}</p></div>)}</div></details>}
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold capitalize ${
                          row.status === 'present'
                            ? 'bg-emerald-50 text-emerald-700'
                            : row.status === 'absent'
                            ? 'bg-rose-50 text-rose-700'
                            : row.status === 'late'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-blue-50 text-blue-700'
                        }`}
                      >
                        {row.status}
                      </span>
                    </div>
                  );
                })}
              {!filteredAttendanceRows.length && (
                <p className="py-8 text-center text-slate-400">No attendance entries recorded yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          TAB CONTENT: STANDARD CRUD (Programmes, Subjects, Assignments)
          ========================================================================= */}
      {currentArea === 'Exam Registrations' && <ExamRegistrationManager />}
      {currentArea && currentArea !== 'Timetable' && currentArea !== 'Attendance' && currentArea !== 'Exam Registrations' && (
        <div className="space-y-4">
          {/* Student-module search and responsive filters */}
          <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm">
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search ${currentArea.toLowerCase()} by name, code or details…`}
                  className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pl-9 pr-3 text-xs font-medium text-[#111A43] placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-[#111A43]/20"
                />
              </div>
              <button type="button" aria-label={`Open ${currentArea} filters`} onClick={() => setFilterOpen(true)} className="shrink-0 rounded-xl border border-slate-200 p-2 text-[#111A43] hover:bg-slate-50 md:hidden">
                <Filter size={18} />
              </button>
              <div className="hidden items-center gap-2 md:flex">
                {currentArea !== 'Programmes' && (
                  <select value={programmeFilter} onChange={(e) => setProgrammeFilter(e.target.value)} className="min-w-[145px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#111A43] focus:outline-none">
                    <option value="All">Programme: All</option>
                    {catalogue.programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )}
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-[125px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#111A43] focus:outline-none">
                  <option value="All">Status: All</option>
                  {currentArea === 'Assignments' ? <><option value="draft">Draft</option><option value="published">Published</option><option value="closed">Closed</option></> : <><option value="Active">Active</option><option value="Inactive">Inactive</option></>}
                </select>
                <button type="button" onClick={resetFilters} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-[#111A43]">Reset</button>
              </div>
            </div>
          </div>

          {filterOpen && (
            <div className="fixed inset-0 z-[80] md:hidden">
              <button type="button" aria-label="Close filters" onClick={() => setFilterOpen(false)} className="absolute inset-0 w-full bg-slate-900/50" />
              <section role="dialog" aria-modal="true" aria-label={`Filter ${currentArea}`} className="absolute bottom-0 left-0 right-0 rounded-t-2xl bg-white p-5 shadow-2xl">
                <div className="mb-4 flex items-center justify-between">
                  <div><h2 className="font-bold text-[#111A43]">Filter {currentArea}</h2><p className="mt-0.5 text-xs text-slate-500">Narrow down the records shown</p></div>
                  <button type="button" onClick={() => setFilterOpen(false)} aria-label="Close filters" className="rounded-lg p-1 text-slate-500"><X size={20} /></button>
                </div>
                <div className="flex flex-col gap-3">
                  {currentArea !== 'Programmes' && (
                    <label className="text-xs font-semibold text-slate-600">Programme
                      <select value={programmeFilter} onChange={(e) => setProgrammeFilter(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-medium text-[#111A43]">
                        <option value="All">All Programmes</option>
                        {catalogue.programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </select>
                    </label>
                  )}
                  <label className="text-xs font-semibold text-slate-600">Status
                    <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm font-medium text-[#111A43]">
                      <option value="All">All Statuses</option>
                      {currentArea === 'Assignments' ? <><option value="draft">Draft</option><option value="published">Published</option><option value="closed">Closed</option></> : <><option value="Active">Active</option><option value="Inactive">Inactive</option></>}
                    </select>
                  </label>
                </div>
                <div className="mt-5 flex gap-2">
                  <button type="button" onClick={resetFilters} className="flex-1 rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700">Reset</button>
                  <button type="button" onClick={() => setFilterOpen(false)} className="flex-1 rounded-xl bg-[#111A43] px-4 py-3 text-sm font-bold text-white">Show {filtered.length} results</button>
                </div>
              </section>
            </div>
          )}

          {/* Records Table and Detail Drawer */}
          <div className="flex min-w-0 min-h-[320px] h-[min(68dvh,760px)] flex-col items-stretch gap-3 lg:min-h-[420px] lg:flex-row lg:items-stretch lg:gap-4">
            <div className="flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
              <div className="hidden min-h-0 flex-1 overflow-auto overscroll-contain md:block">
                <table className="w-full min-w-[650px] text-xs">
                  <thead className="sticky top-0 z-10 bg-[#F7F8FC] shadow-[0_1px_0_#e2e8f0]"><tr className="bg-[#F7F8FC] border-b border-slate-200 text-slate-500 font-bold uppercase text-[11px]">
                      <th className="p-3.5 text-left w-12">#</th>
                      <th className="p-3.5 text-left">Record Name / Title</th>
                      <th className="p-3.5 text-left">Code / Identifier</th>
                      <th className="p-3.5 text-left">Details</th>
                      <th className="p-3.5 text-left w-24">Status</th>
                      <th className="p-3.5 text-right w-24">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visible.map((item, index) => (
                      <tr
                        key={item.id}
                        onClick={() => setSelected(item)}
                        className={`hover:bg-slate-50/70 transition-colors cursor-pointer ${
                          selected?.id === item.id ? 'bg-red-50/40' : ''
                        }`}
                      >
                        <td className="p-3.5 text-slate-400 font-mono">{(currentPage - 1) * pageSize + index + 1}</td>
                        <td className="p-3.5">
                          <strong className="text-[#111A43] font-bold block text-sm">{item.title}</strong>
                        </td>
                        <td className="p-3.5 font-mono text-slate-600 font-semibold">{item.subtitle || '—'}</td>
                        <td className="p-3.5 text-slate-500 max-w-xs truncate">
                          {item.details.description || item.details.instructions || '—'}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              item.status === 'Active' || item.status === 'published'
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.status === 'draft'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => beginEdit(item)}
                              className="p-1.5 text-slate-400 hover:text-[#111A43] rounded"
                              title="Edit record"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              disabled={deleting}
                              onClick={() => void remove(item)}
                              className="p-1.5 text-slate-400 hover:text-[#c62839] rounded"
                              title="Delete record"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {!visible.length && !loading && (
                      <tr>
                        <td colSpan={6} className="p-12 text-center text-xs text-slate-400">
                          No matching {currentArea.toLowerCase()} records found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto overscroll-contain md:hidden">
                {loading && Array.from({length:5},(_,i)=><div key={i} className="flex animate-pulse items-center gap-3 px-3 py-4"><div className="h-10 w-10 rounded-xl bg-slate-200"/><div className="flex-1 space-y-2"><div className="h-3 w-2/3 rounded bg-slate-200"/><div className="h-2 w-1/2 rounded bg-slate-100"/></div></div>)}
                {visible.map((item,index)=>(
                  <button key={item.id} type="button" onClick={()=>setSelected(item)} className={`flex w-full min-w-0 items-center gap-3 border-l-4 px-3 py-3 text-left transition-colors ${selected?.id===item.id?'border-[#C62839] bg-rose-50':'border-transparent bg-white hover:bg-slate-50'}`}>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#111A43]/[0.06] text-[#111A43]">{currentArea==='Programmes'?<GraduationCap size={18}/>:currentArea==='Subjects'?<BookOpen size={18}/>:currentArea==='Classes'?<Users size={18}/>:<FileText size={18}/>}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[#111A43]">{item.title}</span>
                      <span className="mt-1 block truncate text-[11px] text-slate-500">{item.subtitle || item.details.description || item.details.instructions || 'No additional identifier'}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.status==='Active'||item.status==='published'?'border-emerald-100 bg-emerald-50 text-emerald-700':item.status==='draft'?'border-amber-100 bg-amber-50 text-amber-700':'border-slate-200 bg-slate-100 text-slate-600'}`}>{item.status}</span>
                      <ChevronRight size={15} className="text-slate-400"/>
                    </span>
                  </button>
                ))}
                {!loading&&!visible.length&&<p className="p-8 text-center text-sm text-slate-500">No matching {currentArea.toLowerCase()} records.</p>}
              </div>

              {/* Table Footer / Pagination */}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white p-3 text-xs text-slate-500 sm:p-4">
                <span>
                  Showing {filtered.length ? (currentPage - 1) * pageSize + 1 : 0} to{' '}
                  {Math.min(currentPage * pageSize, filtered.length)} of {filtered.length} records
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-200 text-[#111A43] disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="font-bold text-[#111A43]">
                    Page {currentPage} of {pages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage === pages}
                    onClick={() => setPage((p) => Math.min(pages, p + 1))}
                    className="p-1.5 rounded-lg border border-slate-200 text-[#111A43] disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight size={16} />
                  </button>

                  <select
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="ml-2 px-2 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-[#111A43]"
                  >
                    <option value={10}>10 / page</option>
                    <option value={25}>25 / page</option>
                    <option value={50}>50 / page</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Selected Record Aside */}
            {selected && (
              <aside className="w-full shrink-0 space-y-4 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs lg:w-80 lg:p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-[#111A43]">Record Details</h3>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="p-1 text-slate-400 hover:text-slate-600 rounded"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold">Title</span>
                  <h4 className="text-base font-extrabold text-[#111A43] mt-0.5">{selected.title}</h4>
                </div>

                <div className="space-y-2 text-xs divide-y divide-slate-100">
                  {Object.entries(selected.details).map(([key, val]) => (
                    <div key={key} className="pt-2">
                      <span className="text-slate-400 capitalize text-[10px] font-bold block">
                        {key.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[#111A43] font-semibold break-words mt-0.5 block">{val || '—'}</span>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => beginEdit(selected)}
                    className="flex-1 py-2 rounded-xl bg-[#111A43] hover:bg-[#1c2e6b] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Edit Record
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove(selected)}
                    className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-bold transition-colors cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </aside>
            )}
          </div>
        </div>
      )}

      {/* =========================================================================
          MODALS: EDIT / CREATE RECORD
          ========================================================================= */}
      {editing !== undefined && currentArea && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-lg font-black text-[#111A43]">
                {editing ? 'Edit' : 'Create'} {currentArea === 'Classes' ? 'Class' : currentArea === 'Programmes' ? 'Programme' : currentArea === 'Subjects' ? 'Subject' : currentArea === 'Assignments' ? 'Assignment' : currentArea}
              </h2>
              <button
                type="button"
                onClick={() => setEditing(undefined)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X size={18} />
              </button>
            </div>

            {(currentArea === 'Programmes' || currentArea === 'Subjects') && (
              <>
                <div>
                  <label className="block text-xs font-bold text-[#111A43] mb-1">Name</label>
                  <input
                    required
                    minLength={2}
                    maxLength={160}
                    value={form.name}
                    onChange={(e) => setForm((v) => ({ ...v, name: e.target.value }))}
                    placeholder="e.g. A-Level Programmes"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-[#111A43] focus:outline-none"
                  />
                </div>

                {currentArea === 'Programmes' && (
                  <div>
                    <label className="block text-xs font-bold text-[#111A43] mb-1">Parent programme (optional)</label>
                    <select value={form.parentCode} onChange={(e) => setForm((v) => ({ ...v, parentCode: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs">
                      <option value="">Top-level programme</option>
                      {catalogue.programmes.filter((p) => p.code !== 'JUPEB' && p.code !== 'IJMB').map((p) => <option key={p.id} value={p.code}>{p.name}</option>)}
                    </select>
                    <p className="mt-1 text-[11px] text-slate-500">Group related pathways, such as IJMB and JUPEB under A-Level.</p>
                  </div>
                )}

                {currentArea === 'Subjects' &&
                  isIjmbProgramme(catalogue.programmes.find((p) => p.id === form.programmeId)) && (
                  <div>
                    <label className="block text-xs font-bold text-[#111A43] mb-1">Code</label>
                    <input
                      required
                      minLength={2}
                      maxLength={32}
                      value={form.code}
                      onChange={(e) => setForm((v) => ({ ...v, code: e.target.value.toUpperCase() }))}
                      placeholder="e.g. IJMB-SCI-01"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono uppercase focus:ring-1 focus:ring-[#111A43] focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[#111A43] mb-1">Description</label>
                  <textarea
                    required
                    minLength={5}
                    maxLength={2000}
                    rows={3}
                    value={form.description}
                    onChange={(e) => setForm((v) => ({ ...v, description: e.target.value }))}
                    placeholder="Brief description of the curriculum or learning objectives…"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-[#111A43] focus:outline-none"
                  />
                </div>

                {currentArea === 'Subjects' && (
                  <div>
                    <label className="block text-xs font-bold text-[#111A43] mb-1">Linked Academic Programme</label>
                    <select
                      required
                      value={form.programmeId}
                      onChange={(e) => setForm((v) => ({ ...v, programmeId: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#111A43] focus:outline-none"
                    >
                      <option value="" disabled>
                        Select programme
                      </option>
                      {catalogue.programmes.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-semibold text-[#111A43] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(e) => setForm((v) => ({ ...v, active: e.target.checked }))}
                    className="w-4 h-4 text-[#c62839] rounded"
                  />
                  <span>Mark as active in institutional catalogue</span>
                </label>
              </>
            )}

            {currentArea &&
              fieldMap[currentArea]?.map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-bold text-[#111A43] mb-1">{field.label}</label>
                  {['programme', 'subject', 'student', 'mode', 'attendance', 'assignment'].includes(field.type) ? (
                    <select
                      required={!field.optional}
                      value={String(otherForm[field.key] ?? '')}
                      onChange={(e) =>
                        setOtherForm((v) => ({
                          ...v,
                          [field.key]: e.target.value,
                          ...(field.key === 'programme_id' ? { subject_id: '' } : {}),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#111A43] focus:outline-none"
                    >
                      <option value="">Select</option>
                      {(field.type === 'programme'
                        ? catalogue.programmes.map((p) => ({ value: p.id, label: p.name }))
                        : field.type === 'subject'
                        ? catalogue.subjects
                            .filter((p) => !otherForm.programme_id || p.programme_id === otherForm.programme_id)
                            .map((p) => ({ value: p.id, label: p.name }))
                        : field.type === 'student'
                        ? students.map((p) => ({ value: p.id, label: p.name }))
                        : field.type === 'mode'
                        ? ['physical', 'online'].map((v) => ({ value: v, label: v }))
                        : field.type === 'attendance'
                        ? ['present', 'absent', 'late', 'excused'].map((v) => ({ value: v, label: v }))
                        : ['draft', 'published', 'closed'].map((v) => ({ value: v, label: v }))
                      ).map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea required={!field.optional} rows={3} value={String(otherForm[field.key] ?? '')} onChange={(e) => setOtherForm((v) => ({ ...v, [field.key]: e.target.value }))} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-[#111A43]" />
                  ) : (
                    <input
                      required={!field.optional}
                      type={field.type}
                      value={String(otherForm[field.key] ?? '')}
                      onChange={(e) => setOtherForm((v) => ({ ...v, [field.key]: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-[#111A43] focus:outline-none"
                    />
                  )}
                </div>
              ))}

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(undefined)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Create/Edit Timetable Plan */}
      {planModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void savePlan();
            }}
            className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-lg font-black text-[#111A43]">
                {planEditing ? 'Edit Timetable Plan' : 'Create New Timetable Plan'}
              </h3>
              <button
                type="button"
                onClick={() => setPlanModal(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#111A43] mb-1">Academic Programme</label>
              <select
                required
                disabled={!!planEditing}
                value={planForm.programme_id}
                onChange={(e) => setPlanForm((v) => ({ ...v, programme_id: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#111A43] focus:outline-none"
              >
                <option value="">Choose programme</option>
                {catalogue.programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#111A43] mb-1">Learning Mode</label>
              <select
                disabled={!!planEditing}
                value={planForm.learning_mode}
                onChange={(e) => setPlanForm((v) => ({ ...v, learning_mode: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-[#111A43] focus:outline-none"
              >
                <option value="physical">Physical Center</option>
                <option value="online">Online Virtual Lecture</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#111A43] mb-1">Timetable Title</label>
              <input
                required
                value={planForm.title}
                onChange={(e) => setPlanForm((v) => ({ ...v, title: e.target.value }))}
                placeholder="e.g. Morning Stream - 2025/2026 Cohort"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-[#111A43] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#111A43] mb-1">Description</label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={planForm.description}
                onChange={(e) => setPlanForm((v) => ({ ...v, description: e.target.value }))}
                placeholder="Details on schedule cohort, days, and hall location…"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-[#111A43] focus:outline-none"
              />
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPlanModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={timetableSaving}
                className="px-5 py-2 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold transition-colors disabled:opacity-50"
              >
                {timetableSaving ? 'Saving…' : 'Save Timetable'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Student Picker for Attendance */}
      {studentPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl flex flex-col max-h-[80vh]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-black text-[#111A43]">Select Student from Roster</h3>
              <button
                type="button"
                onClick={() => setStudentPicker(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X size={18} />
              </button>
            </div>

            <div className="my-3">
              <input
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search by student full name…"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-1 focus:ring-[#111A43] focus:outline-none"
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {students
                .filter((x) => x.name.toLowerCase().includes(studentSearch.toLowerCase()))
                .map((student) => (
                  <button
                    key={student.id}
                    type="button"
                    onClick={() => {
                      setAttendanceStudent(student.id);
                      setStudentPicker(false);
                      setSelected(null);
                    }}
                    className="w-full p-3 flex items-center gap-3 text-left hover:bg-slate-50 transition-colors rounded-xl cursor-pointer"
                  >
                    {student.photoUrl ? (
                      <img src={student.photoUrl} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#111A43] text-white font-bold text-xs flex items-center justify-center shrink-0">
                        {student.name.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <strong className="text-xs font-bold text-[#111A43] block truncate">{student.name}</strong>
                      <span className="text-[11px] text-slate-400 block truncate">{student.programme}</span>
                    </div>
                  </button>
                ))}
              {!students.length && (
                <p className="py-8 text-center text-xs text-slate-400">No approved students found on roster.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
