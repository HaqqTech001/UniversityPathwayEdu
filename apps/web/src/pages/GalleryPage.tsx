import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, X, Maximize2, GraduationCap, BookOpen, Users, Building2, Globe2, Sparkles, Play, Pause, Volume2 } from 'lucide-react';
import ScrollReveal from '../components/ScrollReveal';

type GalleryItem = {
  src: string;
  videoSrc?: string;
  title: string;
  category: string;
  caption: string;
  tag: string;
  icon: typeof Users;
  tone: 'gold' | 'blue' | 'crimson' | 'violet';
};

const galleryItems: GalleryItem[] = [
  {src:'/images/african_students_hero.jpg',title:'Learning Together',category:'Student life',caption:'A community built around shared ambition and academic growth.',tag:'Every learner matters',icon:Users,tone:'gold'},
  {src:'/images/classroom.jpg',title:'Inside the Classroom',category:'Learning spaces',caption:'Focused teaching, active participation and supportive instruction.',tag:'Learn with purpose',icon:BookOpen,tone:'blue'},
  {src:'/images/student_writing_banner.jpg',title:'Preparing for Success',category:'Academic preparation',caption:'Building confidence through consistent practice and preparation.',tag:'Ready for the next step',icon:GraduationCap,tone:'crimson'},
  {src:'/images/campus_atmosphere.jpg',title:'A Welcoming Environment',category:'Campus life',caption:'An encouraging atmosphere where students can do their best work.',tag:'A place to grow',icon:Sparkles,tone:'violet'},
  {src:'/images/centre_building.svg',title:'Our Learning Centre',category:'Facilities',caption:'Discover the University Pathway learning environment in Ilorin.',tag:'Your academic home',icon:Building2,tone:'gold'},
  {src:'/images/programme_utme.jpg',title:'UTME Preparation',category:'Programmes',caption:'Structured support for candidates preparing for university entry.',tag:'Prepare with confidence',icon:GraduationCap,tone:'blue'},
  {src:'/images/programme_olevel.jpg',title:'O’Level Coaching',category:'Programmes',caption:'Quality subject support for WAEC, NECO and other examinations.',tag:'Strong foundations',icon:BookOpen,tone:'crimson'},
  {src:'/images/programme_alevel.jpg',title:'Advanced Pathways',category:'Programmes',caption:'Explore routes that open doors to further academic opportunities.',tag:'Go further',icon:Globe2,tone:'violet'},
  {src:'/images/programme_international.jpg',title:'International Exams',category:'Programmes',caption:'Guidance for learners pursuing global study and examination goals.',tag:'Think beyond borders',icon:Globe2,tone:'gold'},
  {src:'/images/resource_centre.jpg',title:'Learning Resources',category:'Learning spaces',caption:'Resources that support independent study and classroom learning.',tag:'Knowledge within reach',icon:BookOpen,tone:'blue'},
];
const categories=['All','Student life','Learning spaces','Academic preparation','Facilities','Programmes','Gallery'];

function GalleryMedia({item, className = ''}:{item:GalleryItem;className?:string}) {
  if (item.videoSrc) return <video className={className} src={item.videoSrc} poster={item.src} muted playsInline loop autoPlay preload="metadata" />;
  return <img src={item.src} alt={item.title} loading="lazy" decoding="async" className={className} />;
}

