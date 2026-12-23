const cache=new Map();
const CACHE_TTL_MS=15*60*1000;
const clean=value=>typeof value==='string'?value.trim():'';
const stripHtml=value=>clean(String(value||'')
 .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ')
 .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ')
 .replace(/<\/(p|div|li|tr|br|h[1-6])\s*>/gi,'\n')
 .replace(/<[^>]+>/g,' ')
 .replace(/&nbsp;/gi,' ')
 .replace(/&amp;/gi,'&')
 .replace(/&lt;/gi,'<')
 .replace(/&gt;/gi,'>')
 .replace(/&quot;/gi,'"')
 .replace(/&#39;|&apos;/gi,"'")
 .replace(/[ \t]+/g,' ')
 .replace(/\n\s*\n+/g,'\n')
 .trim());
const getConfig=()=>{
 const key=clean(process.env.APICLAY_API_KEY||process.env.JAMB_IBASS_API_KEY);
 if(!key)return null;
 return {key,base:(process.env.APICLAY_JAMB_API_BASE||'https://api.apiclay.com/v1/api/ibassjambgovng').replace(/\/$/,'')};
};
const request=async(path,{method='GET',body,query={}}={})=>{
 const config=getConfig();
 if(!config)throw Object.assign(new Error('The live JAMB course directory is not connected yet.'),{status:503,code:'JAMB_DIRECTORY_NOT_CONFIGURED'});
 const url=new URL(config.base+'/'+path);
 for(const [key,value] of Object.entries(query))if(value!==undefined&&value!==null&&value!=='')url.searchParams.set(key,String(value));
 const response=await fetch(url,{method,headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json',Accept:'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});
 const payload=await response.json().catch(()=>null);
 if(!response.ok)throw Object.assign(new Error(response.status===401?'The JAMB directory connection needs a valid API key.':response.status===402?'The JAMB directory provider has no remaining request credits.':response.status===429?'The JAMB directory is busy. Please try again shortly.':'The JAMB directory could not be reached.'),{status:response.status===401?503:response.status===402?503:response.status===429?429:502,code:'JAMB_DIRECTORY_PROVIDER_ERROR'});
 if(!payload||payload.status==='error'||payload.success===false)throw Object.assign(new Error('The JAMB directory returned an unavailable response.'),{status:502,code:'JAMB_DIRECTORY_PROVIDER_ERROR'});
 return payload;
};
const cached=async(key,loader)=>{
 const entry=cache.get(key);
 if(entry&&entry.expiresAt>Date.now())return entry.value;
 const value=await loader();
 cache.set(key,{value,expiresAt:Date.now()+CACHE_TTL_MS});
 if(cache.size>500){for(const [key,value] of cache)if(value.expiresAt<=Date.now())cache.delete(key);if(cache.size>500)cache.delete(cache.keys().next().value);}
 return value;
};
const dataOf=payload=>payload?.data?.data||payload?.data||[];
export async function searchJambIbassInstitutions({query='',page=1,typeId}={}){
 const term=clean(query).slice(0,100),number=Number(page);
 if(!Number.isInteger(number)||number<1||number>100)return {data:[],pagination:{currentPage:1,lastPage:1,total:0}};
 const key='institutions:'+term.toLowerCase()+':'+number+':'+(typeId||'all');
 const payload=await cached(key,()=>request('search_institutions',{method:'POST',query:{page:number},body:{inst_type:typeId||0,inst_category:0,inst_search:term}}));
 const pageData=payload?.data?.data?payload.data:payload?.data;
 const rows=Array.isArray(pageData?.data)?pageData.data:Array.isArray(dataOf(payload))?dataOf(payload):[];
 return {data:rows.map(row=>({id:String(row.id),name:clean(row.title||row.school_name),address:clean(row.address),state:clean(row.state),ownership:clean(row.ownership),institutionType:Number(row.inst_type)||null,categoryId:Number(row.inst_category)||null,abbreviation:clean(row.abbreviation),sourceReference:'https://ibass.jamb.gov.ng/brochure-by-institution'})).filter(row=>row.id&&row.name),pagination:{currentPage:Number(pageData?.current_page)||number,lastPage:Number(pageData?.last_page)||number,total:Number(pageData?.total)||rows.length}};
}
export async function getJambIbassProgrammes({institutionId,query='',page=1}={}){
 const id=String(institutionId||'').trim(),number=Number(page),term=clean(query).slice(0,100);
 if(!/^\d{1,8}$/.test(id))throw Object.assign(new Error('Choose a valid JAMB institution.'),{status:400});
 if(!Number.isInteger(number)||number<1||number>100)throw Object.assign(new Error('Choose a valid course page.'),{status:400});
 const key='programmes:'+id+':'+term.toLowerCase()+':'+number;
 const payload=await cached(key,()=>request('institution_programmes/'+encodeURIComponent(id),{method:'POST',query:{page:number},body:term?{course_search:term}:{}}));
 const pageData=payload?.data?.data?payload.data:payload?.data;
 const rows=Array.isArray(pageData?.data)?pageData.data:Array.isArray(dataOf(payload))?dataOf(payload):[];
 return {data:rows.map(row=>({id:String(row.id),name:clean(row.title||row.course),category:clean(row.department),status:clean(row.status),utmeSubjects:stripHtml(row.subjects),olevelRequirements:stripHtml(row.utme_requirements),directEntryRequirements:stripHtml(row.de_requirements),remarks:stripHtml(row.remarks),duration:clean(row.duration),modeOfStudy:clean(row.mode_of_study),accreditation:clean(row.accreditation),sourceVerified:clean(row.status).toLowerCase()==='approved',sourceReference:'https://ibass.jamb.gov.ng/brochure-courses?id='+encodeURIComponent(id)})).filter(row=>row.id&&row.name),pagination:{currentPage:Number(pageData?.current_page)||number,lastPage:Number(pageData?.last_page)||number,total:Number(pageData?.total)||rows.length}};
}
export function jambIbassProviderConfigured(){return Boolean(getConfig());}
