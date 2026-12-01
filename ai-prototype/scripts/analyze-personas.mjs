import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fingerprint,comparePaths} from '../ai/evaluation.mjs';
const directory=resolve(process.argv[2]||'');
if(!process.argv[2])throw new Error('실행 폴더를 지정해 주세요.');
const get=async name=>JSON.parse(await readFile(resolve(directory,name),'utf8'));
const save=(name,data)=>writeFile(resolve(directory,name),JSON.stringify(data,null,2)+'\n');
const manifest=await get('manifest.json');
if(!['completed','completed_with_errors'].includes(manifest.status))throw new Error('실제 실행이 끝난 뒤 분석합니다.');
const catalog=await get('frozen/data/courses.json'),split=await get('frozen/data/evaluation-split.json');
const names=Object.fromEntries(catalog.courses.map(c=>[c.course_id,c.course_name]));
const calls=manifest.calls.filter(r=>r.stage==='plan'),success=calls.filter(r=>r.status==='completed');
const outputs=new Map(await Promise.all(success.map(async row=>[row.name,await get(row.name+'.json')])));
const find=(id,persona,condition,repeat)=>outputs.get(`${id}.${persona}.${condition}.r${repeat}`);
const within=[],between=[],cases=[];
const mean=values=>values.length?values.reduce((sum,v)=>sum+v,0)/values.length:null;
const idName=id=>({course_id:id,course_name:names[id]||id});
for(const student of manifest.cases){
  const id=student.student_id,details={student_id:id,field:student.field,type:student.type,status:student.status,conditions:{},comparisons:[]};
  for(const condition of ['on','off']){
    const plans=[];
    for(const persona of ['industry','grad'])for(let repeat=1;repeat<=manifest.repeats;repeat++){
      const plan=find(id,persona,condition,repeat);if(plan)plans.push({persona,repeat,plan});
    }
    details.conditions[condition]={completed:plans.length,mean_course_count:mean(plans.map(p=>p.plan.semesters.flatMap(s=>s.course_ids).length)),mean_courses_per_semester:mean(plans.map(p=>p.plan.semesters.flatMap(s=>s.course_ids).length/p.plan.semesters.length)),mean_empty_semesters:mean(plans.map(p=>p.plan.semesters.filter(s=>!s.course_ids.length).length))};
  }
  for(const persona of ['industry','grad']){
    for(const condition of ['on','off'])for(let a=1;a<=manifest.repeats;a++)for(let b=a+1;b<=manifest.repeats;b++){
      const left=find(id,persona,condition,a),right=find(id,persona,condition,b);if(left&&right)within.push({student_id:id,persona,condition,repeats:[a,b],...comparePaths(left,right)});
    }
    for(let a=1;a<=manifest.repeats;a++)for(let b=1;b<=manifest.repeats;b++){
      const left=find(id,persona,'on',a),right=find(id,persona,'off',b);if(left&&right)between.push({student_id:id,persona,on_repeat:a,off_repeat:b,...comparePaths(left,right)});
    }
    const left=find(id,persona,'on',1),right=find(id,persona,'off',1);
    if(left&&right){const comparison=comparePaths(left,right);details.comparisons.push({persona,on_repeat:1,off_repeat:1,...comparison,on_only:comparison.left_only.map(idName),off_only:comparison.right_only.map(idName)});}
  }
  cases.push(details);
}
const metrics=rows=>({comparisons:rows.length,mean_course_jaccard:mean(rows.map(r=>r.course_jaccard)),mean_schedule_jaccard:mean(rows.map(r=>r.schedule_jaccard))});
const analysis={run_id:manifest.run_id,quality_evaluated:false,interpretation:'겹침은 반복 변동·조건 차이의 기술 통계다. 정확도·적합도·우열 점수가 아니다. 여러 비교는 같은 학생과 응답을 재사용하므로 독립 표본 수가 아니다.',structural:{planned_calls:manifest.planned_calls,attempted_calls:manifest.calls.length,failed_calls:manifest.calls.filter(r=>r.status==='failed').map(r=>({name:r.name,error:r.error})),plan_attempted:calls.length,plan_completed:success.length},within_on:metrics(within.filter(r=>r.condition==='on')),within_off:metrics(within.filter(r=>r.condition==='off')),between_on_off:metrics(between),conditions:Object.fromEntries(['on','off'].map(condition=>[condition,{mean_course_count:mean(cases.map(c=>c.conditions[condition].mean_course_count).filter(v=>v!==null)),mean_courses_per_semester:mean(cases.map(c=>c.conditions[condition].mean_courses_per_semester).filter(v=>v!==null)),mean_empty_semesters:mean(cases.map(c=>c.conditions[condition].mean_empty_semesters).filter(v=>v!==null))}])),cases,raw_comparisons:{within,between},validation_seen_ids:manifest.cohort==='validation'?manifest.student_ids:[],remaining_unreviewed_validation:split.validation.filter(id=>!manifest.student_ids.includes(id))};
await save('analysis.json',analysis);

const blind=[],key=[],form=[];
for(const student of manifest.cases){
  const id=student.student_id,onIsA=parseInt(fingerprint({run:manifest.run_id,id,blind:true}).slice(0,8),16)%2===0;
  const mapping={A:onIsA?'on':'off',B:onIsA?'off':'on'},poolRow=manifest.calls.find(r=>r.student_id===id&&r.stage==='select'&&r.status==='completed');
  const pool=poolRow?await get(poolRow.name+'.json'):null;
  for(let repeat=1;repeat<=manifest.repeats;repeat++){
    const variants=Object.fromEntries(Object.entries(mapping).map(([side,condition])=>[side,Object.fromEntries(['industry','grad'].map(persona=>[persona,find(id,persona,condition,repeat)||null]))]));
    blind.push({student_id:id,repeat,student:student.student,scenes:student.scenes,profile:student.profile,pool,variants});
    form.push({student_id:id,repeat,preference:null,course_fit_A:null,course_fit_B:null,semester_fit_A:null,semester_fit_B:null,plan_explanation_A:null,plan_explanation_B:null,comment:''});
  }
  key.push({student_id:id,conditions:mapping});
}
await save('blind-review.json',{note:'조건명은 별도 blind-key.json에 있다. 조건 공개 전 평가용이며 연구용 이중맹검을 보장하지 않는다. 설명 평가는 intent/note에 한정한다.',course_names:names,cases:blind});
await save('blind-key.json',{mapping:key});
await save('review-form.json',{scale:'1~5, 미평가=null; 교수님 기준치 없음. 선호는 A/B/tie.',ratings:form});
console.log(JSON.stringify({structural:analysis.structural,within_on:analysis.within_on,within_off:analysis.within_off,between:analysis.between_on_off,conditions:analysis.conditions,cases:cases.map(c=>({id:c.student_id,status:c.status,on:c.conditions.on.mean_course_count,off:c.conditions.off.mean_course_count}))},null,2));
