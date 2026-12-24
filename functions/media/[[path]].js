export async function onRequest({request,env}){
 if(!env.MEDIA)return new Response("Image storage is not configured.",{status:503});
 const prefix="/media/",path=new URL(request.url).pathname;
 const key=path.startsWith(prefix)?decodeURIComponent(path.slice(prefix.length)):"";
 if(!key.startsWith("gallery/")||key.includes("..")||key.includes("\\\\"))return new Response("Not found",{status:404});
 const object=await env.MEDIA.get(key);if(!object)return new Response("Not found",{status:404});
 const headers=new Headers();object.writeHttpMetadata(headers);headers.set("etag",object.httpEtag);headers.set("cache-control","public, max-age=31536000, immutable");headers.set("x-content-type-options","nosniff");
 return new Response(object.body,{headers});
}
