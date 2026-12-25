import {readFileSync} from 'node:fs';
import type {Program} from '../src/types';
import {mergeRequirements} from '../src/preparation/requirements';
const programs=JSON.parse(readFileSync('public/data/programs.json','utf8'));
const byId=new Map<string,Program>(programs.programs.map((p:Program)=>[p.id,p]));
const brochure=JSON.parse(readFileSync('public/data/brochure.json','utf8'));
for(const id of Object.keys(brochure.programs))if(!byId.has(id)||!brochure.schools[byId.get(id)!.school])throw Error(`簡章資料對不到校系 ${id}`);
for(const s of Object.keys(brochure.captcha))if(!programs.programs.some((p:Program)=>p.school===s))throw Error(`驗證碼名單對不到學校 ${s}`);
const r=mergeRequirements(JSON.parse(readFileSync('public/data/requirements.json','utf8')),brochure,byId);
for(const p of Object.values(r.programs)){const current=byId.get(p.programId);if(!current||current.school!==p.school||current.deptDisplay!==p.deptDisplay||current.plan!==p.plan)throw Error(`校系身分不符 ${p.programId}`);}
console.log(`requirements: ${Object.keys(r.programs).length} programs validated`);
