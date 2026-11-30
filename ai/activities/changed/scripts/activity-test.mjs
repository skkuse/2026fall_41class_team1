// 비교과 개선 시험: 저장된 샘플의 선별·경로를 재사용하고 학기 설명 호출만 다시 실행한다.
// 사용: node scripts/activity-test.mjs [--dry] [--variant parallel|sequential|both]
//  --dry  API를 호출하지 않고 요청 크기만 출력한다.
// 키는 .env 또는 환경변수 OPENAI_API_KEY에서 읽는다. 호출 수: parallel 4회 + sequential 4회.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createProvider,ACTIVITIES} from '../ai/index.mjs';
import {contextForMode} from '../ai/context.mjs';
import {expectedPairs,semesterSchema} from '../ai/contracts.mjs';
import {buildRequest} from '../ai/request.mjs';
try{for(const l of (await readFile(new URL('../.env',import.meta.url),'utf8')).split(/\r?\n/)){const m=l.match(/^([A-Z_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].trim();}}catch{}
const dry=process.argv.includes('--dry');
const variant=process.argv.includes('--variant')?process.argv[process.argv.indexOf('--variant')+1]:'both';
const read=async p=>JSON.parse(await readFile(new URL(p,import.meta.url),'utf8'));
const plan=await read('../output/demo-plan-v3.json'),catalog=(await read('../data/courses.json')).courses;
const context=contextForMode(plan.context,plan.options.context_mode),terms=plan.planning_semesters;
const metadata=plan.pool.courses.map(c=>catalog.find(d=>d.course_id===c.course_id));
const ai=createProvider({onUsage:u=>console.log(`  [${u.stage}] ${Math.round(u.elapsed_ms/1000)}s in=${u.usage?.input_tokens} out=${u.usage?.output_tokens}`)});
const nameOf=id=>ACTIVITIES.find(a=>a.activity_id===id)?.name||id;
function stats(label,details){
  const rows=['industry','grad'].map(p=>terms.flatMap(s=>(details[s]?.activities?.[p]||[]).map(a=>a.activity_id)));
  const all=rows.flat(),uniq=new Set(all);
  const repeats=rows.map(r=>r.length-new Set(r).size);
  const consecutive=['industry','grad'].map(p=>terms.slice(1).filter((s,i)=>{const prev=(details[terms[i]]?.activities?.[p]||[]).map(a=>a.activity_id);return (details[s]?.activities?.[p]||[]).some(a=>prev.includes(a.activity_id));}).length);
  const by=k=>{const m={};for(const id of all){const v=ACTIVITIES.find(a=>a.activity_id===id)?.[k];m[v]=(m[v]||0)+1;}return JSON.stringify(m);};
  console.log(`\n== ${label}\n활동 ${all.length}개, 고유 ${uniq.size}개, 관점별 반복 ${repeats.join('/')}, 연속학기 반복 ${consecutive.join('/')}\n 부담 ${by('effort')}\n 묶음 ${by('group')}`);
  for(const s of terms)for(const p of ['industry','grad'])for(const a of details[s]?.activities?.[p]||[])console.log(` ${s} ${p==='industry'?'현직자':'대학원'} ${nameOf(a.activity_id)} (${a.priority}) | ${a.purpose}`);
}
if(dry){
  for(const s of terms){
    const pairs=expectedPairs(plan.paths,s),ids=[...new Set(pairs.map(x=>x.slice(x.indexOf(':')+1)))];
    const index=terms.indexOf(s),neighborhood=Object.fromEntries(['industry','grad'].map(p=>[p,{goal:plan.paths[p].goal,previous:plan.paths[p].semesters[index-1]||null,current:plan.paths[p].semesters[index],next:plan.paths[p].semesters[index+1]||null}]));
    const r=await buildRequest('explain',semesterSchema(ids,ACTIVITIES.map(a=>a.activity_id),context.evidence.map(e=>e.id),pairs.length),{student_context:context,semester:s,neighborhood,selected_course_metadata:metadata.filter(c=>ids.includes(c.course_id)),activities:ACTIVITIES},{budget:6500});
    console.log(s,'요청 문자수',JSON.stringify(r).length);
  }
  process.exit(0);
}
if(!process.env.OPENAI_API_KEY){console.error('OPENAI_API_KEY가 없습니다. .env를 만들거나 --dry로 실행하세요.');process.exit(1);}
await mkdir(new URL('../output/activity-test/',import.meta.url),{recursive:true});
const save=(name,d)=>writeFile(new URL(`../output/activity-test/${name}.json`,import.meta.url),JSON.stringify(d,null,2));
if(variant==='single'||variant==='all'){
  console.log('비교과 전용 1회 호출(전체 학기 한꺼번에)');
  const count={min:1,max:Number(process.env.ACT_MAX||1)};
  const t0=Date.now(),out=await ai.planActivities({context,paths:plan.paths,metadata,semesters:terms,count});
  console.log(`  소요 ${Math.round((Date.now()-t0)/1000)}s`);
  const d=Object.fromEntries(out.semesters.map(x=>[x.semester,{activities:{industry:x.industry,grad:x.grad}}]));
  await save(`single-max${count.max}`,out);stats(`전용 1회(학기당 관점별 ${count.min}-${count.max}개)`,d);
}
if(variant==='parallel'||variant==='both'||variant==='all'){
  console.log('병렬(현재 방식, 학기 간 정보 공유 없음)');
  const out=await Promise.all(terms.map(async s=>[s,await ai.explainSemester({context,paths:plan.paths,semester:s,metadata})]));
  const d=Object.fromEntries(out);await save('parallel',d);stats('병렬',d);
}
if(variant==='sequential'||variant==='both'||variant==='all'){
  console.log('\n순차(앞 학기 활동을 다음 호출에 전달)');
  const d={},prev={industry:[],grad:[]};
  for(const s of terms){
    d[s]=await ai.explainSemester({context,paths:plan.paths,semester:s,metadata,previousActivities:{industry:[...prev.industry],grad:[...prev.grad]}});
    for(const p of ['industry','grad'])for(const a of d[s].activities[p])prev[p].push({semester:s,activity_id:a.activity_id,name:nameOf(a.activity_id)});
  }
  await save('sequential',d);stats('순차',d);
}
