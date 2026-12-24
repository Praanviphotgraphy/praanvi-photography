export async function onRequest({request,env}) {
  if(!env.MEDIA||!env.DB)return new Response("Image storage is not configured.",{status:503});
  const pathname=new URL(request.url).pathname,prefix="/media/";
  let key="";
  try{key=pathname.startsWith(prefix)?decodeURIComponent(pathname.slice(prefix.length)):"";}catch{return new Response("Not found",{status:404});}
  if(!key.startsWith("gallery/")||key.includes("..")||key.includes("\\"))return new Response("Not found",{status:404});
  const image=await env.DB.prepare("SELECT mime_type FROM gallery_images WHERE object_key=? AND published=1").bind(key).first();
  if(!image)return new Response("Not found",{status:404});
  const object=await env.MEDIA.get(key);if(!object)return new Response("Not found",{status:404});
  const headers=new Headers();object.writeHttpMetadata(headers);headers.set("content-type",image.mime_type);headers.set("etag",object.httpEtag);
  headers.set("cache-control","public, max-age=300, s-maxage=300");headers.set("x-content-type-options","nosniff");
  return new Response(object.body,{headers});
}
