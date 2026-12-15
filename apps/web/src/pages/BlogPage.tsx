import NewsPage from './NewsPage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Check, Clock3, Copy, Search, X } from 'lucide-react';

type PageProps = { onNavigate: (path: string) => void };
type Category = 'Study Strategies' | 'Exam Preparation' | 'Admissions Guidance';
type Article = { slug: string; category: Category; title: string; excerpt: string; minutes: number; sections: { heading: string; body: string }[] };
const articles: Article[] = [
  { slug:'build-a-realistic-study-plan', category:'Study Strategies', title:'How to build a study plan you can actually follow', excerpt:'Organise your subjects, revision sessions and breaks without overwhelming yourself.', minutes:4, sections:[
    {heading:'Identify what needs attention',body:'List your subjects and the topics you find difficult. Use your class notes, syllabus and feedback from practice questions to identify learning gaps.'},
    {heading:'Schedule realistic sessions',body:'Assign specific topics to manageable study periods. Allow time for rest, school activities and changes to your routine. Consistency matters more than an overfilled timetable.'},
    {heading:'Practise active recall',body:'After reading a topic, close your notes and try explaining it in your own words. Attempt relevant practice questions and review what you missed.'},
    {heading:'Adjust every week',body:'Check what you completed and what still needs attention. Update your next study plan based on progress rather than trying to follow an unrealistic schedule.'}
  ]},
  { slug:'prepare-for-exam-day', category:'Exam Preparation', title:'A practical checklist for the days before an examination', excerpt:'Prepare for exam day with a calm, practical routine and reliable information.', minutes:3, sections:[
    {heading:'Check official instructions',body:'Confirm your timetable, venue, identification requirements and permitted materials through the relevant examination body or institution. Avoid relying on forwarded messages.'},
    {heading:'Revise strategically',body:'Focus on key ideas, topics you have found difficult and common mistakes. Practise under reasonable time limits without exhausting yourself.'},
    {heading:'Prepare the essentials',body:'Organise the items you are permitted to bring and plan your journey to the venue. Make room for unexpected delays.'},
    {heading:'Take care of yourself',body:'Get adequate rest, eat appropriately and arrive with enough time to settle. Read each question carefully and keep an eye on the available time.'}
  ]},
  { slug:'questions-before-choosing-a-programme', category:'Admissions Guidance', title:'Questions to ask before choosing an academic programme', excerpt:'A framework for comparing study options and confirming details from trustworthy sources.', minutes:4, sections:[
    {heading:'Understand your goal',body:'Consider what you want to study and which skills or qualifications the programme is designed to develop.'},
    {heading:'Verify eligibility',body:'Check current entry requirements, subject combinations and accepted qualifications directly with the institution or relevant official body. Requirements may change.'},
    {heading:'Ask about learning support',body:'Find out about the teaching approach, assessments, study resources and available guidance before making a decision.'},
    {heading:'Confirm dates and costs',body:'Request current written information on schedules, fees, deadlines and policies before committing to a programme.'}
  ]},
  { slug:'learn-from-practice-questions', category:'Study Strategies', title:'How to learn more from practice questions', excerpt:'Use mistakes and feedback to make each revision session more useful.', minutes:3, sections:[
    {heading:'Try the questions first',body:'Attempt a small set of relevant questions before checking answers. This reveals what you understand without assistance.'},
    {heading:'Find the reason for mistakes',body:'Decide whether you misunderstood the concept, misread the question or struggled with time management. Record the reason.'},
    {heading:'Revisit the underlying topic',body:'Return to the relevant notes or textbook, then try a similar question. Focus on understanding the method rather than memorising one answer.'},
    {heading:'Check again later',body:'Reattempt challenging topics after a gap to see whether you can still explain and apply what you learned.'}
  ]}
];
const categories = ['All articles', 'Admissions Guidance', 'Exam Preparation', 'Study Strategies'] as const;
const cardImages: Record<Category, string> = {
  'Study Strategies': '/images/UPEC_BLOG_STUDY_SKILLS.jpg',
  'Exam Preparation': '/images/UPEC_BLOG_JAMB.jpg',
  'Admissions Guidance': '/images/UPEC_BLOG_COUNSELLING.jpg',
};
const categoryImage = (category: Category) => category === 'Exam Preparation'
  ? '/images/UPEC_BLOG_OLEVEL.jpg'
  : cardImages[category];

