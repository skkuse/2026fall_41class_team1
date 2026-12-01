// 실제 비교과 공고(규성 님 수집 56개) 연결 시험: 코드로 마감·학부 대상을 거른 뒤, GPT가 선배별로 1개(또는 없음)를 고른다.
// 사용: node scripts/announce-test.mjs [--dry]   (저장된 샘플의 첫 학기 + output/activity-test/single-max1.json 활동 유형 사용)
import {readFile,writeFile} from 'node:fs/promises';
import {contextForMode} from '../ai/context.mjs';
import {buildRequest} from '../ai/request.mjs';
import {ACTIVITIES} from '../ai/activities.mjs';
try{for(const l of (await readFile(new URL('../.env',import.meta.url),'utf8')).split(/\r?\n/)){const m=l.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].trim();}}catch{}
const dry=process.argv.includes('--dry');
const TODAY=new Date('2026-12-02T00:00:00+09:00');
function parseCsv(t){const rows=[];let row=[],f='',q=false;for(let i=0;i<t.length;i++){const c=t[i];if(q){if(c==='"'&&t[i+1]==='"'){f+='"';i++;}else if(c==='"')q=false;else f+=c;}else if(c==='"')q=true;else if(c===','){row.push(f);f='';}else if(c==='\n'){row.push(f);rows.push(row);row=[];f='';}else if(c!=='\r')f+=c;}if(f||row.length){row.push(f);rows.push(row);}const [h,...b]=rows;return b.filter(r=>r.length>1).map(r=>Object.fromEntries(h.map((k,i)=>[k.replace(/^﻿/,''),r[i]??''])));}
const all=parseCsv(await readFile(new URL('../data/announce/activities_undergrad.csv',import.meta.url),'utf8'));
const INC_UNKNOWN=process.argv.includes('--unknown');
const dead=r=>r.apply_end&&new Date(r.apply_end.slice(0,10)+'T23:59:59+09:00')<TODAY;

const known=all.filter(r=>(r.apply_end||INC_UNKNOWN)&&!dead(r)),unknown=all.filter(r=>!r.apply_end),expired=all.filter(dead);
console.log(`공고 ${all.length}개: 마감 전 ${known.length}, 마감일 없음 ${unknown.length}${INC_UNKNOWN?"(포함)":"(제외)"}, 마감 지남 ${expired.length}(제외)`);
const cand=known.map(r=>({announcement_id:r.activity_id,title:r.title.slice(0,90),category:r.category,department:r.department,competencies:r.competencies,keywords:r.keywords.slice(0,80),apply_end:r.apply_end?r.apply_end.slice(0,10):'unknown',has_apply_link:Boolean(r.apply_url),summary:r.body.replace(/\s+/g,' ').slice(0,160)}));
const plan=JSON.parse(await readFile(new URL('../output/demo-plan-v3.json',import.meta.url),'utf8')),acts=JSON.parse(await readFile(new URL('../output/activity-test/single-max1.json',import.meta.url),'utf8'));
const context=contextForMode(plan.context,plan.options.context_mode),term=plan.planning_semesters[0],first=acts.semesters.find(s=>s.semester===term);
const typeOf=a=>({activity_id:a.activity_id,name:ACTIVITIES.find(x=>x.activity_id===a.activity_id)?.name});
const ids=cand.map(c=>c.announcement_id),pick={type:'object',additionalProperties:false,properties:{announcement_id:{type:'string',enum:[...ids,'NONE']},matched_activity_id:{type:'string',enum:[...ACTIVITIES.map(a=>a.activity_id),'NONE']},reason:{type:'string',minLength:1,maxLength:240}},required:['announcement_id','matched_activity_id','reason']};
const schema={type:'object',additionalProperties:false,properties:{industry:pick,grad:pick},required:['industry','grad']};
const input={student_context:context,semester:term,activity_types:{industry:first.industry.map(typeOf),grad:first.grad.map(typeOf)},announcements:cand};
const request=await buildRequest('announce',schema,input,{budget:2500,model:process.env.OPENAI_MODEL||'gpt-6.1-terra',effort:'medium'});
if(process.argv.includes('--loose'))request.input[0].content+='\n활동 유형과 정확히 같지 않아도, 학생의 분야·직무·진로(J/G)·접근에 실제로 도움이 되고 이 선배 관점에 어울리는 공고이면 고를 수 있다. 다만 소프트웨어학과 학부생과 무관한 공고는 고르지 않는다. 마감일이 unknown이면 본문에 지난 날짜가 보이는지 확인하고, 불확실하면 고르지 않는다.';
console.log(`요청 문자수 ${JSON.stringify(request).length}, 후보 ${cand.length}개, 학기 ${term}, 활동 유형 ${JSON.stringify(input.activity_types)}`);
if(dry)process.exit(0);
const t0=Date.now(),res=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify(request)}),body=await res.json();
if(!res.ok){console.error('API 오류',res.status,body.error?.code);process.exit(1);}
const text=(body.output||[]).flatMap(o=>o.type==='message'?o.content||[]:[]).filter(c=>c.type==='output_text').map(c=>c.text).join(''),out=JSON.parse(text);
console.log(`소요 ${Math.round((Date.now()-t0)/1000)}s in=${body.usage?.input_tokens} out=${body.usage?.output_tokens}`);
for(const p of ['industry','grad']){const o=out[p],c=all.find(r=>r.activity_id===o.announcement_id);console.log(`\n[${p==='industry'?'현직자':'연구자'}] ${o.announcement_id}${c?` | ${c.title.slice(0,70)} | 마감 ${(c.apply_end||'unknown').slice(0,10)} | 링크 ${c.apply_url?'있음':'없음'} | 부서 ${c.department}`:''}\n  유형 ${o.matched_activity_id} | ${o.reason}`);}
await writeFile(new URL('../output/activity-test/announce.json',import.meta.url),JSON.stringify({input_summary:{term,candidates:cand.length},out},null,1));
