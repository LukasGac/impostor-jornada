import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import {localDatabase} from './local-db.mjs';
import {handleRoom} from './rooms.mjs';
const db=localDatabase();
const entries=(await Promise.all(['bible','catholic','general'].map(async name=>JSON.parse(await readFile('dist/'+name+'.json','utf8'))))).flat();
const root = path.resolve('dist');
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.webmanifest':'application/manifest+json', '.png':'image/png', '.svg':'image/svg+xml', '.woff2':'font/woff2' };
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/sala') {
      const parts=[];
      let size=0;
      for await (const chunk of req) {
        size+=chunk.length;
        if (size>2048) {res.writeHead(413);res.end();return;}
        parts.push(chunk);
      }
      const origin='http://'+req.headers.host;
      const request=new Request(new URL('/api/sala',origin),{method:req.method,headers:req.headers,body:req.method==='POST'?Buffer.concat(parts):undefined});
      const response=await handleRoom(request,db,entries);
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(await response.text());return;
    }
    let target = path.resolve(root, '.' + decodeURIComponent(url.pathname));
    if (target !== root && !target.startsWith(root + path.sep)) throw new Error('Invalid path');
    if ((await stat(target)).isDirectory()) target = path.join(target, 'index.html');
    res.writeHead(200, { 'Content-Type': mime[path.extname(target)] || 'application/octet-stream', 'Cache-Control':'no-cache' });
    res.end(await readFile(target));
  } catch { res.writeHead(404); res.end('Not found'); }
});
const host=process.env.HOST || '127.0.0.1', port=Number(process.env.PORT || 4173);
server.listen(port, host, () => console.log('Local: http://'+host+':'+port));
