const sha256=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const env=name=>globalThis.process?.env?.[name];
import {withModelSlot} from './gate.mjs';
import {buildRequest} from './request.mjs';
import {ACTIVITIES} from './activities.mjs';
import {selectionSchema,pathSchema,semesterSchema,activityPlanSchema,validateActivityPlan,chatSchema,validateSelection,validatePath,validateSemester,expectedPairs,pathIds,validateRationale,fail} from './contracts.mjs';
export const compactCourse=c=>({course_id:c.course_id,course_name:c.course_name,code_status:c.code_status,credits:c.credits,categories:c.categories,field:c.field_main,modifiers:c.modifiers,roadmap:c.roadmap_positions,notes:c.notes,description:c.description||null,description_source:c.description_source||null,...Object.fromEntries(['learning_outcomes','prerequisites','offered_terms','difficulty','difficulty_source'].filter(k=>c[k]!=null).map(k=>[k,c[k]]))});
export async function buildSelectionRequest({context,candidates,count,minimum=Math.min(count,Math.max(1,context.constraints.horizon*2)),options={}},{model=env('OPENAI_MODEL')||'gpt-6.1-terra',effort=env('OPENAI_REASONING_EFFORT')||'high',budget=4500}={}){
  return buildRequest('select',selectionSchema(candidates.map(c=>c.course_id),count,minimum),{student_context:context,candidate_count:{minimum,maximum:count},candidates:candidates.map(compactCourse)},{fewShot:options.few_shot??true,budget,model,effort});
}
export async function buildPlanRequest({context,pool,metadata,semesters,persona,options={}},{model=env('OPENAI_MODEL')||'gpt-6.1-terra',effort=env('OPENAI_REASONING_EFFORT')||'high',budget=3000}={}){
  if(!['industry','grad'].includes(persona))throw new Error('계획 persona를 확인해 주세요.');
  const commonMetadata=metadata.map(c=>{const {description,description_source,...rest}=compactCourse(c);return rest;});
  return buildRequest('plan',pathSchema(pool.courses.map(c=>c.course_id),semesters),{student_context:structuredClone(context),persona,goal:structuredClone(context.goals[persona]),planning_semesters:[...semesters],pool:structuredClone(pool),course_metadata:commonMetadata},{fewShot:options.plan_few_shot??false,budget,model,effort});
}
export function createProvider({apiKey=env('OPENAI_API_KEY'),model=env('OPENAI_MODEL')||'gpt-6.1-terra',effort=env('OPENAI_REASONING_EFFORT')||'high',budgets={},fetchImpl=(...a)=>fetch(...a),onUsage=()=>{},timeoutMs=240000}={}){
  const limits={select:4500,plan:3000,explain:6500,activities:5000,chat:3500,...budgets};
  if(Object.entries(limits).some(([key,value])=>!['select','plan','explain','activities','chat'].includes(key)||!Number.isInteger(value)||value<256||value>32000))throw new Error('AI 단계별 출력 한도를 확인해 주세요.');
  async function invoke(stage,schema,input,{fewShot=false,budget=5000,preparedRequest}={}){
    if(!apiKey)throw Object.assign(new Error('로컬 .env에 API 키를 설정해 주세요.'),{status:503});
    const request=preparedRequest||await buildRequest(stage,schema,input,{fewShot,budget,model,effort}),prompt=request.input[0].content;
    const queued=Date.now();let started,response,body;
    try{({response,body}=await withModelSlot(async()=>{started=Date.now();const response=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(timeoutMs)});return {response,body:await response.json()};}));}catch(error){throw Object.assign(new Error(`AI ${stage} 연결을 완료하지 못했습니다. 해당 단계만 재시도할 수 있습니다.`),{status:502,code:'AI_NETWORK_ERROR'});}
    if(!response.ok)throw Object.assign(new Error(`AI API 오류 (${response.status}/${body.error?.code||body.error?.type||'request_failed'})`),{status:502,code:'AI_API_ERROR'});
    const usage={stage,model:body.model,prompt_version:'v3.3',prompt_sha256:await sha256(prompt),few_shot_count:(request.input.length-2)/2,usage:body.usage,response_id:body.id,elapsed_ms:Date.now()-started,queue_wait_ms:started-queued,output_budget:request.max_output_tokens};onUsage(usage);
    if(body.status!=='completed')fail(`AI ${stage} 출력이 완료되지 않았습니다. 출력 범위를 확인하고 이 단계만 재시도해 주세요.`);
    const texts=(body.output||[]).flatMap(o=>o.type==='message'?o.content||[]:[]);
    if(texts.some(c=>c.type==='refusal'))fail('AI가 이 요청에 응답하지 못했습니다.');
    try{return JSON.parse(texts.filter(c=>c.type==='output_text').map(c=>c.text).join(''));}catch{fail(`AI ${stage} JSON을 읽을 수 없습니다.`);}
  }
  return {name:'openai',model,configured:Boolean(apiKey),
    async selectCourses({context,candidates,count,minimum=Math.min(count,Math.max(1,context.constraints.horizon*2)),options={}}){
      const request=await buildSelectionRequest({context,candidates,count,minimum,options},{model,effort,budget:limits.select});
      const out=await invoke('select',null,null,{preparedRequest:request,budget:limits.select});
      return validateSelection(out,candidates,count,minimum,true);
    },
    async planPath({context,pool,metadata,semesters,persona,options={}}){
      const request=await buildPlanRequest({context,pool,metadata,semesters,persona,options},{model,effort,budget:limits.plan});
      const out=await invoke('plan',null,null,{preparedRequest:request,budget:limits.plan});
      return validatePath(out,pool,semesters,metadata,context.constraints.credit_cap);
    },
    async explainSemester({context,paths,semester,metadata,pool,withActivities=true}){
      const terms=paths.industry.semesters.map(s=>s.semester),index=terms.indexOf(semester);
      const neighborhood=Object.fromEntries(['industry','grad'].map(p=>[p,{goal:paths[p].goal,previous:paths[p].semesters[index-1]||null,current:paths[p].semesters[index],next:paths[p].semesters[index+1]||null}]));
      const ids=[...new Set(expectedPairs(paths,semester).map(s=>s.slice(s.indexOf(':')+1)))],refs=context.evidence.map(e=>e.id);
      const out=await invoke('explain',semesterSchema(ids,ACTIVITIES.map(a=>a.activity_id),refs,expectedPairs(paths,semester).length,withActivities?2:0),{student_context:context,semester,neighborhood,stage1_reasons:(pool?.courses||[]).filter(c=>ids.includes(c.course_id)),selected_course_metadata:metadata.filter(c=>ids.includes(c.course_id)).map(compactCourse),...(withActivities?{activities:ACTIVITIES}:{})},{budget:limits.explain});
      return validateSemester(out,paths,semester,ACTIVITIES,refs);
    },
    async planActivities({context,paths,metadata=[],semesters,perSemester={min:1,max:1}}){
      const refs=context.evidence.map(e=>e.id),ids=ACTIVITIES.map(a=>a.activity_id);
      const names=Object.fromEntries(metadata.filter(Boolean).map(c=>[c.course_id,c.course_name]));
      const view=p=>({goal:paths[p].goal,semesters:paths[p].semesters.map(s=>({semester:s.semester,intent:s.intent,courses:s.course_ids.map(cid=>({course_id:cid,course_name:names[cid]||cid}))}))});
      const out=await invoke('activities',activityPlanSchema(ids,semesters,refs,perSemester.min,perSemester.max),{student_context:context,planning_semesters:[...semesters],per_persona_per_semester:perSemester,paths:{industry:view('industry'),grad:view('grad')},activities:ACTIVITIES},{budget:limits.activities});
      return validateActivityPlan(out,semesters,ids,refs,perSemester.min,perSemester.max);
    },
    async chat({context,plan,persona,selectedCourse,messages,metadata,scope='persona'}){
      const targets=scope==='both'?['industry','grad']:[persona],selected=selectedCourse?.course_id;
      const replacements=metadata.filter(c=>targets.every(p=>!pathIds(plan.paths[p]).includes(c.course_id)));
      const refs=context.evidence.map(e=>e.id),ids=pathIds(plan.paths[persona]);
      const out=await invoke('chat',chatSchema(ids,replacements.map(c=>c.course_id),plan.planning_semesters,refs),{student_context:context,persona,goal:context.goals[persona],paths:plan.paths,selected_course:selectedCourse,requested_scope:scope,messages:messages.slice(-12),replacement_candidates:replacements.map(compactCourse)},{budget:limits.chat});
      if(typeof out.answer!=='string'||out.answer.length<5)fail('채팅 응답이 비어 있습니다.');
      if(out.proposal){
        if(!selected||out.proposal.from_id!==selected||out.proposal.semester!==selectedCourse.semester||out.proposal.scope!==scope||!replacements.some(c=>c.course_id===out.proposal.to_id))fail('교체 제안이 선택 과목·학기·범위와 일치하지 않습니다.');
        if(JSON.stringify(out.proposal.reasons.map(r=>r.persona).sort())!==JSON.stringify([...targets].sort()))fail('교체 대상 관점의 설명이 필요합니다.');
        out.proposal.reasons.forEach(r=>validateRationale(r,refs));
      }
      return out;
    },
  };
}
export {ACTIVITIES};
export {prepareStudent} from './prepare.mjs';
export * from './contracts.mjs';
