export const fail=message=>{throw Object.assign(new Error(message),{status:502,code:'AI_CONTRACT_ERROR'});};
const object=properties=>({type:'object',additionalProperties:false,properties,required:Object.keys(properties)});
const string=(maxLength=260,minLength=1)=>({type:'string',minLength,maxLength});
const id=ids=>({type:'string',enum:ids.length?ids:['NO_SELECTION']});
const list=(items,maxItems,minItems=0)=>({type:'array',items,minItems,maxItems});
export const rationaleSchema=refs=>object({why_course:string(220),why_you:string(220),why_now:string(220),evidence_refs:list(id(refs),4,1)});
export const selectionSchema=(ids,n,minimum=1)=>object({courses:list(object({course_id:id(ids),fit_reason:string(260),priority:{type:'string',enum:['core','support','explore']},description_evidence:list(string(160,8),2)}),n,minimum)});
export const pathSchema=(ids,semesters)=>object({goal:string(240),semesters:list(object({semester:id(semesters),intent:string(220),course_ids:list(id(ids),4),note:string(350,0)}),semesters.length,semesters.length)});
export const semesterSchema=(ids,activityIds,refs,count,activityMax=2)=>object({summary:string(300),difference_summary:string(450),course_reasons:list(object({course_id:id(ids),persona:{type:'string',enum:['industry','grad']},...rationaleSchema(refs).properties}),count,count),activities:object(Object.fromEntries(['industry','grad'].map(p=>[p,list(object({activity_id:id(activityIds),priority:{type:'string',enum:['primary','optional']},purpose:string(260),evidence_refs:list(id(refs),4,1)}),activityMax)])))});
export const chatSchema=(ids,replacements,semesters,refs)=>object({answer:string(2600),proposal:replacements.length?{anyOf:[{type:'null'},object({from_id:id(ids),to_id:id(replacements),semester:id(semesters),scope:{type:'string',enum:['persona','both']},reasons:list(object({persona:{type:'string',enum:['industry','grad']},...rationaleSchema(refs).properties}),2,1)})]}:{type:'null'}});
export const pathIds=path=>(path?.semesters||[]).flatMap(s=>s.course_ids);
export const selectedIds=plan=>[...new Set(['industry','grad'].flatMap(p=>pathIds(plan.paths?.[p])))];
export function validateSelection(output,candidates,n,minimum=1,requireEvidence=false){
  if(!output||!Array.isArray(output.courses)||output.courses.length<minimum||output.courses.length>n)fail('후보 선별 개수가 요청 범위에 맞지 않습니다.');
  const seen=new Set();
  for(const c of output.courses){if(!candidates.some(d=>d.course_id===c.course_id)||seen.has(c.course_id))fail('후보 선별에 미등록 또는 중복 교과가 있습니다.');seen.add(c.course_id);if(typeof c.fit_reason!=='string'||c.fit_reason.length<10)fail('학생과 연결되는 후보 추천 이유가 필요합니다.');}
  for(const c of output.courses){
    if(c.description_evidence===undefined){if(requireEvidence)fail('새 1차 응답에는 description_evidence가 필요합니다.');continue;} // Saved legacy pools remain readable.
    const source=candidates.find(d=>d.course_id===c.course_id)?.description;
    const normalize=s=>s.replace(/\s+/g,'');
    if(!Array.isArray(c.description_evidence)||c.description_evidence.length>2||(source?!c.description_evidence.length:c.description_evidence.length))fail('개요 유무와 발췌 근거가 일치하지 않습니다.');
    for(const quote of c.description_evidence)if(typeof quote!=='string'||quote.length<8||quote.length>160||!source||!normalize(source).includes(normalize(quote)))fail('발췌 근거가 제공된 강의 개요 원문과 일치하지 않습니다.');
  }
  return output;
}
export function validatePath(output,pool,semesters,metadata,creditCap=null){
  if(!output||!Array.isArray(output.semesters)||JSON.stringify(output.semesters.map(s=>s.semester))!==JSON.stringify(semesters))fail('계획 대상 학기가 일치하지 않습니다.');
  const allowed=new Set(pool.courses.map(c=>c.course_id)),seen=new Set(),names=new Set();
  for(const s of output.semesters){
    if(!Array.isArray(s.course_ids)||s.course_ids.length>4)fail('한 학기 응답의 출력 상한을 초과했습니다.');
    for(const course of s.course_ids){if(!allowed.has(course)||seen.has(course))fail('한 선배의 계획 안에서는 후보 밖 교과나 반복 교과를 사용할 수 없습니다.');const name=metadata.find(c=>c.course_id===course)?.course_name;if(name&&names.has(name))fail('동명 교과를 같은 경로에 중복 배치하지 않습니다. 학수번호와 수강 조건을 확인해 하나를 골라 주세요.');seen.add(course);if(name)names.add(name);}
    const known=s.course_ids.reduce((sum,id)=>sum+(metadata.find(c=>c.course_id===id)?.credits||0),0);
    if(creditCap&&known>creditCap)fail(`${s.semester} 추천 학점이 학생이 정한 ${creditCap}학점 상한을 넘었습니다.`);
  }
  if(!seen.size)fail('제공된 후보에서 추천한 교과가 없습니다.');
  return output;
}
export const expectedPairs=(paths,semester)=>['industry','grad'].flatMap(p=>(paths[p]?.semesters.find(s=>s.semester===semester)?.course_ids||[]).map(id=>`${p}:${id}`));
export function validateSemester(output,paths,semester,activities,refs){
  const expected=expectedPairs(paths,semester),actual=output?.course_reasons?.map(r=>`${r.persona}:${r.course_id}`);
  if(!actual||new Set(actual).size!==actual.length||JSON.stringify([...actual].sort())!==JSON.stringify([...expected].sort()))fail('학기 설명이 두 선배가 실제 선택한 교과와 일치하지 않습니다.');
  for(const r of output.course_reasons)validateRationale(r,refs);
  for(const p of ['industry','grad']){
    const a=output.activities?.[p];if(!Array.isArray(a)||a.length>2||new Set(a.map(v=>v.activity_id)).size!==a.length)fail('비교과 목록을 확인해 주세요.');
    for(const v of a)if(!activities.some(x=>x.activity_id===v.activity_id)||typeof v.purpose!=='string'||v.purpose.length<10||!validRefs(v.evidence_refs,refs))fail('비교과 목적과 근거를 확인해 주세요.');
  }
  return output;
}
const validRefs=(values,refs)=>Array.isArray(values)&&values.length>=1&&values.length<=4&&values.every(id=>refs.includes(id));
export function validateRationale(r,refs){if(['why_course','why_you','why_now'].some(k=>typeof r[k]!=='string'||r[k].length<5)||!validRefs(r.evidence_refs,refs))fail('과목·학생·학기를 연결하는 설명과 실제 입력 근거가 필요합니다.');}

