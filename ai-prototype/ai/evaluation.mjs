import {createHash} from 'node:crypto';
const ordered=value=>Array.isArray(value)?value.map(ordered):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])])):value;
export const fingerprint=value=>createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
const check=(ok,message)=>{if(!ok)throw new Error(message);};

export function exampleStudentIds(dataset,examples){
  const ids=new Set();
  for(const e of [...examples.select,...examples.plan]){
    const matches=dataset.records.filter(r=>fingerprint(r.survey.student)===fingerprint(e.input.student_context.student));
    check(matches.length===1,'few-shot 학생의 출처를 고유하게 확인할 수 없습니다.');
    if(e.student_id)check(e.student_id===matches[0].id,'few-shot 학생 ID와 내용이 다릅니다.');
    ids.add(matches[0].id);
  }
  return [...ids].sort();
}

export function assertCohorts(dataset,split,examples){
  const ids=dataset.records.map(r=>r.id),groups=['examples','development','validation'];
  check(ids.length===50&&new Set(ids).size===50&&dataset.records.every(r=>r.synthetic===true),'고정 합성 50명 데이터가 필요합니다.');
  const assigned=groups.flatMap(g=>split[g]);
  check(assigned.length===50&&new Set(assigned).size===50&&assigned.every(id=>ids.includes(id)),'코호트가 중복되거나 누락됐습니다.');
  check(fingerprint([...split.examples].sort())===fingerprint(exampleStudentIds(dataset,examples)),'예시용 학생과 실제 few-shot이 다릅니다.');
  check(!split.validation.some(id=>(split.previously_observed||[]).includes(id)),'이전에 관찰한 학생이 검증용에 들어 있습니다.');
  check(split.pilot_ids.length===5&&split.pilot_ids.every(id=>split.validation.includes(id)),'파일럿 학생이 검증용에 속하지 않습니다.');
}

export function makeCohorts(dataset,examples,observed){
  const exampleIds=exampleStudentIds(dataset,examples),excluded=new Set([...exampleIds,...observed]),validation=[];
  for(const field of ['A','E','W','C','T'])for(const type of ['JS','JM','GS','GM']){
    const record=dataset.records.find(r=>r.survey.student.field===field&&r.survey.type===type&&!excluded.has(r.id));
    check(record,'분야·유형별 검증 학생이 부족합니다.');validation.push(record.id);
  }
  const split={version:'synthetic-50-split-v1',examples:exampleIds,development:dataset.records.map(r=>r.id).filter(id=>!exampleIds.includes(id)&&!validation.includes(id)),validation:validation.sort(),previously_observed:[...new Set(observed)].sort(),pilot_ids:['S006','S012','S013','S009','S015'],policy:'예시·조정·검증은 학생 ID로 분리한다. 검증 결과를 본 뒤 조정하면 같은 사례를 미관찰 검증이라고 부르지 않는다.'};
  assertCohorts(dataset,split,examples);return split;
}

export function conditionOrder(studentId,persona,repeat){
  const first=(parseInt(fingerprint({studentId,persona}).slice(0,8),16)+repeat)%2;
  return first?['on','off']:['off','on'];
}

export function auditFewShotPair(on,off){
  const withoutInput=({input,...rest})=>rest;
  check(fingerprint(withoutInput(on))===fingerprint(withoutInput(off)),'모델·추론 설정·출력 스키마가 달라졌습니다.');
  check(fingerprint(on.input[0])===fingerprint(off.input[0]),'시스템 프롬프트가 달라졌습니다.');
  check(fingerprint(on.input.at(-1))===fingerprint(off.input.at(-1)),'학생·후보·1차 근거 입력이 달라졌습니다.');
  check(off.input.length===2&&on.input.length===6,'2차 few-shot 예시 수가 예상과 다릅니다.');
  return {common_input_hash:fingerprint(on.input.at(-1)),on_request_hash:fingerprint(on),off_request_hash:fingerprint(off)};
}

const ids=plan=>plan.semesters.flatMap(s=>s.course_ids);
const positions=plan=>plan.semesters.flatMap(s=>s.course_ids.map(id=>`${s.semester}:${id}`));
export function jaccard(a,b){const left=new Set(a),right=new Set(b),union=new Set([...left,...right]);return union.size?[...left].filter(v=>right.has(v)).length/union.size:1;}
export function comparePaths(a,b){
  const left=new Set(ids(a)),right=new Set(ids(b));
  return {course_jaccard:jaccard(ids(a),ids(b)),schedule_jaccard:jaccard(positions(a),positions(b)),left_count:left.size,right_count:right.size,left_only:[...left].filter(id=>!right.has(id)),right_only:[...right].filter(id=>!left.has(id)),timing_changes:[...left].filter(id=>right.has(id)).flatMap(id=>{const x=a.semesters.find(s=>s.course_ids.includes(id)).semester,y=b.semesters.find(s=>s.course_ids.includes(id)).semester;return x===y?[]:[{course_id:id,left:x,right:y}];})};
}
