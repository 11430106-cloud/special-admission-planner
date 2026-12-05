import {readFileSync} from 'node:fs';
import {validateRequirements} from '../src/preparation/requirements';
const programs=JSON.parse(readFileSync('public/data/programs.json','utf8'));
const r=validateRequirements(JSON.parse(readFileSync('public/data/requirements.json','utf8')),new Set(programs.programs.map((p:{id:string})=>p.id)));
for(const p of Object.values(r.programs)){const current=programs.programs.find((x:{id:string})=>x.id===p.programId);if(current.school!==p.school||current.deptDisplay!==p.deptDisplay||current.plan!==p.plan)throw Error(`校系身分不符 ${p.programId}`);}
console.log(`requirements: ${Object.keys(r.programs).length} programs validated`);