export default function GalleryPage(){
 const [category,setCategory]=useState('All');
 const [selected,setSelected]=useState<number|null>(null);
 const [activeSlide,setActiveSlide]=useState(0);
 const [isPaused,setIsPaused]=useState(false);
 const [publishedItems,setPublishedItems]=useState<GalleryItem[]>([]);
 const carouselRef=useRef<HTMLElement|null>(null);
 const allItems=useMemo(()=>[...publishedItems,...galleryItems],[publishedItems]);
 const visible=useMemo(()=>allItems.map((item,index)=>({...item,index})).filter(item=>category==='All'||item.category===category),[category,allItems]);
 const current=selected===null?null:allItems[selected];
 const move=(direction:number)=>setSelected(index=>index===null?0:(index+direction+allItems.length)%allItems.length);
 const nextSlide=useCallback(()=>setActiveSlide(index=>(index+1)%allItems.length),[allItems.length]);
 const selectSlide=(index:number)=>setActiveSlide((index+allItems.length)%allItems.length);
 useEffect(()=>{
  const controller=new AbortController();
  fetch((import.meta.env.VITE_API_URL||'').replace(/\\/$/,'')+'/api/site-content/gallery',{signal:controller.signal})
   .then(response=>response.ok?response.json():Promise.reject(new Error('Gallery feed unavailable')))
   .then(data=>{
    if(!Array.isArray(data.items))return;
    setPublishedItems(data.items.map((item:any)=>({src:item.url,title:item.title,category:item.category||'Gallery',caption:item.caption||'',tag:item.category||'Gallery',icon:Camera,tone:'blue'})));
   }).catch(()=>{});
  return()=>controller.abort();
 },[]);

 useEffect(()=>{
   const root=carouselRef.current;
   if(!root||isPaused)return;
   let reducedMotion=false;
   try { reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch {}
   if(reducedMotion)return;
   let timer:number|undefined;
   let hovered=false;
   let focused=false;
   const stop=()=>{if(timer!==undefined){window.clearInterval(timer);timer=undefined;}};
   const start=()=>{
     stop();
     if(!document.hidden&&!hovered&&!focused)timer=window.setInterval(nextSlide,5200);
   };
   const onMouseEnter=()=>{hovered=true;stop();};
   const onMouseLeave=()=>{hovered=false;start();};
   const onFocusIn=()=>{focused=true;stop();};
   const onFocusOut=(event:FocusEvent)=>{
     if(!root.contains(event.relatedTarget as Node|null)){focused=false;start();}
   };
   const onVisibility=()=>document.hidden?stop():start();
   root.addEventListener('mouseenter',onMouseEnter);
   root.addEventListener('mouseleave',onMouseLeave);
   root.addEventListener('focusin',onFocusIn);
   root.addEventListener('focusout',onFocusOut);
   document.addEventListener('visibilitychange',onVisibility);
   start();
   return ()=>{
     stop();
     root.removeEventListener('mouseenter',onMouseEnter);
     root.removeEventListener('mouseleave',onMouseLeave);
     root.removeEventListener('focusin',onFocusIn);
     root.removeEventListener('focusout',onFocusOut);
     document.removeEventListener('visibilitychange',onVisibility);
   };
 },[isPaused,nextSlide]);

 useEffect(()=>{
   if(selected===null)return;
   const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape')setSelected(null);if(event.key==='ArrowLeft')move(-1);if(event.key==='ArrowRight')move(1);};
   const previousOverflow=document.body.style.overflow;
   document.body.style.overflow='hidden';
   window.addEventListener('keydown',onKey);
   return ()=>{document.body.style.overflow=previousOverflow;window.removeEventListener('keydown',onKey);};
 },[selected]);

 const featured=allItems[activeSlide]||allItems[0];
 const FeaturedIcon=featured.icon;
 return <main className="min-h-screen overflow-x-clip bg-[#f7f8fc]">
  <section className="relative isolate overflow-hidden bg-[#08163b] py-16 text-white sm:py-20 lg:py-24">
   <div className="absolute inset-0 -z-10 opacity-30" style={{backgroundImage:'radial-gradient(circle at 1px 1px,rgba(255,255,255,.22) 1px,transparent 0)',backgroundSize:'28px 28px'}}/>
   <div className="absolute -right-24 -top-32 -z-10 h-80 w-80 rounded-full bg-[#c62839]/20 blur-3xl"/>
   <div className="mx-auto max-w-7xl px-5 sm:px-8"><p className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-[.22em] text-[#f0bb5b]"><Camera size={15}/> Our Gallery</p><h1 className="mt-4 max-w-3xl font-serif text-4xl font-extrabold leading-tight sm:text-5xl lg:text-6xl">A closer look at <span className="text-[#f0bb5b]">learning in action.</span></h1><p className="mt-5 max-w-2xl text-sm leading-7 text-slate-300 sm:text-base">Explore the people, places and experiences that make learning at University Pathway Educational Consult meaningful.</p></div>
  </section>

  <section ref={carouselRef} aria-label="Featured gallery highlights" className="mx-auto -mt-7 max-w-7xl px-4 sm:-mt-10 sm:px-8">
   <div className="relative isolate min-h-[420px] overflow-hidden rounded-[26px] bg-[#091633] shadow-[0_24px_70px_rgba(8,22,59,.2)] sm:min-h-[480px] lg:min-h-[540px]">
    {allItems.map((item,index)=><div key={item.src} aria-hidden={activeSlide!==index} className={'absolute inset-0 transition-opacity duration-1000 ' +(activeSlide===index?'opacity-100':'pointer-events-none opacity-0')}>
      <GalleryMedia item={item} className="h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#06132f]/90 via-[#06132f]/55 to-[#06132f]/5"/>
      <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#06132f]/60 to-transparent"/>
    </div>)}
    <div className="relative z-10 flex min-h-[420px] flex-col justify-end p-6 sm:min-h-[480px] sm:p-10 lg:min-h-[540px] lg:p-14">
      <div className="max-w-2xl">
       <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.17em] text-[#f5c76e] backdrop-blur"><FeaturedIcon size={13}/>{featured.category}</span>
       <h2 className="mt-4 max-w-xl font-serif text-3xl font-extrabold leading-tight text-white sm:text-4xl lg:text-5xl">{featured.title}</h2>
       <p className="mt-3 max-w-lg text-sm leading-7 text-slate-200 sm:text-base">{featured.caption}</p>
       <button type="button" onClick={()=>setSelected(activeSlide)} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-extrabold text-[#111A43] transition hover:bg-[#f0bb5b] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40"><Maximize2 size={15}/> View highlight</button>
      </div>
      <div className="mt-7 flex w-full min-w-0 items-center justify-between gap-3 sm:mt-8 sm:gap-4">
       <div className="hidden min-w-0 flex-1 items-center gap-2 sm:flex" aria-label={'Slide '+(activeSlide+1)+' of '+allItems.length}>{allItems.map((item,index)=><button key={item.src} type="button" onClick={()=>selectSlide(index)} aria-label={'Show '+item.title} aria-current={activeSlide===index?'true':undefined} className={'h-1.5 rounded-full transition-all '+(activeSlide===index?'w-9 bg-[#f0bb5b]':'w-3 bg-white/50 hover:bg-white')}/>)}</div>
       <div className="flex min-w-0 flex-1 items-center justify-between gap-2 sm:flex-none sm:justify-end">
        <span className="text-xs font-bold tabular-nums text-white/75 sm:hidden">{String(activeSlide+1).padStart(2,'0')} <span className="text-white/40">/</span> {String(allItems.length).padStart(2,'0')}</span>
        <div className="ml-auto flex shrink-0 items-center gap-2">
         <button type="button" onClick={()=>setIsPaused(value=>!value)} aria-label={isPaused?'Play slideshow':'Pause slideshow'} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><span className="sr-only">{isPaused?'Play':'Pause'}</span>{isPaused?<Play size={16}/>:<Pause size={16}/>}</button>
         <button type="button" onClick={()=>selectSlide(activeSlide-1)} aria-label="Previous highlight" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ArrowLeft size={17}/></button>
         <button type="button" onClick={()=>selectSlide(activeSlide+1)} aria-label="Next highlight" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white backdrop-blur transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><ArrowRight size={17}/></button>
        </div>
       </div>
      </div>
    </div>
   </div>
  </section>

  <section className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16 lg:py-20">
   <div className="mb-8 flex flex-col gap-5 lg:mb-10 lg:flex-row lg:items-end lg:justify-between">
    <div><p className="text-[10px] font-extrabold uppercase tracking-[.2em] text-[#c62839]">Explore our moments</p><h2 className="mt-2 font-serif text-2xl font-extrabold text-[#111A43] sm:text-3xl">Moments that move us forward</h2><p className="mt-2 text-sm text-slate-500">{visible.length} photographs and programme highlights</p></div>
    <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 lg:max-w-[65%] lg:flex-wrap lg:justify-end">{categories.map(item=><button key={item} type="button" onClick={()=>setCategory(item)} aria-pressed={category===item} className={'shrink-0 rounded-full border px-4 py-2.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c62839] focus-visible:ring-offset-2 '+(category===item?'border-[#c62839] bg-[#c62839] text-white':'border-slate-200 bg-white text-slate-600 hover:border-[#c62839] hover:text-[#c62839]')}>{item}</button>)}</div>
   </div>
   <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 xl:grid-cols-3">
    {visible.map((item,index)=>{const Icon=item.icon;return <ScrollReveal key={item.src} from={index%2?'right':'left'} delay={index%3*55}><button type="button" onClick={()=>setSelected(item.index)} className="group block w-full overflow-hidden rounded-3xl border border-slate-200/80 bg-white text-left shadow-[0_4px_18px_rgba(17,26,67,.045)] transition duration-500 hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(17,26,67,.12)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#c62839]/20">
      <div className="relative aspect-[4/3] overflow-hidden bg-slate-200"><GalleryMedia item={item} className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.04]"/><div className="absolute inset-0 bg-gradient-to-t from-[#08163b]/75 via-transparent to-transparent opacity-80"/><span className="absolute left-4 top-4 inline-flex max-w-[calc(100%-2rem)] items-center gap-2 rounded-full border border-white/35 bg-black/20 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-white backdrop-blur-md"><Icon size={13}/><span className="truncate">{item.tag}</span></span><span className="absolute bottom-4 right-4 rounded-full border border-white/40 bg-white/15 p-2.5 text-white backdrop-blur"><Maximize2 size={16}/></span>{item.videoSrc&&<span className="absolute bottom-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-[10px] font-bold text-white"><Play size={12}/> Video</span>}</div>
      <div className="p-4 sm:p-5"><p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-[#c62839]">{item.category}</p><h3 className="mt-1 font-serif text-lg font-extrabold text-[#111A43] sm:text-xl">{item.title}</h3><p className="mt-2 text-xs leading-6 text-slate-500 sm:text-sm">{item.caption}</p></div>
    </button></ScrollReveal>})}
   </div>
   {visible.length===0&&<p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">No gallery items in this category yet.</p>}
  </section>

  {current&&<div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#050b20]/95 p-3 backdrop-blur-md sm:p-6" role="dialog" aria-modal="true" aria-label={current.title} onClick={()=>setSelected(null)}>
   <button type="button" onClick={()=>setSelected(null)} aria-label="Close preview" className="fixed right-4 top-4 z-20 rounded-full border border-white/20 bg-white/10 p-3 text-white backdrop-blur hover:bg-white/20 sm:right-7 sm:top-7"><X size={20}/></button>
   <button type="button" onClick={event=>{event.stopPropagation();move(-1);}} aria-label="Previous item" className="fixed left-2 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/20 bg-white/10 p-3 text-white backdrop-blur hover:bg-white/20 sm:left-7"><ArrowLeft size={19}/></button>
   <div className="my-auto w-full max-w-6xl py-14" onClick={event=>event.stopPropagation()}>
    <div className="overflow-hidden rounded-2xl bg-black shadow-2xl sm:rounded-3xl">
     {current.videoSrc?<video src={current.videoSrc} poster={current.src} controls autoPlay playsInline className="max-h-[72vh] w-full bg-black object-contain"/>:<img src={current.src} alt={current.title} className="max-h-[72vh] w-full object-contain"/>}
    </div>
    <div className="mt-4 px-2 text-center text-white"><p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#f0bb5b]">{current.category} · {selected!+1} / {galleryItems.length}</p><h2 className="mt-1 font-serif text-xl font-extrabold sm:text-2xl">{current.title}</h2><p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-slate-300">{current.caption}</p></div>
   </div>
   <button type="button" onClick={event=>{event.stopPropagation();move(1);}} aria-label="Next item" className="fixed right-2 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/20 bg-white/10 p-3 text-white backdrop-blur hover:bg-white/20 sm:right-7"><ArrowRight size={19}/></button>
  </div>}
 </main>;
}