function ArticleCard({ article, index, onNavigate }: { article: Article; index: number; onNavigate: PageProps['onNavigate'] }) {
  return <article className="group min-w-0 overflow-hidden rounded-[22px] border border-[#dce4ef] bg-white shadow-[0_8px_22px_rgba(17,26,67,.05)] transition-all duration-300 hover:-translate-y-1 hover:border-[#bacbe2] hover:shadow-[0_18px_42px_rgba(17,26,67,.12)]">
    <button type="button" onClick={() => onNavigate('/blog/'+article.slug)} className="block w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#C62839]">
      <div className="relative h-36 overflow-hidden bg-[#e9edf7] sm:h-44"><img src={categoryImage(article.category)} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"/><div className="absolute inset-0 bg-gradient-to-t from-[#111A43]/35 to-transparent"/></div>
      <div className="p-4 sm:p-6"><span className="text-[11px] font-extrabold uppercase tracking-wider text-[#C62839]">{article.category}</span><h3 className="mt-3 break-words text-lg font-extrabold sm:text-xl leading-snug text-[#111A43] transition-colors duration-200 group-hover:text-[#C62839]">{article.title}</h3><p className="mt-3 line-clamp-3 text-sm leading-7 text-slate-600">{article.excerpt}</p><div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-sm font-semibold text-[#111A43]"><span className="inline-flex items-center gap-2 text-slate-500"><Clock3 size={15}/>{article.minutes} min read</span><span className="inline-flex items-center gap-2">Read guide <ArrowRight size={16}/></span></div></div>
    </button>
  </article>;
}

export default function BlogPage({ onNavigate }: PageProps) {
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState<string>('All articles');
  const categoryTabsRef=useRef<HTMLDivElement>(null);
  const activeCategoryTabRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    const container=categoryTabsRef.current;
    const active=activeCategoryTabRef.current;
    if(!container||!active)return;
    const containerRect=container.getBoundingClientRect();
    const activeRect=active.getBoundingClientRect();
    const target=container.scrollLeft+activeRect.left-containerRect.left-(container.clientWidth-active.offsetWidth)/2;
    container.scrollTo({left:Math.max(0,target),behavior:'smooth'});
  },[category]);
  const [copied,setCopied]=useState(false);
  const [remotePosts,setRemotePosts]=useState<Article[]>([]);
  useEffect(()=>{
    const controller=new AbortController();
    fetch((import.meta.env.VITE_API_URL||'http://localhost:4000').replace(/\/$/,'')+'/api/blog/posts',{signal:controller.signal})
      .then(r=>r.ok?r.json():Promise.reject(new Error('Blog unavailable')))
      .then(data=>{if(Array.isArray(data.posts))setRemotePosts(data.posts.filter((post:unknown):post is Article=>{
        if(!post||typeof post!=='object')return false;
        const item=post as Partial<Article>;
        return typeof item.slug==='string'&&!!item.slug&&typeof item.title==='string'&&!!item.title&&typeof item.excerpt==='string'&&
          typeof item.category==='string'&&typeof item.minutes==='number'&&Number.isFinite(item.minutes)&&
          Array.isArray(item.sections)&&item.sections.every(section=>section&&typeof section.heading==='string'&&typeof section.body==='string');
      }));})
      .catch(()=>{});
    return()=>controller.abort();
  },[]);
  const available=useMemo(()=>[...remotePosts,...articles.filter(item=>!remotePosts.some(post=>post.slug===item.slug))],[remotePosts]);
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/blog';
  const slug = currentPath.startsWith('/blog/') ? decodeURIComponent(currentPath.split('/').filter(Boolean)[1] || '') : '';
  const selected = available.find(a=>a.slug===slug);
  const filtered = useMemo(()=>available.filter(a=>(category==='All articles'||a.category===category)&&[a.title,a.excerpt,a.category].join(' ').toLowerCase().includes(query.trim().toLowerCase())),[query,category,available]);
  const navigate=(path:string)=>{setCopied(false);onNavigate(path)};
  if(slug&&!selected) return <main className="mx-auto max-w-4xl px-5 py-28 text-center"><h1 className="text-4xl font-extrabold text-[#111A43]">Article not found</h1><p className="mt-4 text-slate-600">This guide is unavailable or its address is incorrect.</p><button type="button" onClick={()=>navigate('/blog')} className="mt-7 font-bold text-[#C62839] underline">Back to academic insights</button></main>;
  if(selected) {
    const related=available.filter(a=>a.slug!==selected.slug&&a.category===selected.category).slice(0,2);
    return <main className="min-h-screen bg-[#F7F8FC]">
      <section className="bg-[#111A43] px-5 py-14 text-white sm:px-8 sm:py-20">
        <div className="mx-auto max-w-4xl">
          <button type="button" onClick={()=>navigate('/blog')} className="mb-9 inline-flex items-center gap-2 text-sm font-bold text-white/80 transition hover:text-[#D5A75B]"><ArrowLeft size={17}/> Back to newsroom</button>
          <p className="text-xs font-extrabold uppercase tracking-[.2em] text-[#D5A75B]">{selected.category} <span className="mx-2 text-white/40">/</span> {selected.minutes} min read</p>
          <h1 className="mt-5 font-serif text-4xl font-extrabold leading-tight sm:text-6xl">{selected.title}</h1>
          <p className="mt-6 max-w-3xl text-base leading-8 text-white/75 sm:text-lg">{selected.excerpt}</p>
        </div>
      </section>
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,1fr)_280px]">
        <article className="min-w-0">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
            <div className="mb-8 flex items-center gap-3 border-b border-slate-100 pb-6 text-sm text-slate-500"><BookOpen size={18} className="text-[#C62839]"/> Academic guidance from University Pathway</div>
            <div className="space-y-10">{selected.sections.map((section,index)=><section key={section.heading}><h2 className="font-serif text-2xl font-extrabold text-[#111A43] sm:text-3xl">{index+1}. {section.heading}</h2><p className="mt-4 whitespace-pre-line text-base leading-8 text-slate-700">{section.body}</p></section>)}</div>
            <div className="mt-12 border-t border-slate-100 pt-6"><button type="button" onClick={()=>navigate('/blog')} className="inline-flex items-center gap-2 rounded-full bg-[#111A43] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#C62839]"><ArrowLeft size={16}/> Back to all stories</button></div>
          </div>
        </article>
        <aside className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6"><p className="text-xs font-extrabold uppercase tracking-widest text-[#C62839]">Keep exploring</p><h2 className="mt-3 font-serif text-xl font-extrabold text-[#111A43]">Related insights</h2>{related.length?<div className="mt-5 space-y-5">{related.map(article=><button key={article.slug} type="button" onClick={()=>navigate('/blog/'+article.slug)} className="block w-full border-t border-slate-100 pt-4 text-left group"><span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">{article.category}</span><span className="mt-2 block font-bold leading-snug text-[#111A43] group-hover:text-[#C62839]">{article.title}</span><span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#C62839]">Read guide <ArrowRight size={13}/></span></button>)}</div>:<p className="mt-3 text-sm leading-6 text-slate-600">More articles in this category will appear here as they are published.</p>}</div>
          <div className="rounded-2xl bg-[#111A43] p-6 text-white"><h3 className="font-serif text-xl font-extrabold">Need more guidance?</h3><p className="mt-3 text-sm leading-6 text-white/75">Our team can help you understand your next academic step.</p><button type="button" onClick={()=>navigate('/contact')} className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#D5A75B]">Contact our team <ArrowRight size={16}/></button></div>
        </aside>
      </div>
    </main>;
  }
  return <main className="bg-[#F7F8FC]">
    <section className="relative overflow-hidden bg-[#111A43] px-4 py-12 text-white sm:px-8 sm:py-24"><img src="/images/UPEC_BLOG_HERO.jpg" alt="" className="absolute inset-0 h-full w-full object-cover opacity-25"/>
      <div className="pointer-events-none absolute -right-28 -top-36 h-[30rem] w-[30rem] rounded-full border-[5rem] border-white/5"/>
      <div className="relative mx-auto max-w-7xl">
        <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold uppercase tracking-[.22em] text-[#D5A75B]"><span>University Pathway</span><span className="h-px w-8 bg-[#D5A75B]/70"/><span>Newsroom & Insights</span></div>
        <h1 className="mt-5 max-w-4xl font-serif text-3xl font-extrabold leading-[1.12] sm:mt-6 sm:text-6xl">Stories, updates and ideas shaping the academic journey.</h1>
        <p className="mt-6 max-w-2xl text-base leading-8 text-white/75 sm:text-lg">The latest from our university community, alongside important education news and practical guidance for learners and families.</p>
      </div>
    </section>
    <div className="mx-auto w-full min-w-0 max-w-7xl px-4 py-8 sm:px-8 sm:py-16">
      <section aria-labelledby="university-news-heading">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div><span className="text-xs font-extrabold uppercase tracking-[.2em] text-[#C62839]">From our community</span><h2 id="university-news-heading" className="mt-2 font-serif text-3xl font-extrabold text-[#111A43] sm:text-4xl">University News</h2><p className="mt-2 max-w-2xl text-sm leading-7 text-slate-600">Official announcements, campus activities, achievements, admissions notices and institutional updates.</p></div>
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Internal updates</span>
        </div>
        {remotePosts.length>0?<div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{remotePosts.map((article,index)=><ArticleCard key={article.slug} article={article} index={index} onNavigate={navigate}/>)}</div>:<div className="rounded-2xl border border-[#dce4ef] bg-white p-7 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm font-bold text-[#111A43]">University announcements and campus stories</p><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">Approved university news, admissions notices, campus activities and achievements will appear here when published by the communications team.</p></div><button type="button" onClick={()=>onNavigate('/contact')} className="inline-flex items-center justify-center rounded-xl border border-[#111A43]/20 px-5 py-3 text-sm font-bold text-[#111A43] transition hover:border-[#C62839] hover:text-[#C62839]">Contact the university <ArrowRight size={16} className="ml-2"/></button></div><p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">There are currently no published university news posts. We do not display invented announcements as real news.</p></div>}
      </section>
      <section className="mt-16 sm:mt-20" aria-labelledby="external-news-heading">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5"><div><span className="text-xs font-extrabold uppercase tracking-[.2em] text-[#C62839]">Beyond our campus</span><h2 id="external-news-heading" className="mt-2 font-serif text-3xl font-extrabold text-[#111A43] sm:text-4xl">Education News</h2><p className="mt-2 max-w-2xl text-sm leading-7 text-slate-600">Relevant developments from trusted education publishers, examination bodies and institutions across Nigeria and beyond.</p></div><span className="text-xs font-semibold uppercase tracking-wider text-slate-400">External headlines</span></div>
        <NewsPage onNavigate={navigate} embedded/>
      </section>
      <section className="mt-16 sm:mt-20" aria-labelledby="articles-heading">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5"><div><span className="text-xs font-extrabold uppercase tracking-[.2em] text-[#C62839]">Knowledge centre</span><h2 id="articles-heading" className="mt-2 font-serif text-3xl font-extrabold text-[#111A43] sm:text-4xl">Guides & Academic Insights</h2><p className="mt-2 text-sm leading-7 text-slate-600">Practical articles on study strategies, examination preparation and admissions guidance.</p></div></div>
        <button type="button" onClick={()=>navigate('/blog/'+available[0].slug)} className="group mb-9 grid w-full overflow-hidden rounded-3xl border border-slate-200 bg-white text-left shadow-sm transition hover:shadow-lg md:grid-cols-2"><div className="min-h-56 overflow-hidden bg-[#e9edf7]"><img src="/images/UPEC_BLOG_STUDY_SKILLS.jpg" alt="" className="h-full min-h-56 w-full object-cover"/></div><div className="flex flex-col justify-center p-7 sm:p-10"><span className="text-xs font-extrabold uppercase tracking-widest text-[#C62839]">Featured guide · {available[0].category}</span><h3 className="mt-4 font-serif text-2xl font-extrabold leading-tight text-[#111A43] group-hover:text-[#C62839] sm:text-3xl">{available[0].title}</h3><p className="mt-4 text-sm leading-7 text-slate-600">{available[0].excerpt}</p><span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-[#C62839]">Read featured guide <ArrowRight size={17}/></span></div></button>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_8px_24px_rgba(17,26,67,.05)] sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-extrabold text-[#111A43]">Find an article</p><p className="mt-0.5 text-xs text-slate-500">Search by topic or narrow the list by category.</p></div><span className="text-xs font-semibold text-slate-500">{filtered.length} {filtered.length===1?'result':'results'}</span></div>
          <label className="relative block w-full">
            <Search size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"/>
            <span className="sr-only">Search articles</span>
            <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search guides, exams, admissions..." className="h-12 w-full rounded-xl border border-slate-200 bg-[#f8f9fc] py-3 pl-12 pr-12 text-sm text-[#111A43] placeholder:text-slate-400 outline-none transition focus:border-[#C62839] focus:bg-white focus:ring-4 focus:ring-[#C62839]/10"/>
            {query&&<button type="button" onClick={()=>setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-200 hover:text-[#111A43]"><X size={16}/></button>}
          </label>
          <div className="relative -mx-4 mt-4 min-w-0 px-4 sm:mx-0 sm:px-0">
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 z-10 w-5 bg-gradient-to-r from-white to-transparent sm:hidden" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-10 w-7 bg-gradient-to-l from-white to-transparent sm:hidden" />
            <div ref={categoryTabsRef} role="group" aria-label="Filter articles by category" className="flex w-full min-w-0 gap-2 overflow-x-auto overscroll-x-contain scroll-smooth snap-x snap-proximity px-1 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-wrap sm:overflow-visible sm:pb-0">
              {categories.map(c=><button ref={category===c?activeCategoryTabRef:null} type="button" key={c} aria-pressed={category===c} onClick={()=>setCategory(c)} className={`flex min-h-11 shrink-0 snap-start items-center justify-center whitespace-nowrap rounded-full border px-4 py-2.5 text-xs font-bold leading-snug transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C62839] sm:px-5 sm:text-sm ${category===c?'border-[#111A43] bg-[#111A43] text-white shadow-sm':'border-slate-200 bg-white text-slate-600 hover:border-[#111A43] hover:text-[#111A43]'}`}>{c}</button>)}
            </div>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[.14em] text-slate-400 sm:hidden">Swipe to explore categories</p>
          </div>
        </div>
        <p className="my-6 text-sm text-slate-500" aria-live="polite">Showing {filtered.length} {filtered.length===1?'guide':'guides'}</p>
        {filtered.length?<div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">{filtered.map((a,i)=><ArticleCard key={a.slug} article={a} index={i} onNavigate={navigate}/>)}</div>:<div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center"><Search size={35} className="mx-auto text-slate-400"/><h3 className="mt-4 text-xl font-bold text-[#111A43]">No matching guides</h3><p className="mt-2 text-slate-600">Try another search or category.</p><button type="button" onClick={()=>{setQuery('');setCategory('All articles')}} className="mt-5 inline-flex items-center gap-2 font-bold text-[#C62839]"><X size={16}/>Clear filters</button></div>}
      </section>
      <section className="mt-12 rounded-2xl bg-[#111A43] px-5 py-7 text-white sm:mt-16 sm:rounded-3xl sm:px-12 sm:py-10"><h2 className="font-serif text-2xl font-extrabold sm:text-3xl">Have a question about your next academic step?</h2><p className="mt-4 max-w-2xl text-sm leading-7 text-white/75">Speak with our team or explore the programmes and resources available to support your journey.</p><div className="mt-7 flex flex-wrap gap-3"><button type="button" onClick={()=>navigate('/contact')} className="rounded-full bg-[#C62839] px-6 py-3 text-sm font-bold text-white hover:bg-red-700">Contact our team</button><button type="button" onClick={()=>navigate('/programmes')} className="rounded-full border border-white/40 px-6 py-3 text-sm font-bold text-white hover:bg-white/10">Explore programmes</button></div></section>
    </div>
  </main>;}
