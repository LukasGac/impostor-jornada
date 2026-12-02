import fs from 'node:fs/promises';
import './prepare-release.mjs';

const mime = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',json:'application/json',webmanifest:'application/manifest+json',svg:'image/svg+xml',png:'image/png'};
const assets = {};
for (const file of await fs.readdir('dist',{withFileTypes:true})) {
  if (!file.isFile()) continue;
  const type = mime[file.name.split('.').pop()];
  if (!type) continue;
  assets['/'+file.name] = [type,(await fs.readFile('dist/'+file.name)).toString('base64')];
}
const sources = [];
for (const file of ['dist/game.js','dist/categories.js','scripts/rooms.mjs']) {
  const source = await fs.readFile(file,'utf8');
  sources.push(source.replace(/^import .*?;\r?$/gm,'').replace(/^export /gm,''));
}
const handler = await fs.readFile('scripts/worker-handler.js','utf8');
await fs.mkdir('dist/server',{recursive:true});
await fs.writeFile('dist/server/index.js',[...sources,'const assets = '+JSON.stringify(assets)+';',handler].join('\n'));
await fs.mkdir('dist/.openai',{recursive:true});
await fs.copyFile('.openai/hosting.json','dist/.openai/hosting.json');
