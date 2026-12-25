import {it,expect} from 'vitest';
import {mkdtempSync,mkdirSync,copyFileSync,readdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {spawnSync} from 'node:child_process';
it('P08 真正sync腳本在隔離fixture中執行，手動要求檔bytes保持一致',()=>{
 const parent=resolve('.verification-tmp');mkdirSync(parent,{recursive:true});const root=mkdtempSync(resolve(parent,'sync-'));
 try{for(const dir of ['scripts','src/lib']){mkdirSync(resolve(root,dir),{recursive:true});for(const file of readdirSync(dir))copyFileSync(resolve(dir,file),resolve(root,dir,file));}copyFileSync('src/types.ts',resolve(root,'src/types.ts'));mkdirSync(resolve(root,'public/data'),{recursive:true});mkdirSync(resolve(root,'data'),{recursive:true});writeFileSync(resolve(root,'package.json'),'{"type":"module"}');const required=readFileSync('public/data/requirements.json','utf8');writeFileSync(resolve(root,'public/data/requirements.json'),required);const csv=readFileSync('tests/fixtures/sheet.csv','utf8'),html=readFileSync('tests/fixtures/moe.html','utf8');writeFileSync(resolve(root,'entry.ts'),`globalThis.fetch=async(input)=>new Response(String(input).includes('docs.google.com')?${JSON.stringify(csv)}:${JSON.stringify(html)});await import('./scripts/sync.ts');`);const run=spawnSync(process.execPath,['--import','tsx',resolve(root,'entry.ts')],{cwd:root,encoding:'utf8',timeout:20000});expect(run.status,run.stderr).toBe(0);expect(readFileSync(resolve(root,'public/data/requirements.json'),'utf8')).toBe(required);expect(JSON.parse(readFileSync(resolve(root,'public/data/programs.json'),'utf8')).programs.length).toBeGreaterThan(0);
 }finally{if(!resolve(root).startsWith(parent+sep))throw Error('cleanup outside fixture workspace');rmSync(root,{recursive:true,force:true});}
},30_000);
