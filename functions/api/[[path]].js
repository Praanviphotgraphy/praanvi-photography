const MIME_EXT = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
const MAX_BYTES = 15 * 1024 * 1024;
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const clean = (value,limit=240) => String(value || "").trim().slice(0,limit);
const slugify = value => String(value || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,48);
const publicUrl = key => "/media/" + String(key).split("/").map(encodeURIComponent).join("/");
function decodeBase64Url(value) {
  const normalized=value.replace(/-/g,"+").replace(/_/g,"/");
  const padded=normalized+"=".repeat((4-normalized.length%4)%4);
  const binary=atob(padded);
  return Uint8Array.from(binary,char=>char.charCodeAt(0));
}
const decodeJwtPart=value=>JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
let jwksCache=null,jwksCacheUntil=0;

export async function verifyAdminEmail(request,env) {
  const token=request.headers.get("Cf-Access-Jwt-Assertion");
  if(!token)throw new Error("Admin sign-in required. Open /admin/ and verify your email OTP.");
  const parts=token.split(".");
  if(parts.length!==3)throw new Error("Access token malformed.");
  const header=decodeJwtPart(parts[0]),claims=decodeJwtPart(parts[1]);
  if(header.alg!=="RS256"||!header.kid)throw new Error("Unsupported Access token.");
  let team=clean(env.ACCESS_TEAM_DOMAIN,180);
  team=team.replace(/^https?:\/\//,"").replace(/\/$/,"");
  const audiences=String(env.CF_ACCESS_AUD||"").split(",").map(x=>x.trim()).filter(Boolean);
  const admins=String(env.ADMIN_EMAILS||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(!team||!audiences.length||!admins.length)throw new Error("Cloudflare admin configuration is incomplete.");
  const issuer="https://"+team,now=Math.floor(Date.now()/1000);
  if(claims.iss!==issuer)throw new Error("Invalid Access issuer.");
  const claimAud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
  if(!claimAud.some(x=>audiences.includes(x)))throw new Error("Invalid Access audience.");
  if(!Number.isFinite(claims.exp)||claims.exp<=now||(claims.nbf&&claims.nbf>now+30))throw new Error("Access session expired or is not active.");
  const email=String(claims.email||"").toLowerCase();
  if(!admins.includes(email))throw new Error("This email is not an authorized administrator.");
  if(!jwksCache||Date.now()>jwksCacheUntil) {
    const response=await fetch(issuer+"/cdn-cgi/access/certs");
    if(!response.ok)throw new Error("Could not load Cloudflare Access signing keys.");
    const keys=await response.json();jwksCache=Array.isArray(keys.keys)?keys.keys:[];jwksCacheUntil=Date.now()+600000;
  }
  let jwk=jwksCache.find(item=>item.kid===header.kid);
  if(!jwk) {
    jwksCache=null;jwksCacheUntil=0;
    const response=await fetch(issuer+"/cdn-cgi/access/certs");
    if(response.ok){const keys=await response.json();jwksCache=Array.isArray(keys.keys)?keys.keys:[];jwksCacheUntil=Date.now()+600000;jwk=jwksCache.find(item=>item.kid===header.kid);}
  }
  if(!jwk)throw new Error("Access signing key not found.");
  const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  const valid=await crypto.subtle.verify({name:"RSASSA-PKCS1-v1_5"},key,decodeBase64Url(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]));
  if(!valid)throw new Error("Access token signature invalid.");
  return email;
}
async function requireAdmin(request,env) {
  try{return await verifyAdminEmail(request,env);}
  catch(error){const message=String(error?.message||"Authentication failed.");return json({error:message},message.includes("configuration is incomplete")?503:401);}
}
const publicDto=row=>({...row,published:Boolean(row.published),is_cover:Boolean(row.is_cover),url:publicUrl(row.object_key)});
const adminDto=row=>({...row,published:Boolean(row.published),is_cover:Boolean(row.is_cover),url:"/api/admin/images/"+encodeURIComponent(row.id)+"/preview"});

export async function onRequest({request,env}) {
  const segments=new URL(request.url).pathname.split("/").filter(Boolean);
  if(!env.DB)return json({error:"Cloudflare D1 binding DB is not configured."},503);

  if(segments.length===2&&segments[0]==="api"&&segments[1]==="gallery"&&request.method==="GET") {
    const [categories,images]=await Promise.all([
      env.DB.prepare("SELECT slug,name,sort_order FROM gallery_categories WHERE active=1 ORDER BY sort_order,name").all(),
      env.DB.prepare("SELECT i.id,i.category_slug,c.name AS category_name,i.title,i.description,i.alt_text,i.sort_order,i.is_cover,i.created_at,i.object_key FROM gallery_images i JOIN gallery_categories c ON c.slug=i.category_slug WHERE i.published=1 AND c.active=1 ORDER BY c.sort_order,i.sort_order,i.created_at DESC LIMIT 600").all()
    ]);
    return json({categories:categories.results||[],images:(images.results||[]).map(publicDto)},200,{"cache-control":"public, max-age=60, s-maxage=300"});
  }
  if(segments.length<3||segments[0]!=="api"||segments[1]!=="admin")return json({error:"Not found."},404);
  const email=await requireAdmin(request,env);
  if(email instanceof Response)return email;
  const section=segments[2],id=segments[3]?decodeURIComponent(segments[3]):"";

  if(section==="me"&&segments.length===3&&request.method==="GET")return json({email});
  if(section==="categories"&&segments.length===3&&request.method==="GET") {
    const result=await env.DB.prepare("SELECT c.slug,c.name,c.sort_order,c.active,COUNT(i.id) AS image_count FROM gallery_categories c LEFT JOIN gallery_images i ON i.category_slug=c.slug GROUP BY c.slug ORDER BY c.sort_order,c.name").all();
    return json({categories:result.results||[]});
  }
  if(section==="categories"&&segments.length===3&&request.method==="POST") {
    let body;try{body=await request.json();}catch{return json({error:"Invalid JSON body."},400);}
    const name=clean(body.name,80),slug=slugify(body.slug||name);
    if(!name||!slug)return json({error:"Enter a category name."},400);
    try{await env.DB.prepare("INSERT INTO gallery_categories(slug,name,sort_order,active) VALUES(?,?,?,1)").bind(slug,name,Number(body.sort_order)||100).run();}
    catch{return json({error:"That category already exists."},409);}
    return json({slug,name},201);
  }
  if(section==="categories"&&id&&segments.length===4&&request.method==="PATCH") {
    let body;try{body=await request.json();}catch{return json({error:"Invalid JSON body."},400);}
    const name=clean(body.name,80);if(!name)return json({error:"Category name is required."},400);
    try{await env.DB.prepare("UPDATE gallery_categories SET name=?,sort_order=?,active=? WHERE slug=?").bind(name,Number(body.sort_order)||100,body.active===false?0:1,id).run();}
    catch{return json({error:"Category could not be updated."},409);}
    return json({success:true});
  }
  if(section==="categories"&&id&&segments.length===4&&request.method==="DELETE") {
    const count=await env.DB.prepare("SELECT COUNT(*) AS count FROM gallery_images WHERE category_slug=?").bind(id).first();
    if(Number(count?.count)>0)return json({error:"Move or delete this category's photos first."},409);
    await env.DB.prepare("DELETE FROM gallery_categories WHERE slug=?").bind(id).run();return json({success:true});
  }
  if(section==="images"&&segments.length===3&&request.method==="GET") {
    const result=await env.DB.prepare("SELECT i.id,i.category_slug,c.name AS category_name,i.object_key,i.title,i.description,i.alt_text,i.mime_type,i.byte_size,i.sort_order,i.published,i.is_cover,i.created_at FROM gallery_images i JOIN gallery_categories c ON c.slug=i.category_slug ORDER BY c.sort_order,i.sort_order,i.created_at DESC").all();
    return json({images:(result.results||[]).map(adminDto)});
  }
  if(section==="images"&&id&&segments.length===5&&segments[4]==="preview"&&request.method==="GET") {
    if(!env.MEDIA)return json({error:"Cloudflare R2 binding MEDIA is not configured."},503);
    const row=await env.DB.prepare("SELECT object_key,mime_type FROM gallery_images WHERE id=?").bind(id).first();
    if(!row)return new Response("Not found",{status:404});
    const object=await env.MEDIA.get(row.object_key);if(!object)return new Response("Not found",{status:404});
    const headers=new Headers();object.writeHttpMetadata(headers);headers.set("content-type",row.mime_type);headers.set("cache-control","private, no-store");headers.set("x-content-type-options","nosniff");
    return new Response(object.body,{headers});
  }
  if(section==="images"&&segments.length===3&&request.method==="POST") {
    if(!env.MEDIA)return json({error:"Cloudflare R2 binding MEDIA is not configured."},503);
    let form;try{form=await request.formData();}catch{return json({error:"Upload form could not be read."},400);}
    const file=form.get("file"),category=clean(form.get("categorySlug"),48);
    if(!file||typeof file.stream!=="function")return json({error:"Choose an image file."},400);
    if(!MIME_EXT[file.type])return json({error:"Only JPG, PNG and WebP are supported."},415);
    if(file.size<1||file.size>MAX_BYTES)return json({error:"Each image must be 15 MB or smaller."},413);
    const categoryRow=await env.DB.prepare("SELECT slug FROM gallery_categories WHERE slug=? AND active=1").bind(category).first();
    if(!categoryRow)return json({error:"Select an active service category."},400);
    const imageId=crypto.randomUUID(),key="gallery/"+imageId+"."+MIME_EXT[file.type];
    const filename=String(file.name||"Praanvi Photography").split(".").slice(0,-1).join(".")||"Praanvi Photography";
    const title=clean(form.get("title"),160)||clean(filename,160),description=clean(form.get("description"),500),alt=clean(form.get("altText"),240)||title;
    const published=form.get("published")==="true"?1:0,isCover=form.get("isCover")==="true"?1:0;
    await env.MEDIA.put(key,file.stream(),{httpMetadata:{contentType:file.type,cacheControl:"private, no-store"}});
    try{
      if(isCover)await env.DB.prepare("UPDATE gallery_images SET is_cover=0 WHERE category_slug=?").bind(category).run();
      await env.DB.prepare("INSERT INTO gallery_images(id,category_slug,object_key,title,description,alt_text,mime_type,byte_size,published,is_cover) VALUES(?,?,?,?,?,?,?,?,?,?)").bind(imageId,category,key,title,description,alt,file.type,file.size,published,isCover).run();
    }catch(error){await env.MEDIA.delete(key);throw error;}
    return json({id:imageId},201);
  }
  if(section==="images"&&id&&segments.length===4&&request.method==="PATCH") {
    let body;try{body=await request.json();}catch{return json({error:"Invalid JSON body."},400);}
    const exists=await env.DB.prepare("SELECT id FROM gallery_images WHERE id=?").bind(id).first();if(!exists)return json({error:"Photo not found."},404);
    const category=clean(body.category_slug,48),categoryRow=await env.DB.prepare("SELECT slug FROM gallery_categories WHERE slug=? AND active=1").bind(category).first();
    if(!categoryRow)return json({error:"Select an active service category."},400);
    const cover=body.is_cover?1:0;if(cover)await env.DB.prepare("UPDATE gallery_images SET is_cover=0 WHERE category_slug=?").bind(category).run();
    await env.DB.prepare("UPDATE gallery_images SET category_slug=?,title=?,description=?,alt_text=?,published=?,is_cover=?,sort_order=?,updated_at=datetime('now') WHERE id=?").bind(category,clean(body.title,160)||"Praanvi Photography",clean(body.description,500),clean(body.alt_text,240)||clean(body.title,160),body.published?1:0,cover,Number(body.sort_order)||100,id).run();
    return json({success:true});
  }
  if(section==="images"&&id&&segments.length===4&&request.method==="DELETE") {
    if(!env.MEDIA)return json({error:"Cloudflare R2 binding MEDIA is not configured."},503);
    const row=await env.DB.prepare("SELECT object_key FROM gallery_images WHERE id=?").bind(id).first();if(!row)return json({error:"Photo not found."},404);
    await env.MEDIA.delete(row.object_key);await env.DB.prepare("DELETE FROM gallery_images WHERE id=?").bind(id).run();return json({success:true});
  }
  return json({error:"Not found."},404);
}