// 비교과 전용 단계: 모든 계획 학기의 활동을 한 번에 정한다(학기 간 반복·다양성을 한 호출에서 조절).
export const activityPlanSchema=(activityIds,semesters,refs,min=1,max=1)=>{const item=object({activity_id:id(activityIds),priority:{type:'string',enum:['primary','optional']},purpose:string(260),evidence_refs:list(id(refs),4,1)});return object({semesters:list(object({semester:id(semesters),industry:list(item,max,min),grad:list(item,max,min)}),semesters.length,semesters.length)});};
export function validateActivityPlan(output,semesters,activityIds,refs,min=1,max=1){
  if(!output||!Array.isArray(output.semesters)||JSON.stringify(output.semesters.map(s=>s.semester))!==JSON.stringify(semesters))fail('비교과 계획의 대상 학기가 일치하지 않습니다.');
  for(const s of output.semesters)for(const p of ['industry','grad']){
    const a=s[p];
    if(!Array.isArray(a)||a.length<min||a.length>max||new Set(a.map(v=>v.activity_id)).size!==a.length)fail('비교과 개수 또는 중복을 확인해 주세요.');
    for(const v of a)if(!activityIds.includes(v.activity_id)||typeof v.purpose!=='string'||v.purpose.length<10||!validRefs(v.evidence_refs,refs))fail('비교과 목적과 근거를 확인해 주세요.');
  }
  return output;
}
