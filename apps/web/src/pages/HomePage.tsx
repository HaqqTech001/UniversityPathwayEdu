import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  GraduationCap,
  TrendingUp,
  Users,
  ShieldCheck,
  Check,
  Play,
  ChevronLeft,
  ChevronRight,
  Globe2,
  Landmark,
  FileText,
  Award,
  Settings,
  Heart,
} from 'lucide-react';
import ExamLogosStrip from '../components/ExamLogosStrip';
import UniversityPathwayLogo from '../components/UniversityPathwayLogo';
import ScrollReveal from '../components/ScrollReveal';
import AboutTourVideo from '../components/AboutTourVideo';

interface HomePageProps {
  onNavigate?: (path: string) => void;
}


export default function HomePage({ onNavigate }: HomePageProps) {
  const [isVideoModalOpen, setIsVideoModalOpen] = useState(false);
  const [activeHeroSlide, setActiveHeroSlide] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setActiveHeroSlide((current) => (current + 1) % 4), 8200);
    return () => window.clearInterval(timer);
  }, []);

  const handleNav = (path: string) => {
    if (onNavigate) {
      onNavigate(path);
    } else {
      window.location.href = path;
    }
  };

  return (
    <main className="w-full overflow-hidden bg-white">
      {/* =========================================================================
          SECTION C: HERO SECTION
          ========================================================================= */}
      <section className="upec-hero relative isolate min-h-[760px] overflow-hidden bg-[#08163b] text-white lg:min-h-[760px]">
        <div className="upec-hero-pattern" aria-hidden="true"><span/><span/><span/><span/></div>
        <div className="upec-hero-glow upec-hero-glow--one" aria-hidden="true"/><div className="upec-hero-glow upec-hero-glow--two" aria-hidden="true"/>
        <div className="relative z-10 mx-auto flex min-h-[760px] max-w-7xl flex-col justify-center px-5 pb-16 pt-14 sm:px-8 lg:py-16">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-7">
            <div className="lg:col-span-6 xl:col-span-6">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#f0bb5b]/35 bg-white/[0.07] px-4 py-2 text-[10px] font-extrabold uppercase tracking-[.2em] text-[#f6c66e] backdrop-blur"><span className="h-2 w-2 animate-pulse rounded-full bg-[#f0bb5b]"/>Welcome to University Pathway</div>
              <h1 className="max-w-2xl font-serif text-[clamp(2.65rem,5.3vw,4.8rem)] font-extrabold leading-[1.04] tracking-tight text-white">Your Ambition.<br/>Our Guidance.<br/><span className="bg-gradient-to-r from-[#f8d991] via-[#f0bb5b] to-[#d5a75b] bg-clip-text text-transparent">Your Future.</span></h1>
              <p className="mt-6 max-w-xl text-sm leading-8 text-slate-200 sm:text-base">From examination preparation to university admission pathways, we help learners move forward with expert teaching, personalised guidance and opportunities that reach beyond the classroom.</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <button type="button" onClick={()=>handleNav('/apply')} className="inline-flex items-center gap-3 rounded-full bg-[#c62839] px-7 py-4 text-sm font-extrabold text-white shadow-xl shadow-[#c62839]/25 transition hover:-translate-y-1 hover:bg-[#b01f30]">Apply / Register Now <ArrowRight size={17}/></button>
                <button type="button" onClick={()=>handleNav('/programmes')} className="inline-flex items-center gap-3 rounded-full border border-white/25 bg-white/[0.08] px-7 py-4 text-sm font-bold text-white backdrop-blur transition hover:-translate-y-1 hover:bg-white/15">Explore Programmes <ArrowRight size={17}/></button>
              </div>
              <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 border-t border-white/15 pt-6 text-xs font-semibold text-slate-200"><span className="inline-flex items-center gap-2"><GraduationCap size={16} className="text-[#f0bb5b]"/>Expert tutors</span><span className="inline-flex items-center gap-2"><Award size={16} className="text-[#f0bb5b]"/>Focused preparation</span><span className="inline-flex items-center gap-2"><ShieldCheck size={16} className="text-[#f0bb5b]"/>Student-first support</span></div>
            </div>
            <div className="relative mx-auto w-full max-w-[570px] lg:col-span-6 lg:max-w-none">
              <div className="upec-hero-frame">
                <div className="upec-hero-frame__inner">
                  <div className="upec-hero-slides" aria-label="University Pathway learning experiences">
                    <figure className={`upec-hero-slide ${activeHeroSlide === 0 ? "is-active" : ""}`}><img src="https://images.pexels.com/photos/35545648/pexels-photo-35545648.jpeg?auto=compress&cs=tinysrgb&w=2200" alt="A teacher supporting students during an African classroom lesson" fetchPriority="high"/><figcaption><span className="upec-hero-tag tag-gold"><GraduationCap size={13}/> Learning without limits</span><h2>Experience exclusive learning</h2><p>Support that turns ambition into confident progress.</p></figcaption></figure>
                    <figure className={`upec-hero-slide ${activeHeroSlide === 1 ? "is-active" : ""}`}><img src="https://images.pexels.com/photos/5940827/pexels-photo-5940827.jpeg?auto=compress&cs=tinysrgb&w=2200" alt="University students participating in a lecture" loading="eager"/><figcaption><span className="upec-hero-tag tag-crimson"><Users size={13}/> Guided by experts</span><h2>Learn with purpose</h2><p>Engaging lessons, dedicated tutors and personal attention.</p></figcaption></figure>
                    <figure className={`upec-hero-slide ${activeHeroSlide === 2 ? "is-active" : ""}`}><img src="https://images.pexels.com/photos/5940711/pexels-photo-5940711.jpeg?auto=compress&cs=tinysrgb&w=2200" alt="An African university student studying on a laptop in a bright modern library" loading="eager"/><figcaption><span className="upec-hero-tag tag-blue"><Award size={13}/> Ready for what is next</span><h2>Prepare for your next chapter</h2><p>Build the knowledge and confidence to reach further.</p></figcaption></figure>
                    <figure className={`upec-hero-slide ${activeHeroSlide === 3 ? "is-active" : ""}`}><img src="https://images.pexels.com/photos/8199145/pexels-photo-8199145.jpeg?auto=compress&cs=tinysrgb&w=2200" alt="A student following an online lesson on a laptop" loading="eager"/><figcaption><span className="upec-hero-tag tag-violet"><Globe2 size={13}/> Pathways to opportunity</span><h2>Discover your possibilities</h2><p>Explore local and international academic pathways.</p></figcaption></figure>
                  </div>
                  <div className="upec-hero-frame__ornament" aria-hidden="true"/>
                  <div className="upec-hero-controls" role="group" aria-label="Choose hero image">{[0,1,2,3].map(index => <button key={index} type="button" aria-label={`Show hero image ${index + 1}`} aria-pressed={activeHeroSlide === index} onClick={() => setActiveHeroSlide(index)} className={activeHeroSlide === index ? "is-active" : ""}/>)}</div>
                </div>
              </div>
              
              <div className="pointer-events-none absolute -right-3 top-8 hidden h-20 w-20 rounded-full border border-[#f0bb5b]/35 bg-[#d5a75b]/10 backdrop-blur md:block"><div className="absolute inset-3 rounded-full border border-dashed border-[#f0bb5b]/60"/></div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION D: OVERLAPPING INFORMATION STRIP (QUALITATIVE STRENGTHS)
          ========================================================================= */}
      <section className="relative z-20 -mt-10 sm:-mt-14 max-w-6xl mx-auto px-5 sm:px-8">
        <ScrollReveal from="up" delay={100}>
          <div className="bg-white rounded-2xl shadow-[0_15px_45px_rgba(11,26,66,0.12)] border border-slate-100 p-6 sm:p-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-0 lg:divide-x divide-slate-100">
          {/* Stat 1: Dedicated Guidance */}
          <button
            type="button"
            onClick={() => handleNav('/about')}
            className="flex items-center gap-4 lg:px-6 first:pl-2 text-left hover:bg-slate-50/80 rounded-xl p-2 transition-colors cursor-pointer group"
          >
            <div className="w-13 h-13 rounded-full bg-[#fbebee] flex items-center justify-center text-[#c62839] shrink-0 group-hover:bg-[#c62839] group-hover:text-white transition-colors">
              <Users size={24} />
            </div>
            <div>
              <p className="font-serif text-xl font-black text-[#0b1a42] leading-tight group-hover:text-[#c62839] transition-colors">Dedicated</p>
              <p className="text-xs text-slate-500 font-semibold mt-0.5">Academic Guidance</p>
            </div>
          </button>

          {/* Stat 2: Rigorous Prep */}
          <button
            type="button"
            onClick={() => handleNav('/programmes')}
            className="flex items-center gap-4 lg:px-6 text-left hover:bg-slate-50/80 rounded-xl p-2 transition-colors cursor-pointer group"
          >
            <div className="w-13 h-13 rounded-full bg-amber-50 flex items-center justify-center text-[#d5a75b] shrink-0 group-hover:bg-[#d5a75b] group-hover:text-white transition-colors">
              <Award size={24} />
            </div>
            <div>
              <p className="font-serif text-xl font-black text-[#0b1a42] leading-tight group-hover:text-[#c62839] transition-colors">Rigorous</p>
              <p className="text-xs text-slate-500 font-semibold mt-0.5">Exam Preparation</p>
            </div>
          </button>

          {/* Stat 3: Structured Pathways */}
          <button
            type="button"
            onClick={() => handleNav('/programmes')}
            className="flex items-center gap-4 lg:px-6 text-left hover:bg-slate-50/80 rounded-xl p-2 transition-colors cursor-pointer group"
          >
            <div className="w-13 h-13 rounded-full bg-amber-50/80 flex items-center justify-center text-[#d5a75b] shrink-0 group-hover:bg-[#d5a75b] group-hover:text-white transition-colors">
              <Landmark size={24} />
            </div>
            <div>
              <p className="font-serif text-xl font-black text-[#0b1a42] leading-tight group-hover:text-[#c62839] transition-colors">Structured</p>
              <p className="text-xs text-slate-500 font-semibold mt-0.5">Academic Pathways</p>
            </div>
          </button>

          {/* Stat 4: Committed Support */}
          <button
            type="button"
            onClick={() => handleNav('/contact')}
            className="flex items-center gap-4 lg:px-6 last:pr-2 text-left hover:bg-slate-50/80 rounded-xl p-2 transition-colors cursor-pointer group"
          >
            <div className="w-13 h-13 rounded-full bg-[#fbebee] flex items-center justify-center text-[#c62839] shrink-0 group-hover:bg-[#c62839] group-hover:text-white transition-colors">
              <ShieldCheck size={24} />
            </div>
            <div>
              <p className="font-serif text-xl font-black text-[#0b1a42] leading-tight group-hover:text-[#c62839] transition-colors">Committed</p>
              <p className="text-xs text-slate-500 font-semibold mt-0.5">Educational Support</p>
            </div>
          </button>
        </div>
      </ScrollReveal>
    </section>

      {/* =========================================================================
          SECTION E: OUR PROGRAMMES SECTION
          ========================================================================= */}
      <section id="programmes" className="py-20 lg:py-24 max-w-7xl mx-auto px-5 sm:px-8">
        {/* Section Header */}
        <ScrollReveal from="up">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div>
              <p className="text-[#c62839] text-xs font-extrabold uppercase tracking-widest flex items-center gap-2">
                <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
                OUR PROGRAMMES
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-extrabold text-[#0b1a42] mt-2">
                Academic Pathways for a <span className="text-[#c62839]">Brighter Future</span>
              </h2>
              <p className="text-slate-600 text-sm sm:text-base mt-3 max-w-2xl leading-relaxed">
                We offer comprehensive coaching and consultation services for various examinations and academic pathways in Nigeria and abroad.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleNav('/programmes')}
              className="self-start md:self-end shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-[#c62839] text-[#c62839] hover:bg-[#c62839] hover:text-white text-sm font-bold transition-colors cursor-pointer"
            >
              View All Programmes <ArrowRight size={15} />
            </button>
          </div>
        </ScrollReveal>

        {/* 4 Cards Grid matching mockup */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Card 1: JAMB (UTME) */}
          <ScrollReveal from="up" delay={50}>
            <article
              onClick={() => handleNav('/programmes#jamb')}
              className="group bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col cursor-pointer h-full relative"
            >
              {/* Image Region (clipped to rounded top) */}
              <div className="relative h-44 rounded-t-2xl overflow-hidden bg-slate-100">
                <img
                  src="https://images.pexels.com/photos/5940708/pexels-photo-5940708.jpeg?auto=compress&cs=tinysrgb&w=2200"
                  alt="A student writing answers on a multiple-choice examination sheet"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  loading="lazy"
                />
              </div>
              {/* Overlapping Round Badge in Red (Full circle visible, zero clipping) */}
              <div className="absolute top-44 -translate-y-1/2 left-6 z-20 w-12 h-12 rounded-full bg-[#c62839] text-white flex items-center justify-center shadow-lg border-[3px] border-white">
                <GraduationCap size={22} />
              </div>
              <div className="pt-8 p-6 flex flex-col flex-1">
                <h3 className="font-serif text-[18px] font-extrabold text-[#0b1a42] mb-2 group-hover:text-[#c62839] transition-colors">
                  JAMB (UTME)
                </h3>
                <p className="text-slate-600 text-[13px] leading-relaxed mb-6 flex-1">
                  Comprehensive coaching for UTME with experienced tutors and proven strategies.
                </p>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#c62839] group-hover:gap-2 transition-all text-left">
                  Learn More <ArrowRight size={14} />
                </div>
              </div>
            </article>
          </ScrollReveal>

          {/* Card 2: O'Level Programmes */}
          <ScrollReveal from="up" delay={100}>
            <article
              onClick={() => handleNav('/programmes#olevel')}
              className="group bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col cursor-pointer h-full relative"
            >
              {/* Image Region (clipped to rounded top) */}
              <div className="relative h-44 rounded-t-2xl overflow-hidden bg-slate-100">
                <img
                  src="https://images.pexels.com/photos/6683675/pexels-photo-6683675.jpeg?auto=compress&cs=tinysrgb&w=2200"
                  alt="Students writing examination papers in a well-lit classroom"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  loading="lazy"
                />
              </div>
              {/* Overlapping Round Badge in Navy (Full circle visible, zero clipping) */}
              <div className="absolute top-44 -translate-y-1/2 left-6 z-20 w-12 h-12 rounded-full bg-[#0b1a42] text-white flex items-center justify-center shadow-lg border-[3px] border-white">
                <FileText size={20} />
              </div>
              <div className="pt-8 p-6 flex flex-col flex-1">
                <h3 className="font-serif text-[18px] font-extrabold text-[#0b1a42] mb-2 group-hover:text-[#c62839] transition-colors">
                  O’Level Programmes
                </h3>
                <p className="text-slate-600 text-[13px] leading-relaxed mb-6 flex-1">
                  • WAEC, NECO, NABTEB preparation with excellent learning support.
                </p>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#c62839] group-hover:gap-2 transition-all text-left">
                  Learn More <ArrowRight size={14} />
                </div>
              </div>
            </article>
          </ScrollReveal>

          {/* Card 3: A'Level Programmes */}
          <ScrollReveal from="up" delay={150}>
            <article
              onClick={() => handleNav('/programmes#alevel')}
              className="group bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col cursor-pointer h-full relative"
            >
              {/* Image Region (clipped to rounded top) */}
              <div className="relative h-44 rounded-t-2xl overflow-hidden bg-slate-100">
                <img
                  src="https://images.pexels.com/photos/16420257/pexels-photo-16420257.jpeg?auto=compress&cs=tinysrgb&w=2200"
                  alt="African students collaborating on exam preparation with a laptop"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  loading="lazy"
                />
              </div>
              {/* Overlapping Round Badge in Gold (Full circle visible, zero clipping) */}
              <div className="absolute top-44 -translate-y-1/2 left-6 z-20 w-12 h-12 rounded-full bg-[#d5a75b] text-white flex items-center justify-center shadow-lg border-[3px] border-white">
                <Landmark size={20} />
              </div>
              <div className="pt-8 p-6 flex flex-col flex-1">
                <h3 className="font-serif text-[18px] font-extrabold text-[#0b1a42] mb-2 group-hover:text-[#c62839] transition-colors">
                  A’Level Programmes
                </h3>
                <p className="text-slate-600 text-[13px] leading-relaxed mb-6 flex-1">
                  • JUPEB, IJMB, NABTEB A’Level, Cambridge and other advanced level programmes.
                </p>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#c62839] group-hover:gap-2 transition-all text-left">
                  Learn More <ArrowRight size={14} />
                </div>
              </div>
            </article>
          </ScrollReveal>

          {/* Card 4: International Exams */}
          <ScrollReveal from="up" delay={200}>
            <article
              onClick={() => handleNav('/programmes#international')}
              className="group bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1 flex flex-col cursor-pointer h-full relative"
            >
              {/* Image Region (clipped to rounded top) */}
              <div className="relative h-44 rounded-t-2xl overflow-hidden bg-slate-100">
                <img
                  src="https://images.pexels.com/photos/8199257/pexels-photo-8199257.jpeg?auto=compress&cs=tinysrgb&w=2200"
                  alt="Students using computers and headsets in a learning environment"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  loading="lazy"
                />
              </div>
              {/* Overlapping Round Badge in Red (Full circle visible, zero clipping) */}
              <div className="absolute top-44 -translate-y-1/2 left-6 z-20 w-12 h-12 rounded-full bg-[#c62839] text-white flex items-center justify-center shadow-lg border-[3px] border-white">
                <Globe2 size={20} />
              </div>
              <div className="pt-8 p-6 flex flex-col flex-1">
                <h3 className="font-serif text-[18px] font-extrabold text-[#0b1a42] mb-2 group-hover:text-[#c62839] transition-colors">
                  International Exams
                </h3>
                <p className="text-slate-600 text-[13px] leading-relaxed mb-6 flex-1">
                  • IELTS, TOEFL, GRE, GMAT, SAT and other international examinations.
                </p>
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#c62839] group-hover:gap-2 transition-all text-left">
                  Learn More <ArrowRight size={14} />
                </div>
              </div>
            </article>
          </ScrollReveal>
        </div>
      </section>


      {/* =========================================================================
          SECTION F: ABOUT US SECTION (SPLIT WITH FACADE & CHECKLIST)
          ========================================================================= */}
      <section id="about" className="py-20 bg-[#fafbfe] border-y border-slate-100">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 grid lg:grid-cols-12 gap-12 items-center">
          {/* Left Column: Centre Building Facade + Tour Button */}
          <div className="lg:col-span-6 relative">
            <ScrollReveal from="left">
              <div className="relative rounded-2xl overflow-hidden shadow-xl border border-slate-200 aspect-[4/3] bg-slate-100 group">
                <AboutTourVideo posterUrl="/images/centre_building.svg" className="h-full w-full rounded-none border-0 shadow-none aspect-auto" />
                <img
                  src="/images/centre_building.svg"
                  alt="University Pathway Educational Consult building facade"
                  className="hidden"
                />
                {/* Play Overlay Button */}
                <button
                  type="button"
                  onClick={() => setIsVideoModalOpen(true)}
                  className="absolute bottom-5 left-5 bg-white/95 backdrop-blur-md rounded-full pl-2 pr-5 py-2 flex items-center gap-3 shadow-lg hover:bg-white transition-all hover:scale-105 text-[#0b1a42] cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-full bg-[#c62839] text-white flex items-center justify-center shadow-sm">
                    <Play size={16} fill="white" className="ml-0.5" />
                  </span>
                  <span className="text-xs font-extrabold">Take a quick tour of our centre</span>
                </button>
              </div>
            </ScrollReveal>
          </div>

          {/* Right Column: Narrative, Checkmarks, Button & Mission Card */}
          <div className="lg:col-span-6 relative">
            <ScrollReveal from="right">
              {/* Subtle Crest Watermark */}
              <div className="absolute right-0 top-0 w-64 h-64 pointer-events-none -z-0 opacity-15">
                <UniversityPathwayLogo variant="watermark" />
              </div>

              <div className="relative z-10">
                <p className="text-[#c62839] text-xs font-extrabold uppercase tracking-widest flex items-center gap-2">
                  <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
                  ABOUT US
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-extrabold text-[#0b1a42] mt-2 leading-tight">
                  Guiding Students Towards <br />
                  <span className="text-[#c62839]">Greater Opportunities</span>
                </h2>

                <p className="text-slate-600 text-sm leading-relaxed mt-4">
                  University Pathway Educational Consult is a leading educational consultancy and coaching centre in Ilorin, dedicated to helping students achieve their academic goals through quality teaching, professional guidance, and a supportive learning environment.
                </p>

                {/* 4 Checkmarks */}
                <div className="mt-6 space-y-3">
                  {[
                    'Experienced and dedicated tutors',
                    'Conducive learning environment',
                    'Personalised counselling and guidance',
                    'Multiple academic pathways (local and international)',
                  ].map((item) => (
                    <div key={item} className="flex items-center gap-3">
                      <span className="w-5 h-5 rounded-full bg-[#c62839] text-white flex items-center justify-center shrink-0 shadow-sm">
                        <Check size={12} strokeWidth={3} />
                      </span>
                      <span className="text-sm font-bold text-[#0b1a42]">{item}</span>
                    </div>
                  ))}
                </div>

                {/* Action Button & Mission Quote Card */}
                <div className="mt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6 pt-2">
                  <button
                    type="button"
                    onClick={() => handleNav('/about')}
                    className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-lg bg-[#c62839] hover:bg-[#b01f30] text-white text-sm font-bold shadow-md transition-colors cursor-pointer"
                  >
                    Learn More About Us <ArrowRight size={16} />
                  </button>

                  {/* Mission Callout Card - Clickable to About page */}
                  <div
                    onClick={() => handleNav('/about')}
                    className="border-l-4 border-amber-400 bg-white p-4 rounded-r-xl shadow-sm max-w-xs cursor-pointer hover:shadow-md transition-shadow group"
                    title="Click to learn more about our mission"
                  >
                    <p className="font-serif text-sm font-black text-[#0b1a42] leading-snug group-hover:text-[#c62839] transition-colors">
                      “The Fastest Route to University”
                    </p>
                    <p className="text-[11px] font-bold text-slate-500 mt-1 uppercase tracking-wider">
                      — Our Mission
                    </p>
                  </div>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>


      {/* =========================================================================
          SECTION G: ADMISSIONS PROMOTIONAL BANNER
          ========================================================================= */}
      <section className="bg-[#08163b] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto grid md:grid-cols-12 items-center">
          {/* Left Student Image */}
          <div className="md:col-span-4 h-56 md:h-64 relative overflow-hidden">
            <img
              src="https://images.pexels.com/photos/5999803/pexels-photo-5999803.jpeg?auto=compress&cs=tinysrgb&w=2200"
              alt="A tutor guiding a student through a classroom exercise"
              className="w-full h-full object-cover object-center"
              loading="lazy"
            />
            {/* Smooth gradient blend into navy */}
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-[#08163b]/30 to-[#08163b] hidden md:block" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#08163b] to-transparent md:hidden" />
          </div>

          {/* Center Heading & Subtitle */}
          <div className="md:col-span-5 px-6 py-8 md:py-10">
            <p className="text-[#f0bb5b] text-[11px] font-extrabold uppercase tracking-widest flex items-center gap-2">
              <span className="w-5 h-0.5 bg-[#f0bb5b] inline-block" />
              GET STARTED TODAY
            </p>
            <h2 className="font-serif text-2xl sm:text-3xl font-extrabold leading-tight mt-2 text-white">
              Begin Your Academic Journey with Confidence
            </h2>
            <p className="text-slate-300 text-xs sm:text-sm mt-2 leading-relaxed">
              Join thousands of successful students who have achieved their dreams with University Pathway Educational Consult.
            </p>
          </div>

          {/* Right Action Button & Subtext */}
          <div className="md:col-span-3 px-6 pb-8 md:py-10 flex flex-col items-start md:items-end justify-center">
            <button
              type="button"
              onClick={() => handleNav('/apply')}
              className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-lg bg-[#c62839] hover:bg-[#b01f30] text-white text-sm font-bold shadow-lg transition-colors w-full sm:w-auto cursor-pointer"
            >
              Apply / Register Now <ArrowRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => handleNav('/admissions')}
              className="text-slate-300 hover:text-white text-[11px] font-semibold flex items-center gap-1.5 mt-2.5 transition-colors cursor-pointer text-left"
            >
              <ShieldCheck size={14} className="text-[#f0bb5b] shrink-0" />
              <span>Quick, Easy &amp; Secure Registration</span>
            </button>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION H: WHY CHOOSE US SECTION (4 HORIZONTAL ITEMS)
          ========================================================================= */}
      <section className="py-20 bg-white">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
        <ScrollReveal from="up">
          {/* Section Title */}
          <div className="text-center max-w-3xl mx-auto mb-14">
            <p className="text-[#c62839] text-xs font-extrabold uppercase tracking-widest inline-flex items-center gap-2">
              <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
              WHY CHOOSE US
              <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-extrabold text-[#0b1a42] mt-2">
              More Than Just a <span className="text-[#c62839]">Coaching Centre</span>
            </h2>
          </div>
        </ScrollReveal>

          {/* 4 Items in Row matching mockup */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* Item 1 */}
            <ScrollReveal from="up" delay={50}>
              <div
                onClick={() => handleNav('/about')}
                className="flex items-start gap-4 p-3 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer group h-full"
              >
                <div className="w-13 h-13 rounded-full bg-[#c62839] text-white flex items-center justify-center shrink-0 shadow-md group-hover:scale-110 transition-transform">
                  <Users size={24} />
                </div>
                <div>
                  <h3 className="font-serif font-black text-[#0b1a42] text-base leading-tight group-hover:text-[#c62839] transition-colors">
                    Expert Academic Guidance
                  </h3>
                  <p className="text-slate-500 text-xs mt-1.5 leading-relaxed">
                    Get personalised support from experienced educators.
                  </p>
                </div>
              </div>
            </ScrollReveal>

            {/* Item 2 */}
            <ScrollReveal from="up" delay={100}>
              <div
                onClick={() => handleNav('/about')}
                className="flex items-start gap-4 p-3 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer group h-full"
              >
                <div className="w-13 h-13 rounded-full bg-[#0b1a42] text-white flex items-center justify-center shrink-0 shadow-md group-hover:scale-110 transition-transform">
                  <TrendingUp size={24} />
                </div>
                <div>
                  <h3 className="font-serif font-black text-[#0b1a42] text-base leading-tight group-hover:text-[#c62839] transition-colors">
                    Proven Success Record
                  </h3>
                  <p className="text-slate-500 text-xs mt-1.5 leading-relaxed">
                    Our students consistently achieve excellent results.
                  </p>
                </div>
              </div>
            </ScrollReveal>

            {/* Item 3 */}
            <ScrollReveal from="up" delay={150}>
              <div
                onClick={() => handleNav('/programmes')}
                className="flex items-start gap-4 p-3 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer group h-full"
              >
                <div className="w-13 h-13 rounded-full bg-[#d5a75b] text-white flex items-center justify-center shrink-0 shadow-md group-hover:scale-110 transition-transform">
                  <Settings size={24} />
                </div>
                <div>
                  <h3 className="font-serif font-black text-[#0b1a42] text-base leading-tight group-hover:text-[#c62839] transition-colors">
                    Wide Range of Programmes
                  </h3>
                  <p className="text-slate-500 text-xs mt-1.5 leading-relaxed">
                    From O’Level to international exams, we’ve got you covered.
                  </p>
                </div>
              </div>
            </ScrollReveal>

            {/* Item 4 */}
            <ScrollReveal from="up" delay={200}>
              <div
                onClick={() => handleNav('/admissions')}
                className="flex items-start gap-4 p-3 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer group h-full"
              >
                <div className="w-13 h-13 rounded-full bg-[#c62839] text-white flex items-center justify-center shrink-0 shadow-md group-hover:scale-110 transition-transform">
                  <Heart size={24} />
                </div>
                <div>
                  <h3 className="font-serif font-black text-[#0b1a42] text-base leading-tight group-hover:text-[#c62839] transition-colors">
                    Student-Centred Approach
                  </h3>
                  <p className="text-slate-500 text-xs mt-1.5 leading-relaxed">
                    Your goals, our priority.
                  </p>
                </div>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION I: STUDENT SUPPORT & ACADEMIC FRAMEWORK
          ========================================================================= */}
      <section className="py-20 bg-[#fafbfe] border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <ScrollReveal from="up">
            <div className="text-center max-w-3xl mx-auto mb-14">
              <p className="text-[#c62839] text-xs font-extrabold uppercase tracking-widest inline-flex items-center gap-2">
                <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
                STUDENT SUPPORT &amp; FRAMEWORK
                <span className="w-6 h-0.5 bg-[#c62839] inline-block" />
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-extrabold text-[#0b1a42] mt-2">
                Our Pedagogical <span className="text-[#c62839]">Approach &amp; Commitment</span>
              </h2>
              <p className="text-slate-600 text-sm sm:text-base mt-3 leading-relaxed">
                We believe in structured learning, rigorous continuous assessment, and individual academic attention to ensure every learner reaches their highest potential.
              </p>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <ScrollReveal from="up" delay={50}>
              <div className="bg-white rounded-2xl p-8 border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow h-full flex flex-col">
                <div className="w-12 h-12 rounded-xl bg-[#fbebee] text-[#c62839] flex items-center justify-center mb-6 font-bold text-lg">
                  01
                </div>
                <h3 className="font-serif font-black text-xl text-[#0b1a42] mb-3">
                  Structured Lesson Plans
                </h3>
                <p className="text-slate-600 text-sm leading-relaxed flex-1">
                  Comprehensive curriculum delivery aligned with official examination bodies (JAMB, WAEC, NECO, JUPEB, and international boards) ensuring complete syllabus coverage.
                </p>
              </div>
            </ScrollReveal>

            <ScrollReveal from="up" delay={100}>
              <div className="bg-white rounded-2xl p-8 border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow h-full flex flex-col">
                <div className="w-12 h-12 rounded-xl bg-amber-50 text-[#d5a75b] flex items-center justify-center mb-6 font-bold text-lg">
                  02
                </div>
                <h3 className="font-serif font-black text-xl text-[#0b1a42] mb-3">
                  Continuous Practice &amp; Mock Exams
                </h3>
                <p className="text-slate-600 text-sm leading-relaxed flex-1">
                  Regular computer-based testing (CBT) practice sessions and past-question drills designed to build speed, accuracy, and confidence under timed examination conditions.
                </p>
              </div>
            </ScrollReveal>

            <ScrollReveal from="up" delay={150}>
              <div className="bg-white rounded-2xl p-8 border border-slate-200/80 shadow-sm hover:shadow-md transition-shadow h-full flex flex-col">
                <div className="w-12 h-12 rounded-xl bg-[#fbebee] text-[#c62839] flex items-center justify-center mb-6 font-bold text-lg">
                  03
                </div>
                <h3 className="font-serif font-black text-xl text-[#0b1a42] mb-3">
                  Dedicated Mentorship &amp; Counselling
                </h3>
                <p className="text-slate-600 text-sm leading-relaxed flex-1">
                  One-on-one academic counselling to assist students in selecting appropriate degree courses, admission requirements, and career pathways suited to their strengths.
                </p>
              </div>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* =========================================================================
          SECTION J: PARTNERS AND EXAMINATION LOGOS
          ========================================================================= */}
      <ExamLogosStrip onNavigate={onNavigate} />

      {/* Tour Video Modal */}
      {isVideoModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full text-center shadow-2xl">
            <h3 className="font-serif text-xl font-bold text-[#0b1a42] mb-3">
              Virtual Centre Tour
            </h3>
            <p className="text-slate-600 text-sm mb-6">
              Our full virtual video walkthrough of the Ilorin centre facilities is being finalized. In the meantime, you are warmly invited to visit us at <strong>23 Olaiya Street, Sawmill Garage, Ilorin</strong>.
            </p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setIsVideoModalOpen(false);
                  handleNav('/contact');
                }}
                className="px-6 py-2.5 rounded-lg bg-[#0b1a42] text-white font-bold text-sm hover:bg-[#08163b] cursor-pointer"
              >
                Contact &amp; Directions
              </button>
              <button
                type="button"
                onClick={() => setIsVideoModalOpen(false)}
                className="px-6 py-2.5 rounded-lg bg-[#c62839] text-white font-bold text-sm hover:bg-[#b01f30] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
