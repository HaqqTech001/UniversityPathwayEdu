import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  User,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Mail,
  Phone,
  MapPin,
  GraduationCap,
  Users,
  Camera,
  Edit3,
  AlertCircle,
  FileCheck,
  Award,
  Check,
  Trash2,
  Lock,
} from 'lucide-react';
import { StudentUser } from '../../context/AuthContext';
import StudentPhotoUpload from '../StudentPhotoUpload';

interface ProfileTabViewProps {
  currentUser: StudentUser;
  onEditBiodata: () => void;
  dashboardPhoto: string | null;
}

export default function ProfileTabView({
  currentUser,
  onEditBiodata,
  dashboardPhoto,
}: ProfileTabViewProps) {
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [photoLoadFailed, setPhotoLoadFailed] = useState(false);
  useEffect(() => setPhotoLoadFailed(false), [dashboardPhoto]);
  useEffect(() => {
    if (!photoModalOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPhotoModalOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [photoModalOpen]);
  const profileInitials = useMemo(() => {
    const name = (currentUser.fullName || [currentUser.biodata.firstName, currentUser.biodata.surname].filter(Boolean).join(' ')).trim();
    const parts = name.split(/\s+/).filter(Boolean);
    return (parts.slice(0, 2).map(part => part.charAt(0)).join('') || 'SU').toUpperCase();
  }, [currentUser.fullName, currentUser.biodata.firstName, currentUser.biodata.surname]);

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white rounded-2xl border border-[#dce5f0] p-5 shadow-xs">
        <div>
          <h1 className="text-xl font-black text-[#111A43] tracking-tight">
            My Profile
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage your personal particulars, academic records, and institutional verification status
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
            <ShieldCheck size={14} className="text-emerald-600" />
            <span>Profile {currentUser.profileCompleted ? '100% Complete' : 'In Progress'}</span>
          </span>
          <button
            type="button"
            onClick={onEditBiodata}
            disabled={!currentUser.biodataEditAllowed}
            title={!currentUser.biodataEditAllowed ? 'Contact administration to request biodata editing permission' : 'Update profile details'}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#c62839] hover:bg-[#a51b2b] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <Edit3 size={14} />
            <span>Update Biodata</span>
          </button>
        </div>
      </div>

      {/* Main Profile Grid: Left column (Identity & Verification), Right column (Details Cards) */}
      <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6 items-start">
        {/* LEFT COLUMN: Photo, Identity summary & Verification Checklist */}
        <div className="space-y-6">
          {/* Profile Photo & Quick Identity Card */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 text-center shadow-xs">
            <div className="relative mx-auto h-36 w-36 sm:h-40 sm:w-40">
              <div className="h-36 w-36 overflow-hidden rounded-full border-4 border-white bg-[#14285e] text-4xl font-black text-white shadow-lg sm:h-40 sm:w-40 sm:text-5xl">
                {dashboardPhoto && !photoLoadFailed ? (
                  <img
                    src={dashboardPhoto}
                    alt={currentUser.fullName}
                    onError={() => setPhotoLoadFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#14285e] to-[#263f83]" aria-label={`${profileInitials} profile initials`}>
                    <span>{profileInitials}</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(true)}
                className="absolute bottom-0 right-0 p-2 rounded-full bg-[#c62839] hover:bg-[#a51b2b] text-white shadow-md transition-colors cursor-pointer"
                title="Change passport photograph"
                aria-label="Change photo"
              >
                <Camera size={15} />
              </button>
            </div>

            <h2 className="mt-4 text-lg font-black text-[#111A43] truncate">
              {currentUser.fullName}
            </h2>
            <p className="text-xs font-mono font-bold text-[#111A43] mt-0.5">
              Student ID: <span className="text-[#c62839] font-black">{currentUser.studentId || currentUser.regNumber || 'Pending'}</span>
            </p>
            <span className="inline-block mt-2 px-3 py-1 rounded-full bg-[#eef3ff] text-[#2456a0] text-xs font-bold">
              {currentUser.application?.programme || currentUser.biodata.targetExam || 'Programme Not Selected'}
            </span>

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setPhotoModalOpen(true)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#111A43] transition-colors cursor-pointer"
              >
                Change Photo
              </button>
            </div>
            <p className="mt-2 text-[10px] text-slate-400">
              Passport photograph · JPG or PNG, max 2MB
            </p>
          </div>

          {/* Account Verification Checklist */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <ShieldCheck size={18} className="text-[#c62839]" />
              <h3 className="text-sm font-extrabold text-[#111A43]">
                Account Verification
              </h3>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center ${currentUser.isEmailVerified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                    {currentUser.isEmailVerified ? <Check size={12} strokeWidth={3} /> : <Clock size={12} />}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">Email Address</span>
                </div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${currentUser.isEmailVerified ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'}`}>
                  {currentUser.isEmailVerified ? 'Verified' : 'Pending'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center ${currentUser.phone ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                    {currentUser.phone ? <Check size={12} strokeWidth={3} /> : <Clock size={12} />}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">Phone Contact</span>
                </div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${currentUser.phone ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'}`}>
                  {currentUser.phone ? 'Provided' : 'Pending'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center ${currentUser.application?.status === 'approved' ? 'bg-emerald-100 text-emerald-700' : currentUser.application ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-500'}`}>
                    {currentUser.application?.status === 'approved' ? <Check size={12} strokeWidth={3} /> : <Clock size={12} />}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">Identity Documents</span>
                </div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${currentUser.application?.status === 'approved' ? 'text-emerald-700 bg-emerald-50' : currentUser.application ? 'text-blue-700 bg-blue-50' : 'text-slate-500 bg-slate-100'}`}>
                  {currentUser.application?.status === 'approved' ? 'Verified' : currentUser.application ? 'Under Review' : 'Not Submitted'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center ${currentUser.profileCompleted ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                    {currentUser.profileCompleted ? <Check size={12} strokeWidth={3} /> : <Clock size={12} />}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">Student Biodata</span>
                </div>
                <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${currentUser.profileCompleted ? 'text-emerald-700 bg-emerald-50' : 'text-amber-700 bg-amber-50'}`}>
                  {currentUser.profileCompleted ? 'Completed' : 'Incomplete'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Particulars Cards */}
        <div className="space-y-6">
          {/* Personal Information */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-red-50 text-[#c62839]">
                  <User size={18} />
                </span>
                <h3 className="text-sm font-extrabold text-[#111A43]">
                  Personal Particulars
                </h3>
              </div>
              <button
                type="button"
                onClick={onEditBiodata}
                disabled={!currentUser.biodataEditAllowed}
                className="text-xs font-bold text-[#c62839] hover:underline disabled:opacity-40"
              >
                Edit
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-y-4 gap-x-6 text-xs">
              <div>
                <span className="text-slate-400 font-medium block">Full Name</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.fullName}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Date of Birth</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.dateOfBirth || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Gender</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.gender || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Nationality</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  Nigerian
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">State of Origin</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.stateOfOrigin || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Local Government Area</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.lga || '—'}
                </strong>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <span className="text-slate-400 font-medium block">Residential Address</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.address || '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* Contact Details */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-blue-50 text-[#2456a0]">
                  <Mail size={18} />
                </span>
                <h3 className="text-sm font-extrabold text-[#111A43]">
                  Contact Information
                </h3>
              </div>
              <button
                type="button"
                onClick={onEditBiodata}
                disabled={!currentUser.biodataEditAllowed}
                className="text-xs font-bold text-[#c62839] hover:underline disabled:opacity-40"
              >
                Edit
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-6 text-xs">
              <div>
                <span className="text-slate-400 font-medium block">Primary Email</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.email}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Mobile Phone Number</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.phone || currentUser.phone || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">WhatsApp Contact</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.whatsappPhone || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Emergency Contact Phone</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.guardianPhone || '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* Educational Background & Target Pathway */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-emerald-50 text-emerald-700">
                  <GraduationCap size={18} />
                </span>
                <h3 className="text-sm font-extrabold text-[#111A43]">
                  Educational Pathway & Goals
                </h3>
              </div>
              <button
                type="button"
                onClick={onEditBiodata}
                disabled={!currentUser.biodataEditAllowed}
                className="text-xs font-bold text-[#c62839] hover:underline disabled:opacity-40"
              >
                Edit
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-6 text-xs">
              <div>
                <span className="text-slate-400 font-medium block">Previous Secondary School</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.previousSchool || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Enrolled Programme</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.application?.programme || currentUser.biodata.targetExam || 'Not Enrolled'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Target Higher Institution</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.targetInstitution || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Target Course of Study</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.targetCourse || '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* Guardian / Sponsor Information */}
          <div className="bg-white rounded-2xl border border-[#dce5f0] p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-purple-50 text-purple-700">
                  <Users size={18} />
                </span>
                <h3 className="text-sm font-extrabold text-[#111A43]">
                  Guardian & Sponsor Details
                </h3>
              </div>
              <button
                type="button"
                onClick={onEditBiodata}
                disabled={!currentUser.biodataEditAllowed}
                className="text-xs font-bold text-[#c62839] hover:underline disabled:opacity-40"
              >
                Edit
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-y-4 gap-x-6 text-xs">
              <div>
                <span className="text-slate-400 font-medium block">Guardian Full Name</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.guardianName || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Relationship</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.guardianRelationship || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Guardian Contact Phone</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.guardianPhone || '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 font-medium block">Guardian Residential Address</span>
                <strong className="text-[#111A43] font-bold text-sm block mt-0.5">
                  {currentUser.biodata.guardianAddress || currentUser.biodata.address || '—'}
                </strong>
              </div>
            </div>
          </div>

          {/* Security & Verification Tip Banner */}
          <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5 flex items-start gap-3.5">
            <ShieldCheck size={20} className="text-[#2456a0] shrink-0 mt-0.5" />
            <div className="text-xs text-[#1e3a6a] leading-relaxed">
              <strong className="font-bold block mb-0.5">Official Verification Notice</strong>
              All particulars are verified against your original educational certificates during physical clearance. Ensure your names correspond strictly with your O'Level certificates and National Identity records.
            </div>
          </div>
        </div>
      </div>

      {/* Viewport-contained profile photo upload dialog */}
      {photoModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-black/60 p-2 backdrop-blur-xs sm:p-4"
          style={{
            width: '100vw',
            height: '100dvh',
            paddingTop: 'max(8px, env(safe-area-inset-top))',
            paddingBottom: 'max(8px, env(safe-area-inset-bottom))',
            paddingLeft: 'max(8px, env(safe-area-inset-left))',
            paddingRight: 'max(8px, env(safe-area-inset-right))',
          }}
          onMouseDown={event => {
            if (event.target === event.currentTarget) setPhotoModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="student-photo-dialog-title"
            className="relative w-full min-w-0 max-w-lg overflow-hidden rounded-2xl bg-white p-3 shadow-2xl sm:p-5"
            style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 16px)' }}
            onMouseDown={event => event.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-3 px-1">
              <h2 id="student-photo-dialog-title" className="text-sm font-extrabold text-[#111A43]">Update profile photograph</h2>
              <button type="button" aria-label="Close photo upload" onClick={() => setPhotoModalOpen(false)} className="shrink-0 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">✕</button>
            </div>
            <StudentPhotoUpload fullName={currentUser.fullName} email={currentUser.email} compact />
            <div className="mt-3 border-t border-slate-100 pt-3 text-right">
              <button type="button" onClick={() => setPhotoModalOpen(false)} className="rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200">Done</button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
