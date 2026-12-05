import {spawnSync} from 'node:child_process';
import {mkdirSync,readdirSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
const npmCli=process.env.npm_execpath;if(!npmCli)throw Error('Use npm run build:recovery');
const r=spawnSync(process.execPath,[npmCli,'run','build'],{env:{...process.env,VITE_READ_ONLY:'1'},stdio:'inherit'});
if(r.status!==0)process.exit(r.status??1);
function copyTree(source:string,target:string){mkdirSync(target,{recursive:true});for(const item of readdirSync(source,{withFileTypes:true})){if(item.isDirectory())copyTree(join(source,item.name),join(target,item.name));else copyFileSync(join(source,item.name),join(target,item.name));}}
copyTree('dist','dist-recovery');
console.log('Read-only recovery artifact: dist-recovery');
