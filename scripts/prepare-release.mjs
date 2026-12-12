import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
const root=path.resolve('dist');
const pkg=JSON.parse(await fs.readFile('package.json','utf8'));
// _headers is Cloudflare config, never a page asset; dotfiles are never served.
const excluded=new Set(['sw.js','release.js','release.json','_headers']);
const files=(await fs.readdir(root,{withFileTypes:true})).filter(entry=>entry.isFile()&&!entry.name.startsWith('.')&&!excluded.has(entry.name)).map(entry=>entry.name).sort();
let template=(await fs.readFile('scripts/sw-template.js','utf8')).replace(/\r\n/g,'\n');
const digest=createHash('sha256').update(pkg.version).update(template);
// Texto entra no hash com quebra de linha LF: CRLF do Windows e LF do CI dão o mesmo build.
const textFile=/\.(html|js|mjs|css|json|svg|webmanifest|txt)$/;
const lf=buffer=>Buffer.from(buffer.toString('utf8').replace(/\r\n/g,'\n'));
for(const file of files){const data=await fs.readFile(path.join(root,file));digest.update(file).update(textFile.test(file)?lf(data):data);}
const build=digest.digest('hex').slice(0,16);
const metadata={version:pkg.version,build};
await fs.writeFile(path.join(root,'release.js'),`export const VERSION = ${JSON.stringify(pkg.version)};\nexport const BUILD = ${JSON.stringify(build)};\n`);
await fs.writeFile(path.join(root,'release.json'),JSON.stringify(metadata));
const precache=['./',...files.map(name=>'./'+name),'./release.js','./release.json'];
template=template.replace('__CACHE__',`jornada-${build}`).replaceAll('__BUILD__',build).replace('__FILES__',JSON.stringify(precache));
await fs.writeFile(path.join(root,'sw.js'),template);
console.log(`Prepared ${pkg.version} (${build}), ${precache.length} offline assets.`);
