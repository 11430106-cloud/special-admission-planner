import {createServer} from 'node:http';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {resolve,sep,extname} from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {emptyProfile} from '../src/state/profile';
const root=resolve('dist-recovery');
const server=createServer((req,res)=>{
 const path=decodeURIComponent(new URL(req.url!,'http://127.0.0.1').pathname).replace(/^\/special-admission-planner\//,'');
 const file=resolve(root,path||'index.html');if(!file.startsWith(root+sep)||!existsSync(file)){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'} as Record<string,string>)[extname(file)]??'application/octet-stream');res.end(readFileSync(file));
});
await new Promise<void>(r=>server.listen(4175,'127.0.0.1',r));
const browser=await chromium.launch();
try{
 const preparation={version:1,materials:{m:{id:'m',title:'合成回滾材料',urls:[]}},applications:{'116:10ldb84':{i:{id:'i',title:'合成回滾材料',materialId:'m',status:'ready',plannedDate:'',note:'合成備註'}}},compareSelection:[]};
 const v2={version:2,academicYear:116,revision:5,settings:JSON.stringify({version:1,settings:'f:10ldb84.t:l.n:0',portfolio:{},feeOverrides:{}}),preparation};
 const v3={...emptyProfile(),revision:8,preparation,settings:{...emptyProfile().settings,watchlist:['10ldb84']}};
 const cases=[];
 for(const [version,fixture]of [[2,v2],[3,v3]] as const){
  const key=`sap_profile_v${version}_116`,raw=JSON.stringify(fixture),context=await browser.newContext(),page=await context.newPage();
  await page.addInitScript(({key,raw})=>localStorage.setItem(key,raw),{key,raw});
  await page.goto('http://127.0.0.1:4175/special-admission-planner/');
  await page.getByRole('button',{name:'我的申請',exact:true}).click();await page.locator('#school-10ldb84').click();
  await page.getByText('合成回滾材料',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'新增材料項目',exact:true}).isDisabled(),true);
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),raw);
  if(version===2)assert.equal(await page.evaluate(()=>localStorage.getItem('sap_profile_v3_116')),null);
  await page.getByRole('button',{name:'關閉',exact:true}).click();await page.getByRole('button',{name:'設定',exact:true}).click();
  const wait=page.waitForEvent('download');await page.getByRole('button',{name:'匯出私人備份',exact:true}).click();const download=await wait;
  assert.equal(readFileSync((await download.path())!,'utf8'),raw);
  cases.push({caseId:`ROLLBACK-V${version}`,target:'read-only production build',expected:'Existing data readable; editing disabled; storage and export byte-identical',actual:'all assertions matched',status:'PASS'});await context.close();
 }
 writeFileSync('docs/verification/20261205-execution/recovery-result.json',JSON.stringify({browser:browser.version(),cases},null,2)+'\n');console.log('ROLLBACK V2/V3 PASS');
}finally{await browser.close();server.close();}
