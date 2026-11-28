import { createClient } from '@supabase/supabase-js';
const url: string = String(import.meta.env.VITE_SUPABASE_URL || 'https://xxrcdbuiimgdaugnlyml.supabase.co');
const key: string = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_oNM2aBkLmdd9oqQxItpGqA_hvkcmRq7');
if (!url || !key) throw new Error('Configure VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY');
export const supabase = createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
