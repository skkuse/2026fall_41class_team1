import {createHash} from 'node:crypto';
import {withModelSlot} from './gate.mjs';
import {buildRequest} from './request.mjs';
import {ACTIVITIES} from './activities.mjs';
import {selectionSchema,pathSchema,semesterSchema,activityPlanSchema,validateActivityPlan,chatSchema,validateSelection,validatePath,validateSemester,expectedPairs,pathIds,validateRationale,fail} from './contracts.mjs';
export const compactCourse=c=>({course_id:c.course_id,course_name:c.course_name,code_status:c.code_status,credits:c.credits,categories:c.categories,field:c.field_main,modifiers:c.modifiers,roadmap:c.roadmap_positions,notes:c.notes,...Object.fromEntries(['learning_outcomes','prerequisites','offered_terms','difficulty','difficulty_source'].filter(k=>c[k]!=null).map(k=>[k,c[k]]))});
export function createProvider({apiKey=process.env.OPENAI_API_KEY,model=process.env.OPENAI_MODEL||'gpt-6.1-terra',effort=process.env.OPENAI_REASONING_EFFORT||'high',fetchImpl=fetch,onUsage=()=>{}}={}){
  async function invoke(stage,schema,input,{fewShot=false,budget=5000}={}){
    if(!apiKey)throw Object.assign(new Error('로컬 .env에 API 키를 설정해 주세요.'),{status:503});
    const request=await buildRequest(stage,schema,input,{fewShot,budget,model,effort}),prompt=request.input[0].content;
    const queued=Date.now();let started,response,body;
    try{({response,body}=await withModelSlot(async()=>{started=Date.now();const response=await fetchImpl('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},body:JSON.stringify(request),signal:AbortSignal.timeout(240000)});return {response,body:await response.json()};}));}catch(error){throw Object.assign(new Error(`AI ${stage} 연결을 완료하지 못했습니다. 해당 단계만 재시도할 수 있습니다.`),{status:502,code:'AI_NETWORK_ERROR'});}
    if(!response.ok)throw Object.assign(new Error(`AI API 오류 (${response.status}/${body.error?.code||body.error?.type||'request_failed'})`),{status:502,code:'AI_API_ERROR'});
    const usage={stage,model:body.model,prompt_version:'v3.1',prompt_sha256:createHash('sha256').update(prompt).digest('hex'),few_shot_count:(request.input.length-2)/2,usage:body.usage,response_id:body.id,elapsed_ms:Date.now()-started,queue_wait_ms:started-queued,output_budget:budget};onUsage(usage);
    if(body.status!=='completed')fail(`AI ${stage} 출력이 완료되지 않았습니다. 출력 범위를 확인하고 이 단계만 재시도해 주세요.`);
    const texts=(body.output||[]).flatMap(o=>o.type==='message'?o.content||[]:[]);
    if(texts.some(c=>c.type==='refusal'))fail('AI가 이 요청에 응답하지 못했습니다.');
    try{return JSON.parse(texts.filter(c=>c.type==='output_text').map(c=>c.text).join(''));}catch{fail(`AI ${stage} JSON을 읽을 수 없습니다.`);}
  }
  return {name:'openai',model,configured:Boolean(apiKey),
    async selectCourses({context,candidates,count,minimum=Math.min(count,Math.max(1,context.constraints.horizon*2)),options={}}){
      const out=await invoke('select',selectionSchema(candidates.map(c=>c.course_id),count,minimum),{student_context:context,candidate_count:{minimum,maximum:count},candidates:candidates.map(compactCourse)},{fewShot:options.few_shot,budget:4500});
      return validateSelection(out,candidates,count,minimum);
    },
    async planPath({context,pool,metadata,semesters,persona,options={}}){
      const out=await invoke('plan',pathSchema(pool.courses.map(c=>c.course_id),semesters),{student_context:context,persona,goal:context.goals[persona],planning_semesters:semesters,pool,course_metadata:metadata.map(compactCourse)},{fewShot:options.few_shot,budget:3000});
      return validatePath(out,pool,semesters,metadata,context.constraints.credit_cap);
    },
    async explainSemester({context,paths,semester,metadata,previousActivities=null}){
      const terms=paths.industry.semesters.map(s=>s.semester),index=terms.indexOf(semester);
      const neighborhood=Object.fromEntries(['industry','grad'].map(p=>[p,{goal:paths[p].goal,previous:paths[p].semesters[index-1]||null,current:paths[p].semesters[index],next:paths[p].semesters[index+1]||null}]));
      const ids=[...new Set(expectedPairs(paths,semester).map(s=>s.slice(s.indexOf(':')+1)))],refs=context.evidence.map(e=>e.id);
      const out=await invoke('explain',semesterSchema(ids,ACTIVITIES.map(a=>a.activity_id),refs,expectedPairs(paths,semester).length),{student_context:context,semester,neighborhood,selected_course_metadata:metadata.filter(c=>ids.includes(c.course_id)).map(compactCourse),activities:ACTIVITIES,...(previousActivities?{already_recommended_activities:previousActivities}:{})},{budget:6500});
      return validateSemester(out,paths,semester,ACTIVITIES,refs);
    },
    async planActivities({context,paths,metadata,semesters,count={min:1,max:1}}){
      const refs=context.evidence.map(e=>e.id),ids=ACTIVITIES.map(a=>a.activity_id);
      const courseNames=Object.fromEntries(metadata.filter(Boolean).map(c=>[c.course_id,c.course_name]));
      const view=p=>({goal:paths[p].goal,semesters:paths[p].semesters.map(s=>({semester:s.semester,intent:s.intent,courses:s.course_ids.map(id=>({course_id:id,course_name:courseNames[id]||id}))}))});
      const out=await invoke('activities',activityPlanSchema(ids,semesters,refs,count.min,count.max),{student_context:context,planning_semesters:semesters,per_persona_per_semester:count,paths:{industry:view('industry'),grad:view('grad')},activities:ACTIVITIES},{budget:5000});
      return validateActivityPlan(out,semesters,ids,refs,count.min,count.max);
    },
    async chat({context,plan,persona,selectedCourse,messages,metadata,scope='persona'}){
      const targets=scope==='both'?['industry','grad']:[persona],selected=selectedCourse?.course_id;
      const replacements=metadata.filter(c=>targets.every(p=>!pathIds(plan.paths[p]).includes(c.course_id)));
      const refs=context.evidence.map(e=>e.id),ids=pathIds(plan.paths[persona]);
      const out=await invoke('chat',chatSchema(ids,replacements.map(c=>c.course_id),plan.planning_semesters,refs),{student_context:context,persona,goal:context.goals[persona],paths:plan.paths,selected_course:selectedCourse,requested_scope:scope,messages:messages.slice(-12),replacement_candidates:replacements.map(compactCourse)},{budget:3500});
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
export * from './contracts.mjs';
