import crypto from 'node:crypto';
import {Router} from 'express';
import {supabaseAdmin as db} from './db.js';
const staffRouter=Router(),publicRouter=Router(),wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const bucket='upec-site-media',maxBytes=10*1024*1024;
const types={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
const contentAccess=(req,res,next)=>req.staff?.permissions?.includes('content.manage')?next():res.status(403).json({error:'Website content permission denied.'});
staffRouter.use(contentAccess);
staffRouter.get('/media',wrap(async(_req,res)=>{
 const {data,error}=await db.from('upec_site_media').select('id,title,alt_text,caption,category,storage_path,mime_type,file_size,is_gallery,status,upload_complete,created_at,updated_at').order('created_at',{ascending:false}).limit(300);
 if(error)throw error;
 res.json({media:(data||[]).map(x=>({...x,url:db.storage.from(bucket).getPublicUrl(x.storage_path).data.publicUrl}))});
}));
staffRouter.post('/media/upload-init',wrap(async(req,res)=>{
 const {title,altText,caption='',category='General',mimeType,fileSize,isGallery=false}=req.body||{};
 if(typeof title!=='string'||title.trim().length<2||title.length>160||typeof altText!=='string'||altText.trim().length<2||altText.length>250||typeof caption!=='string'||caption.length>600||typeof category!=='string'||category.trim().length<2||category.length>80||!Object.hasOwn(types,mimeType)||!Number.isInteger(fileSize)||fileSize<1||fileSize>maxBytes||typeof isGallery!=='boolean')return res.status(400).json({error:'Check the image details, format and file size. JPEG, PNG, WebP and GIF up to 10 MB are supported.'});
 const path=req.actor.sub+'/'+crypto.randomUUID()+'.'+types[mimeType];
 const {data:record,error}=await db.from('upec_site_media').insert({title:title.trim(),alt_text:altText.trim(),caption:caption.trim(),category:category.trim(),storage_path:path,mime_type:mimeType,file_size:fileSize,is_gallery:isGallery,status:'draft',upload_complete:false,created_by:req.actor.sub}).select('id').single();
 if(error)throw error;
 const signed=await db.storage.from(bucket).createSignedUploadUrl(path);
 if(signed.error){await db.from('upec_site_media').delete().eq('id',record.id);throw signed.error;}
 res.status(201).json({mediaId:record.id,uploadUrl:signed.data.signedUrl,maxBytes});
}));
staffRouter.post('/media/:id/upload-verify',wrap(async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:'Invalid media ID.'});
 const {data:item,error}=await db.from('upec_site_media').select('id,storage_path,file_size,mime_type,created_by').eq('id',req.params.id).maybeSingle();
 if(error)throw error;if(!item)return res.status(404).json({error:'Media item not found.'});
 if(item.created_by!==req.actor.sub&&!['admin','super_admin'].includes(req.staff.role))return res.status(403).json({error:'You cannot verify this upload.'});
 const slash=item.storage_path.lastIndexOf('/'),filename=item.storage_path.slice(slash+1);
 const {data:files,error:storageError}=await db.storage.from(bucket).list(item.storage_path.slice(0,slash),{search:filename,limit:20});
 if(storageError)throw storageError;
 const file=(files||[]).find(x=>x.name===filename);
 if(!file?.metadata||Number(file.metadata.size)<1)return res.status(409).json({error:'Image upload is incomplete.'});
 if(Number(file.metadata.size)>maxBytes||Number(file.metadata.size)!==Number(item.file_size)){await db.storage.from(bucket).remove([item.storage_path]);return res.status(413).json({error:'Uploaded image size did not match the selected file.'});}
 if(file.metadata.mimetype&&file.metadata.mimetype!==item.mime_type){await db.storage.from(bucket).remove([item.storage_path]);return res.status(415).json({error:'Uploaded image format did not match the selected file.'});}
 const {error:updateError}=await db.from('upec_site_media').update({upload_complete:true,updated_at:new Date().toISOString()}).eq('id',item.id);
 if(updateError)throw updateError;res.json({complete:true,mediaId:item.id});
}));
staffRouter.patch('/media/:id',wrap(async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:'Invalid media ID.'});
 const body=req.body||{},updates={updated_at:new Date().toISOString()};
 for(const [key,col,min,max] of [['title','title',2,160],['altText','alt_text',2,250],['category','category',2,80]]){
  if(body[key]!==undefined){if(typeof body[key]!=='string'||body[key].trim().length<min||body[key].length>max)return res.status(400).json({error:'Invalid '+key+'.'});updates[col]=body[key].trim();}
 }
 if(body.caption!==undefined){if(typeof body.caption!=='string'||body.caption.length>600)return res.status(400).json({error:'Caption must be 600 characters or fewer.'});updates.caption=body.caption.trim();}
 if(body.isGallery!==undefined){if(typeof body.isGallery!=='boolean')return res.status(400).json({error:'Invalid gallery selection.'});updates.is_gallery=body.isGallery;if(!body.isGallery)updates.status='draft';}
 if(body.status!==undefined){if(!['draft','published'].includes(body.status))return res.status(400).json({error:'Invalid media status.'});if(!['admin','super_admin'].includes(req.staff.role))return res.status(403).json({error:'Only administrators can publish gallery images.'});updates.status=body.status;}
 const {data:old,error:lookup}=await db.from('upec_site_media').select('id,upload_complete,is_gallery').eq('id',req.params.id).maybeSingle();
 if(lookup)throw lookup;if(!old)return res.status(404).json({error:'Media item not found.'});
 const gallery=updates.is_gallery??old.is_gallery;
 if(gallery&&updates.status==='published'&&!old.upload_complete)return res.status(409).json({error:'Verify the image upload before publishing it.'});
 if(updates.status==='published'&&!gallery)return res.status(400).json({error:'Add this item to the gallery before publishing.'});
 const {data,error}=await db.from('upec_site_media').update(updates).eq('id',req.params.id).select('id,title,alt_text,caption,category,storage_path,mime_type,file_size,is_gallery,status,upload_complete,created_at,updated_at').single();
 if(error)throw error;res.json({media:{...data,url:db.storage.from(bucket).getPublicUrl(data.storage_path).data.publicUrl}});
}));
staffRouter.delete('/media/:id',wrap(async(req,res)=>{
 if(!uuid(req.params.id))return res.status(400).json({error:'Invalid media ID.'});
 const {data:item,error}=await db.from('upec_site_media').select('id,storage_path').eq('id',req.params.id).maybeSingle();
 if(error)throw error;if(!item)return res.status(404).json({error:'Media item not found.'});
 const {error:removeError}=await db.storage.from(bucket).remove([item.storage_path]);if(removeError)throw removeError;
 const {error:deleteError}=await db.from('upec_site_media').delete().eq('id',item.id);if(deleteError)throw deleteError;
 res.json({deleted:true,id:item.id});
}));
publicRouter.get('/gallery',wrap(async(_req,res)=>{
 const {data,error}=await db.from('upec_site_media').select('id,title,alt_text,caption,category,storage_path,created_at').eq('is_gallery',true).eq('status','published').eq('upload_complete',true).order('created_at',{ascending:false}).limit(100);
 if(error)throw error;res.set('Cache-Control','public, max-age=60, stale-while-revalidate=300');
 res.json({items:(data||[]).map(x=>({id:x.id,title:x.title,altText:x.alt_text,caption:x.caption,category:x.category,url:db.storage.from(bucket).getPublicUrl(x.storage_path).data.publicUrl,createdAt:x.created_at}))});
}));
export {staffRouter as siteContentStaff,publicRouter as siteContentPublic};
