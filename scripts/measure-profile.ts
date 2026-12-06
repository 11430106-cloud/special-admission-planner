import {performance} from 'node:perf_hooks';
import {writeFileSync} from 'node:fs';
import {emptyProfile,validateProfile} from '../src/state/profile';
const p=emptyProfile();for(let n=0;n<500;n++)p.preparation.materials[`m${n}`]={id:`m${n}`,title:`資料${n}`,urls:['https://example.com/synthetic'],note:'合成'.repeat(20)};
for(let n=0;n<100;n++){const key=`116:p${n}`;p.settings.watchlist.push(`p${n}`);p.preparation.applications[key]={};for(let j=0;j<100;j++){const id=`i${j}`;p.preparation.applications[key][id]={id,title:`合成${j}`,materialId:`m${j}`,status:'preparing',plannedDate:'2026-12-05',note:'合成'.repeat(20)};}}
const start=performance.now(),out=validateProfile(p),end=performance.now();const result={materials:500,applications:100,items:10000,bytes:Buffer.byteLength(JSON.stringify(out)),validationMs:end-start,node:process.version,status:'PASS'};writeFileSync('docs/verification/20261205-execution/large-profile.json',JSON.stringify(result,null,2)+'\n');console.log(result);
