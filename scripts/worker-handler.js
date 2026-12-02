function assetBytes(key) {
  return Uint8Array.from(atob(assets[key][1]), c=>c.charCodeAt(0));
}
let catalog;
export default {
  async fetch(request,env) {
    const path = new URL(request.url).pathname;
    if (path==='/api/sala') {
      catalog ??= ['bible','catholic','general'].flatMap(name=>JSON.parse(new TextDecoder().decode(assetBytes('/'+name+'.json'))));
      try {return await handleRoom(request,env.DB,catalog);}
      catch(error) {
        console.error('Room service:',error.message);
        return Response.json({error:'Sala temporariamente indisponível.'},{status:503,headers:{'Cache-Control':'no-store'}});
      }
    }
    const key=path==='/' ? '/index.html' : path;
    if (!Object.hasOwn(assets,key)) return new Response('Página não encontrada.',{status:404});
    return new Response(request.method==='HEAD' ? null : assetBytes(key),{headers:{'Content-Type':assets[key][0],'Cache-Control':'no-cache'}});
  }
};
