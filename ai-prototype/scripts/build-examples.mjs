import {readFile,writeFile} from 'node:fs/promises';
import {prepareStudent,compactCourse,validateSelection,validatePath} from '../ai/index.mjs';
const get=async name=>JSON.parse(await readFile(new URL('../data/'+name,import.meta.url),'utf8'));
const [catalog,definition,interests,dataset]=await Promise.all(['courses.json','survey.json','interest-definitions.json','synthetic-students-50.json'].map(get));
let allowed=dataset.records;
try{const split=JSON.parse(await readFile(new URL('../data/evaluation-split.json',import.meta.url),'utf8'));allowed=dataset.records.filter(r=>split.examples.includes(r.id));}catch(error){if(error.code!=='ENOENT')throw error;}
const chosenRecord=field=>allowed.find(r=>r.survey.student.field===field&&r.profile.semester==='3-1'&&r.profile.horizon>=2)||allowed.find(r=>r.survey.student.field===field&&r.profile.horizon>=2);
const c=name=>{const row=catalog.courses.find(c=>c.course_name===name);if(!row)throw new Error(name);return row;};
const neutral=(row,reason)=>({course_id:row.course_id,fit_reason:reason,priority:'core',description_evidence:row.description?[row.description.slice(0,120)]:[]});
function exampleData(field,names,reasons){const record=chosenRecord(field),p=prepareStudent({record,catalog,definition,interests});const full=p.context;const context={student:full.student,axes:full.axes,primary_field:full.primary_field,selected_scenes:full.selected_scenes,type:{code:full.type.code,description:full.type.description},roles:full.roles,completed_courses:full.completed_courses,goals:full.goals,constraints:full.constraints};const rows=names.map(c);const pool={courses:rows.map((r,i)=>neutral(r,reasons[i]))};validateSelection(pool,rows,rows.length,1);return {student_id:record.id,context,rows,pool,terms:p.semesters.slice(0,2)};}
const shared=exampleData('E',['운영체제','컴퓨터네트워크개론'],['시스템 관심을 프로세스·메모리·동기화의 기반과 연결합니다.','시스템 간 요청을 이해하는 통신 원리의 기반으로 연결합니다.']);
const split=exampleData('A',['기계학습원론','인공지능프로젝트','확률과랜덤프로세스'],['AI 관심의 기반인 학습 방법과 모델 이해에 연결합니다.','AI 방법을 문제에 적용하고 결과를 검토하는 경험에 연결합니다.','모델과 데이터의 불확실성을 이해하는 수학적 기반에 연결합니다.']);
const plans=[];
for(const [caseId,d] of [['agreement',shared],['difference',split]])for(const persona of ['industry','grad']){
 const second=caseId==='agreement'?1:persona==='industry'?1:2;
 const output={goal:d.context.goals[persona].text,semesters:[{semester:d.terms[0],intent:caseId==='agreement'?'두 관점에 필요한 시스템 실행의 공통 기반을 다지는 단계':'두 관점에 필요한 학습 방법의 공통 기반을 다지는 단계',course_ids:[d.rows[0].course_id],note:''},{semester:d.terms[1],intent:caseId==='agreement'?(persona==='industry'?'요청과 통신의 구현 판단으로 확장하는 단계':'통신 가정과 시스템 동작의 비교로 확장하는 단계'):(persona==='industry'?'학습 방법을 문제에 적용하고 결과를 검토하는 단계':'불확실성의 가정을 이해해 모델을 비교하는 단계'),course_ids:[d.rows[second].course_id],note:''}]};
 validatePath(output,d.pool,d.terms,d.rows,null);
 const metadata=d.rows.map(row=>{const {description,description_source,...rest}=compactCourse(row);return rest;});
 plans.push({case_id:caseId,student_id:d.student_id,input:{student_context:d.context,persona,goal:d.context.goals[persona],planning_semesters:d.terms,pool:d.pool,course_metadata:metadata},output});
}
const examples={version:'v3.3-paired-decisions',note:'기존 합성 50명에서 선택한 입력이다. 같은 사례의 두 관점은 동일 후보·중립 근거를 받는다. 수작업 설명용 결정 예시이며 교수님 정답이나 모델 성능 평가 결과가 아니다.',select:[{input:{student_context:shared.context,candidate_count:{minimum:1,maximum:2},candidates:shared.rows.map(compactCourse)},output:shared.pool}],plan:plans};
await writeFile(new URL('../ai/decision-examples.json',import.meta.url),JSON.stringify(examples,null,2)+'\n');console.log('Paired agreement/difference examples validated. No API calls.');
