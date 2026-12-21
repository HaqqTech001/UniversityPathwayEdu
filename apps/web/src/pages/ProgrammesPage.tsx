import React, { useState } from 'react';
import {
  GraduationCap,
  BookOpen,
  Landmark,
  CheckCircle2,
  ArrowRight,
  ChevronRight,
  Award,
  Users,
  FileCheck,
} from 'lucide-react';
import ScrollReveal from '../components/ScrollReveal';

interface PageProps {
  onNavigate: (path: string) => void;
}

export default function ProgrammesPage({ onNavigate }: PageProps) {
  const [activeTab, setActiveTab] = useState<'all' | 'alevel' | 'olevel' | 'jamb' | 'private'>('all');

  // UPEC's public catalogue contains only its four confirmed offerings.
  const programmes = [
    {
      id: 'alevel',
      category: 'alevel',
      title: 'A-Level Programmes',
      badge: 'Advanced Level Preparation · IJMB & JUPEB',
      icon: Landmark,
      badgeColor: 'bg-[#d5a75b]',
      image: 'https://images.pexels.com/photos/6684358/pexels-photo-6684358.jpeg?auto=compress&cs=tinysrgb&w=1800',
      description: 'Prepare for advanced-level examinations through structured subject teaching, guided study and examination practice.',
      highlights: ['IJMB (Interim Joint Matriculation Board)', 'JUPEB (Joint Universities Preliminary Examinations Board)', 'Subject-combination guidance and academic support', 'Guidance on Direct Entry progression'],
      duration: 'Programme schedule confirmed by admissions',
      feeInfo: 'A-Level fees have not yet been published. Contact admissions for the approved fee schedule.',
    },
    {
      id: 'olevel',
      category: 'olevel',
      title: 'SSCE Coaching (WAEC, NECO & NABTEB)',
      badge: 'Secondary Examination Preparation',
      icon: BookOpen,
      badgeColor: 'bg-[#0b1a42]',
      image: 'https://images.pexels.com/photos/6683675/pexels-photo-6683675.jpeg?auto=compress&cs=tinysrgb&w=1800',
      description: 'Structured coaching for candidates preparing for WAEC, NECO and NABTEB, with Science, Arts and Social Science study tracks.',
      highlights: ['Regular Programme: 8:00 a.m. – 6:00 p.m.', 'After-School Programme: 4:00 p.m. – 6:00 p.m.', 'Science, Arts and Social Science tracks', 'Science practical included in the Regular Programme Science fee', 'Subject revision, assessments and mock examinations'],
      duration: 'Monthly coaching',
      feeInfo: 'Regular Programme: ₦55,000/month (all tracks; Science includes practical). After-School Programme: ₦35,000/month (all tracks).',
    },
    {
      id: 'jamb',
      category: 'jamb',
      title: 'JAMB (UTME) Coaching',
      badge: 'University Entrance Preparation',
      icon: GraduationCap,
      badgeColor: 'bg-[#c62839]',
      image: 'https://images.pexels.com/photos/35571660/pexels-photo-35571660.jpeg?auto=compress&cs=tinysrgb&w=1800',
      description: 'Prepare for the Unified Tertiary Matriculation Examination with subject-focused teaching, past-question analysis and CBT practice.',
      highlights: ['Full-Time Coaching: 8:00 a.m. – 6:00 p.m.', 'After-School Coaching: 4:00 p.m. – 6:00 p.m.', 'UTME subject-combination guidance', 'Complete syllabus coverage, mock CBT and examination strategies'],
      duration: 'Monthly coaching',
      feeInfo: 'Regular Programme: ₦55,000/month. After-School Programme: ₦35,000/month.',
    },
    {
      id: 'private',
      category: 'private',
      title: 'Private Tutoring',
      badge: 'Flexible Academic Support',
      icon: Users,
      badgeColor: 'bg-[#111A43]',
      image: 'https://images.pexels.com/photos/5940710/pexels-photo-5940710.jpeg?auto=compress&cs=tinysrgb&w=2200',
      description: 'Personalised academic support through home lessons or private lessons delivered at the Pathway centre.',
      highlights: ['Home Lesson: three sessions per week', 'Private Lesson at Pathway: regular schedule', 'Individual learning support'],
      duration: 'Regular sessions at Pathway; home lessons three times weekly',
      feeInfo: 'Home Lesson: ₦100,000 (three times a week). Private Lesson at Pathway: ₦85,000 (regular schedule).',
    },
  ];

  const filtered = activeTab === 'all'
    ? programmes
    : programmes.filter((p) => p.category === activeTab);

  return (
    <main className="w-full bg-white text-[#0b1a42]">
      {/* =========================================================================
          HERO BANNER
          ========================================================================= */}
      <section className="relative isolate bg-[#08163b] text-white overflow-hidden py-16 sm:py-20">
        <div className="absolute inset-0 z-0">
          <img
            src="https://images.pexels.com/photos/5940708/pexels-photo-5940708.jpeg?auto=compress&cs=tinysrgb&w=2200"
            alt="Students studying together in a university setting"
            className="w-full h-full object-cover object-[80%_center] opacity-35 lg:opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08163b] via-[#08163b]/95 to-[#08163b]/40" />
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8">
          <nav className="flex items-center gap-2 text-xs font-semibold text-slate-300 mb-4">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="hover:text-white transition-colors"
            >
              Home
            </button>
            <ChevronRight size={13} className="text-slate-400" />
            <span className="text-[#f0bb5b]">Programmes</span>
          </nav>

          <h1 className="font-serif text-4xl sm:text-5xl lg:text-6xl font-black text-white leading-tight">
            Our Programmes
          </h1>
          <p className="mt-3 text-base sm:text-xl text-[#f0bb5b] font-medium tracking-wide">
            Academic Pathways for Every Goal
          </p>
        </div>
      </section>

      {/* =========================================================================
          FILTER BAR & PROGRAMMES
          ========================================================================= */}
      <section className="py-20 max-w-7xl mx-auto px-5 sm:px-8">
        <div className="mb-12">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <p className="text-[#c62839] text-xs font-extrabold uppercase tracking-widest inline-flex items-center gap-2">
              <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
              EXPLORE OUR PROGRAMMES
              <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-extrabold text-[#0b1a42] mt-2">
              Choose the Pathway Suited to Your Ambition
            </h2>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3">
            {[
              { id: 'all', label: 'All Programmes' },
              { id: 'alevel', label: 'A-Level (IJMB & JUPEB)' },
              { id: 'olevel', label: "O'Level" },
              { id: 'jamb', label: 'JAMB' },
              { id: 'private', label: 'Private Tutoring' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-5 py-2.5 rounded-full text-xs sm:text-sm font-bold transition-all shadow-xs ${
                  activeTab === tab.id
                    ? 'bg-[#c62839] text-white shadow-md shadow-[#c62839]/20'
                    : 'bg-slate-100 hover:bg-slate-200 text-[#0b1a42]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Programme Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {filtered.map((item, idx) => {
            const Icon = item.icon;
            return (
              <ScrollReveal key={item.id} from="up" delay={(idx % 2) * 120}>
                <article
                  id={item.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col scroll-mt-28 h-full relative"
                >
                  {/* Header Photo */}
                  <div className="relative h-56 rounded-t-2xl overflow-hidden bg-slate-100">
                    <img
                      src={item.image}
                      alt={`${item.title} preparation and learning`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                    <div className="absolute top-4 left-4 bg-white/95 backdrop-blur px-3 py-1.5 rounded-full text-[11px] font-extrabold text-[#c62839] shadow-sm uppercase tracking-wider">
                      {item.badge}
                    </div>
                  </div>

                  {/* Floating Icon (Out of image overflow, fully visible badge) */}
                  <div className={`absolute top-56 -translate-y-1/2 right-6 z-20 w-14 h-14 rounded-2xl ${item.badgeColor} text-white flex items-center justify-center shadow-lg border-4 border-white`}>
                    <Icon size={26} />
                  </div>

                  {/* Content */}
                  <div className="pt-8 p-7 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-serif text-2xl font-extrabold text-[#0b1a42] mb-3">
                        {item.title}
                      </h3>
                      <p className="text-slate-600 text-sm leading-relaxed mb-6">
                        {item.description}
                      </p>

                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#0b1a42] mb-3">
                        Key Highlights:
                      </h4>
                      <ul className="space-y-2 mb-6">
                        {item.highlights.map((highlight) => (
                          <li key={highlight} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-slate-700">
                            <CheckCircle2 size={16} className="text-[#c62839] shrink-0 mt-0.5" />
                            <span>{highlight}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-6 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
                      <div className="text-xs">
                        <span className="text-slate-400 block font-medium">Duration:</span>
                        <strong className="text-[#0b1a42]">{item.duration}</strong>
                        <span className="text-slate-500 block mt-2 font-medium">Fees:</span>
                        <strong className="text-[#0b1a42] leading-relaxed">{item.feeInfo}</strong>
                      </div>
                      <button
                        type="button"
                        onClick={() => { if (item.id === 'private') { onNavigate('/student/portal#services'); return; } window.sessionStorage.setItem('upec_selected_programme', item.title); onNavigate('/apply'); }}
                        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#c62839] hover:bg-[#b01f30] text-white text-xs sm:text-sm font-bold shadow-md transition-all"
                      >
                        Apply Now <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              </ScrollReveal>
            );
          })}
        </div>
      </section>

      {/* =========================================================================
          SECTION: WHY OUR PROGRAMMES STAND OUT
          ========================================================================= */}
      <section className="py-20 bg-[#f8fafd] border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="text-center max-w-3xl mx-auto mb-14">
            <p className="text-[#c62839] text-xs font-extrabold uppercase tracking-widest inline-flex items-center gap-2">
              <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
              ADVANTAGE
              <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-extrabold text-[#0b1a42] mt-2">
              Why Our Programmes Stand Out
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                title: 'Experienced Tutors',
                desc: 'Subject tutors with deep familiarity with JAMB, WAEC & university testing patterns.',
                icon: Users,
                color: 'bg-red-50 text-[#c62839]',
              },
              {
                title: 'Updated Materials',
                desc: 'Current syllabi, past question compilations, and contemporary mock exams.',
                icon: BookOpen,
                color: 'bg-blue-50 text-[#0b1a42]',
              },
              {
                title: 'Regular Assessments',
                desc: 'Weekly performance tracking and CBT simulations to build speed and accuracy.',
                icon: FileCheck,
                color: 'bg-amber-50 text-[#d5a75b]',
              },
              {
                title: 'Personalised Support',
                desc: 'One-on-one consultation on subject combinations, course eligibility, and cut-offs.',
                icon: Award,
                color: 'bg-red-50 text-[#c62839]',
              },
            ].map((feature) => {
              const Icon = feature.icon;
              return (
                <div key={feature.title} className="p-6 rounded-2xl bg-white border border-slate-200 text-center shadow-xs">
                  <div className={`w-13 h-13 mx-auto rounded-2xl flex items-center justify-center mb-4 ${feature.color}`}>
                    <Icon size={24} />
                  </div>
                  <h3 className="font-serif text-base font-bold text-[#0b1a42] mb-1.5">{feature.title}</h3>
                  <p className="text-slate-600 text-xs leading-relaxed">{feature.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* =========================================================================
          CTA BANNER
          ========================================================================= */}
      <section className="bg-[#08163b] text-white py-16">
        <div className="max-w-4xl mx-auto px-5 text-center space-y-5">
          <h2 className="font-serif text-3xl sm:text-4xl font-extrabold">
            Not Sure Which Programme is Right for You?
          </h2>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed max-w-2xl mx-auto">
            Speak with our experienced academic advisors for free guidance on subject combinations, direct entry eligibility, and admission requirements.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="inline-flex items-center gap-2 px-8 py-3.5 rounded-full bg-[#c62839] hover:bg-[#b01f30] text-white text-sm font-bold shadow-lg transition-all"
            >
              Get a Free Consultation <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
