const MIME_EXT={ "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp" };
const MAX_BYTES=15*1024*1024;
const reply=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const text=(v,n=240)=>String(v||"").trim().slice(0,n);
const slugify=v=>String(v||"").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48);
const urlFor=k=>"/media/"+String(k).split("/").map(encodeURIComponent).join("/");
function b64url(s){const v=s.replace(/-/g,"+").replace(/_/g,"/");const p=v+"=".repeat((4-v.length%4)%4);const b=atob(p);return Uint8Array.from(b,c=>c.charCodeAt(0));}
function part(s){return JSON.parse(new TextDecoder().decode(b64url(s)));}
let jwksCache=null,jwksUntil=0;
async function verifyAdmin(request,env){
 const token=request.headers.get("Cf-Access-Jwt-Assertion");if(!token)throw new Error("Sign in with your administrator email OTP.");
 const parts=token.split(".");if(parts.length!==3)throw new Error("Access token malformed.");
 const head=part(parts[0]),claims=part(parts[1]);if(head.alg!=="RS256"||!head.kid)throw new Error("Access token is not supported.");
 const team=String(env.ACCESS_TEAM_DOMAIN||"").trim().replace(/^https?:\\/\\//,"").replace(/\\/$/,"");
 const auds=String(env.CF_ACCESS_AUD||"").split(",").map(x=>x.trim()).filter(Boolean);
 const emails=String(env.ADMIN_EMAILS||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
 if(!team||!auds.length||!emails.length)throw new Error("Cloudflare admin configuration is incomplete.");
 const issuer="https://"+team,now=Math.floor(Date.now()/1000);
 if(claims.iss!==issuer)throw new Error("Invalid Access issuer.");
 const aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];if(!aud.some(x=>auds.includes(x)))throw new Error("Invalid Access audience.");
 if(!Number.isFinite(claims.exp)||claims.exp<=now||(claims.nbf&&claims.nbf>now+30))throw new Error("Access session expired.");
 const email=String(claims.email||"").toLowerCase();if(!emails.includes(email))throw new Error("This email is not an authorized administrator.");
 if(!jwksCache||Date.now()>jwksUntil){const r=await fetch(issuer+"/cdn-cgi/access/certs");if(!r.ok)throw new Error("Could not verify Access signing keys.");const j=await r.json();jwksCache=j.keys;jwksUntil=Date.now()+600000;}
 const key=jwksCache.find(k=>k.kid===head.kid);if(!key){jwksCache=null;throw new Error("Access signing key not found.");}
 const cryptoKey=await crypto.subtle.importKey("jwk",key,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
 const ok=await crypto.subtle.verify({name:"RSASSA-PKCS1-v1_5"},cryptoKey,b64url(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]));
 if(!ok)throw new Error("Invalid Access signature.");return email;
}
async function admin(request,env){try{return await verifyAdmin(request,env);}catch(e){return reply({error:e.message},e.message.includes("configuration is incomplete")?503:401);}}
function imageRecord(row){return {...row,published:!!row.published,is_cover:!!row.is_cover,url:urlFor(row.object_key)};}
export async function onRequest({request,env}){
 const path=new URL(request.url).pathname.replace(/\\/+$/,"")||"/";
 if(!env.DB)return reply({error:"D1 binding DB is not configured."},503);
 if(path==="/api/gallery"&&request.method==="GET"){
  const [cats,imgs]=await Promise.all([
   env.DB.prepare("SELECT slug,name,sort_order FROM gallery_categories WHERE active=1 ORDER BY sort_order,name").all(),
   env.DB.prepare("SELECT i.id,i.category_slug,c.name AS category_name,i.title,i.description,i.alt_text,i.sort_order,i.is_cover,i.created_at,i.object_key FROM gallery_images i JOIN gallery_categories c ON c.slug=i.category_slug WHERE i.published=1 AND c.active=1 ORDER BY c.sort_order,i.sort_order,i.created_at DESC LIMIT 600").all()
  ]);
  return reply({categories:cats.results||[],images:(imgs.results||[]).map(imageRecord)},200,{"cache-control":"public, max-age=60, s-maxage=300"});
 }
 if(!path.startsWith("/api/admin/"))return reply({error:"Not found."},404);
 const email=await admin(request,env);if(email instanceof Response)return email;
 const route=path.slice("/api/admin".length);
 if(route==="/me"&&request.method==="GET")return reply({email});
 if(route==="/categories"&&request.method==="GET"){
  const q=await env.DB.prepare("SELECT c.slug,c.name,c.sort_order,c.active,COUNT(i.id) AS image_count FROM gallery_categories c LEFT JOIN gallery_images i ON i.category_slug=c.slug GROUP BY c.slug ORDER BY c.sort_order,c.name").all();
  return reply({categories:q.results||[]});
 }
 if(route==="/categories"&&request.method==="POST"){
  let b;try{b=await request.json()}catch{return reply({error:"Invalid JSON."},400);}
  const name=text(b.name,80),slug=slugify(b.slug||name);if(!name||!slug)return reply({error:"Category name is required."},400);
  try{await env.DB.prepare("INSERT INTO gallery_categories(slug,name,sort_order,active) VALUES(?,?,?,1)").bind(slug,name,Number(b.sort_order)||100).run();}
  catch{return reply({error:"That category already exists."},409);}
  return reply({slug,name},201);
 }
 const categoryMatch=route.match(/^\\/categories\\/([^/]+)$/);
 if(categoryMatch&&request.method==="PATCH"){
  let b;try{b=await request.json()}catch{return reply({error:"Invalid JSON."},400);}
  const name=text(b.name,80);if(!name)return reply({error:"Category name required."},400);
  try{await env.DB.prepare("UPDATE gallery_categories SET name=?,sort_order=?,active=? WHERE slug=?").bind(name,Number(b.sort_order)||100,b.active===false?0:1,categoryMatch[1]).run();}
  catch{return reply({error:"Category could not be updated."},409);}return reply({success:true});
 }
 if(categoryMatch&&request.method==="DELETE"){
  const q=await env.DB.prepare("SELECT COUNT(*) AS n FROM gallery_images WHERE category_slug=?").bind(categoryMatch[1]).first();
  if(Number(q?.n)>0)return reply({error:"Move or delete photos in this category first."},409);
  await env.DB.prepare("DELETE FROM gallery_categories WHERE slug=?").bind(categoryMatch[1]).run();return reply({success:true});
 }
 if(route==="/images"&&request.method==="GET"){
  const q=await env.DB.prepare("SELECT i.id,i.category_slug,c.name AS category_name,i.object_key,i.title,i.description,i.alt_text,i.mime_type,i.byte_size,i.sort_order,i.published,i.is_cover,i.created_at FROM gallery_images i JOIN gallery_categories c ON c.slug=i.category_slug ORDER BY c.sort_order,i.sort_order,i.created_at DESC").all();
  return reply({images:(q.results||[]).map(imageRecord)});
 }
 if(route==="/images"&&request.method==="POST"){
  if(!env.MEDIA)return reply({error:"R2 binding MEDIA is not configured."},503);
  let form;try{form=await request.formData()}catch{return reply({error:"Upload form could not be read."},400);}
  const file=form.get("file"),category=text(form.get("categorySlug"),48);
  if(!file||typeof file.stream!=="function")return reply({error:"Choose an image file."},400);
  if(!MIME_EXT[file.type])return reply({error:"Only JPG, PNG and WebP are supported."},415);
  if(file.size<1||file.size>MAX_BYTES)return reply({error:"Each image must be 15 MB or smaller."},413);
  const cat=await env.DB.prepare("SELECT slug FROM gallery_categories WHERE slug=? AND active=1").bind(category).first();
  if(!cat)return reply({error:"Select an active category."},400);
  const id=crypto.randomUUID(),key="gallery/"+id+"."+MIME_EXT[file.type];
  const title=text(form.get("title"),160)||text(file.name.replace(/\\.[^.]+$/,""),160)||"Praanvi Photography";
  const description=text(form.get("description"),500),alt=text(form.get("altText"),240)||title;
  const published=form.get("published")==="true"?1:0,isCover=form.get("isCover")==="true"?1:0;
  await env.MEDIA.put(key,file.stream(),{httpMetadata:{contentType:file.type,cacheControl:"public, max-age=31536000, immutable"}});
  try{
   if(isCover)await env.DB.prepare("UPDATE gallery_images SET is_cover=0 WHERE category_slug=?").bind(category).run();
   await env.DB.prepare("INSERT INTO gallery_images(id,category_slug,object_key,title,description,alt_text,mime_type,byte_size,published,is_cover) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(id,category,key,title,description,alt,file.type,file.size,published,isCover).run();
  }catch(e){await env.MEDIA.delete(key);throw e;}
  return reply({id,url:urlFor(key)},201);
 }
 const imageMatch=route.match(/^\\/images\\/([^/]+)$/);
 if(imageMatch&&request.method==="PATCH"){
  let b;try{b=await request.json()}catch{return reply({error:"Invalid JSON."},400);}
  const current=await env.DB.prepare("SELECT id FROM gallery_images WHERE id=?").bind(imageMatch[1]).first();
  if(!current)return reply({error:"Photo not found."},404);
  const category=text(b.category_slug,48),cat=await env.DB.prepare("SELECT slug FROM gallery_categories WHERE slug=? AND active=1").bind(category).first();
  if(!cat)return reply({error:"Select an active category."},400);
  const cover=b.is_cover?1:0;if(cover)await env.DB.prepare("UPDATE gallery_images SET is_cover=0 WHERE category_slug=?").bind(category).run();
  await env.DB.prepare("UPDATE gallery_images SET category_slug=?,title=?,description=?,alt_text=?,published=?,is_cover=?,sort_order=?,updated_at=datetime('now') WHERE id=?").bind(category,text(b.title,160)||"Praanvi Photography",text(b.description,500),text(b.alt_text,240),b.published?1:0,cover,Number(b.sort_order)||100,imageMatch[1]).run();
  return reply({success:true});
 }
 if(imageMatch&&request.method==="DELETE"){
  if(!env.MEDIA)return reply({error:"R2 binding MEDIA is not configured."},503);
  const row=await env.DB.prepare("SELECT object_key FROM gallery_images WHERE id=?").bind(imageMatch[1]).first();
  if(!row)return reply({error:"Photo not found."},404);
  await env.MEDIA.delete(row.object_key);await env.DB.prepare("DELETE FROM gallery_images WHERE id=?").bind(imageMatch[1]).run();return reply({success:true});
 }
 return reply({error:"Not found."},404);
}
