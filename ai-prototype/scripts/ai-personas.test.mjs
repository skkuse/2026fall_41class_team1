import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {prepareStudent,buildPlanRequest,createProvider,validateSelection} from '../ai/index.mjs';
const get=async n=>JSON.parse(await readFile(new URL('../data/'+n,import.meta.url),'utf8'));
const [catalog,definition,interests,data]=await Promise.all(['courses.json','survey.json','interest-definitions.json','synthetic-students-50.json'].map(get));
const prepared=prepareStudent({record:data.records[0],catalog,definition,interests,planFewShot:true});
const rows=prepared.candidates.filter(c=>c.description).slice(0,2);
const pool={courses:rows.map(c=>({course_id:c.course_id,fit_reason:'학생의 주 관심과 연결하는 테스트용 중립 근거입니다.',priority:'core',description_evidence:[c.description.slice(0,80)]}))};
const input={...prepared,pool,metadata:rows};
test('two prompts share identical student/candidate/reason data and isolate persona examples',async()=>{
 const requests=await Promise.all(['industry','grad'].map(persona=>buildPlanRequest({...input,persona})));
 const values=requests.map(r=>JSON.parse(r.input.at(-1).content));
 const common=({persona,goal,...rest})=>rest;
 assert.deepEqual(common(values[0]),common(values[1]));assert.notEqual(requests[0].input[0].content,requests[1].input[0].content);
 assert.equal(requests[0].input.length,6);assert.equal(requests[1].input.length,6);
 for(let i=0;i<2;i++){const persona=i?'grad':'industry';for(const e of requests[i].input.slice(1,-1).filter(e=>e.role==='user'))assert.equal(JSON.parse(e.content).persona,persona);assert.equal(values[i].course_metadata[0].description,undefined);}
});
test('new evidence must be an actual excerpt, while legacy pools remain readable',()=>{
 validateSelection(pool,rows,2,1,true);
 assert.throws(()=>validateSelection({courses:[{...pool.courses[0],description_evidence:['이 문장은 강의 개요에 없는 테스트 발췌입니다.']}]},rows,2,1,true));
 const legacy={courses:pool.courses.map(({description_evidence,...c})=>c)};validateSelection(legacy,rows,2,1);assert.throws(()=>validateSelection(legacy,rows,2,1,true));
});
test('both persona model requests execute concurrently with the same frozen reasons',async()=>{
 let active=0,max=0,release;const barrier=new Promise(r=>release=r),captured=[];
 const ai=createProvider({apiKey:'test-fixture',fetchImpl:async(url,options)=>{
   const request=JSON.parse(options.body),payload=JSON.parse(request.input.at(-1).content);captured.push(payload);max=Math.max(max,++active);if(active===2)release();await barrier;active--;
   const result={goal:payload.goal.text,semesters:payload.planning_semesters.map((s,i)=>({semester:s,intent:'테스트 학기 역할',course_ids:i?[]:[rows[0].course_id],note:''}))};
   return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(result)}]}]})};
 }});
 await Promise.all(['industry','grad'].map(persona=>ai.planPath({...input,persona})));assert.equal(max,2);assert.deepEqual(captured[0].pool,captured[1].pool);
});
