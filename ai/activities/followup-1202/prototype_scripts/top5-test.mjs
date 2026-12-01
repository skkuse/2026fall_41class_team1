// 명세서 5.2.4 구조(실제 공고에서 TOP 5 + 활동별 두 선배 조언) 시험. 코드가 마감·링크를 붙이고 검증한다.
// 사용: node scripts/top5-test.mjs [--dry] [--unknown]
import {readFile,writeFile} from 'node:fs/promises';
import {contextForMode} from '../ai/context.mjs';
import {buildRequest} from '../ai/request.mjs';
try{for(const l of (await readFile(new URL('../.env',import.meta.url),'utf8')).split(/\r?\n/)){const m=l.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].trim();}}catch{}
const dry=process.argv.includes('--dry'),INC=process.argv.includes('--unknown'),TODAY=new Date('2026-12-02T00:00:00+09:00');
function parseCsv(t){const rows=[];let row=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c==='"'&&t[i+1]==='"'){f+='"';i++;}else if(c==='"')q=false;else f+=c;}else if(c==='"')q=true;else if(c===','){row.push(f);f='';}else if(c==='\n'){row.push(f);rows.push(row);row=[];f='';}else if(c!=='\r')f+=c;}if(f||row.length){row.push(f);rows.push(row);}const [h,...b]=rows;return b.filter(r=>r.length>1).map(r=>Object.fromEntries(h.map((k,i)=>[k.replace(/^﻿/,''),r[i]??''])));}
const all=parseCsv(await readFile(new URL('../data/announce/activities_undergrad.csv',import.meta.url),'utf8'));
const dead=r=>r.apply_end&&new Date(r.apply_end.slice(0,10)+'T23:59:59+09:00')<TODAY;
const pool=all.filter(r=>(r.apply_end||INC)&&!dead(r));
const cand=pool.map(r=>({announcement_id:r.activity_id,title:r.title.slice(0,100),category:r.category,department:r.department,audience:r.audience,competencies:r.competencies,keywords:r.keywords.slice(0,80),apply_end:r.apply_end?r.apply_end.slice(0,10):'unknown',summary:r.body.replace(/\s+/g,' ').slice(0,200)}));
const plan=JSON.parse(await readFile(new URL('../output/demo-plan-v3.json',import.meta.url),'utf8')),context=contextForMode(plan.context,plan.options.context_mode);
const refs=context.evidence.map(e=>e.id),ids=cand.map(c=>c.announcement_id);
const item={type:'object',additionalProperties:false,properties:{announcement_id:{type:'string',enum:ids},advice_industry:{type:'string',minLength:10,maxLength:260},advice_grad:{type:'string',minLength:10,maxLength:260},evidence_refs:{type:'array',minItems:1,maxItems:4,items:{type:'string',enum:refs}}},required:['announcement_id','advice_industry','advice_grad','evidence_refs']};
const schema={type:'object',additionalProperties:false,properties:{top:{type:'array',minItems:1,maxItems:5,items:item}},required:['top']};
const request=await buildRequest('top5',schema,{student_context:context,today:'2026-12-02',announcements:cand},{budget:3500,model:process.env.OPENAI_MODEL||'gpt-6.1-terra',effort:'medium'});
console.log(`공고 ${all.length}개 중 후보 ${cand.length}개(마감 전${INC?'+마감일 없음':''}), 요청 ${JSON.stringify(request).length}자`);
if(dry)process.exit(0);
const t0=Date.now(),res=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(request)}),body=await res.json();
if(!res.ok){console.error('API 오류',res.status,body.error?.code);process.exit(1);}
const out=JSON.parse((body.output||[]).flatMap(o=>o.type==='message'?o.content||[]:[]).filter(c=>c.type==='output_text').map(c=>c.text).join(''));
console.log(`소요 ${Math.round((Date.now()-t0)/1000)}s in=${body.usage?.input_tokens} out=${body.usage?.output_tokens}`);
const seen=new Set();let bad=0;
out.top.forEach((o,i)=>{const c=all.find(r=>r.activity_id===o.announcement_id);if(seen.has(o.announcement_id))bad++;seen.add(o.announcement_id);if(!c||dead(c))bad++;
 console.log(`\n${i+1}. ${c.title.slice(0,80)}\n   마감 ${(c.apply_end||'unknown').slice(0,10)} | 링크 ${c.apply_url?'있음':'없음'} | ${c.department} | 분류 ${c.category||'-'}\n   현직자: ${o.advice_industry}\n   연구자: ${o.advice_grad}`);});
console.log(`\n검증: 목록 밖·마감 지남·중복 ${bad}건 / 개수 ${out.top.length}`);
await writeFile(new URL(`../output/activity-test/top5${INC?'-unknown':''}.json`,import.meta.url),JSON.stringify(out,null,1));
