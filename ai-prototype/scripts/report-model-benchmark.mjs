import {readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {ACTIVITIES} from '../ai/activities.mjs';
const directory=resolve(process.argv[2]||'');
if(!process.argv[2])throw new Error('Usage: node scripts/report-model-benchmark.mjs output/model-benchmark/run');
const read=async name=>JSON.parse(await readFile(resolve(directory,name),'utf8'));
const manifest=await read('manifest.json'),catalog=await read('frozen/data/courses.json');
const names=new Map(catalog.courses.map(c=>[c.course_id,c.course_name])),activities=new Map(ACTIVITIES.map(a=>[a.activity_id,a.name]));
const name=id=>names.get(id)||id,sec=ms=>ms==null?'—':(ms/1000).toFixed(2),cell=s=>String(s??'').replaceAll('|','\\|').replaceAll('\n','<br>');
const results=[];
for(const row of manifest.cases){try{results.push({...await read(row.name+'.result.json'),name:row.name,calls:row.calls,plan_counts:row.plan_counts});}catch(error){if(error.code!=='ENOENT')throw error;}}
const fewShotText=`1차 few-shot ${manifest.stage1_few_shot?'켜짐':'꺼짐'}, 2차 계획 few-shot ${manifest.stage2_few_shot?'켜짐':'꺼짐'}`;
const lines=['# 모델별 추천 결과와 응답 시간','',`출력 상한: select ${manifest.output_budgets.select}, plan ${manifest.output_budgets.plan}, explain ${manifest.output_budgets.explain}토큰. ${manifest.expanded_budgets?'출력 여유를 확대한 별도 재실행이다. 기본 한도 측정과 합쳐 동일 조건으로 해석하지 않는다.':'기본 한도 측정이다.'}`,'',fewShotText+'. S001/S002의 기존 합성 설문만 사용했다. 각 학생·설정은 1회씩 실행했다. 학생별 1차 후보를 매번 새로 생성하므로 2차에 들어가는 후보가 설정마다 다를 수 있다. 두 페르소나는 병렬, 학기별 상세 설명은 최대 2개씩 병렬이다.','','시간은 각 학생의 1차 호출 직전부터 검증된 결과를 받을 때까지의 로컬 경과 시간(초)이다. 전체 완료에는 4학기 교과별 이유와 비교과 생성이 포함된다. 인터넷 지연과 소량의 로컬 계측·저장 시간이 포함되며 실제 서비스의 브라우저 통신·프론트 렌더링 시간은 포함하지 않는다. 두 사례만으로 P95나 고정 로딩 시간을 추정하지 않는다.','','| 학생 | 모델 | 추론 | 상태 | 1차 완료 | 두 경로 완료 | 첫 상세 완료 | 전체 완료 | 1차 이후 대기 |','| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
for(const r of results){const t=r.timing_ms;lines.push(`| ${r.student_id} | ${r.model} | ${r.effort} | ${r.status} | ${sec(t.stage1_ready)} | ${sec(t.plans_ready)} | ${sec(t.first_detail_ready)} | ${sec(t.all_ready)} | ${sec(t.all_ready==null?null:t.all_ready-t.stage1_ready)} |`);}
for(const studentId of ['S001','S002']){
  const cases=results.filter(r=>r.student_id===studentId);if(!cases.length)continue;
  const record=cases[0].student,s=record.survey.student;
  lines.push('',`## ${studentId} 학생 입력`,'',`- 유형: ${record.survey.type} / ${record.survey.type_info.name}`,`- 축: approach ${s.approach.sum} (${s.approach.label}, ${s.approach.clarity}), career ${s.career.sum} (${s.career.label}, ${s.career.clarity})`,`- 주 관심: ${s.field}, 세부 태그: ${s.subfield_tags.join(', ')}, 추가 관심: ${record.survey.secondary_fields.join(', ')}`,`- 직무 순위: ${s.roles.join(' → ')}`,`- 학기: ${s.semester}, 복수전공: ${s.double_major}`,`- 선택 장면: ${record.survey.scenes.map(scene=>scene.text).join(' / ')}`,`- 이수: ${s.completed_courses.map(name).join(', ')}`);
  for(const r of cases){
    lines.push('',`### ${r.model} / ${r.effort}`,'',`상태: ${r.status}. 1차 ${sec(r.timing_ms.stage1_ready)}초, 두 경로 ${sec(r.timing_ms.plans_ready)}초, 첫 상세 ${sec(r.timing_ms.first_detail_ready)}초, 전체 ${sec(r.timing_ms.all_ready)}초.`,'','#### 1차 후보와 추천 근거','','| 과목 | ID | 우선순위 | 추천 이유 | 강의 개요 발췌 |','| --- | --- | --- | --- | --- |');
    for(const c of r.pool?.courses||[])lines.push(`| ${cell(name(c.course_id))} | ${c.course_id} | ${c.priority} | ${cell(c.fit_reason)} | ${cell(c.description_evidence.join(' / '))} |`);
    lines.push('','#### 2차 교과 배치','','| 학기 | 현직자 | 대학원생 |','| --- | --- | --- |');
    const terms=r.paths.industry?.semesters.map(s=>s.semester)||r.paths.grad?.semesters.map(s=>s.semester)||[];
    for(const term of terms){const courses=p=>r.paths[p]?.semesters.find(s=>s.semester===term)?.course_ids.map(name).join(', ')||'추천 없음';lines.push(`| ${term} | ${cell(courses('industry'))} | ${cell(courses('grad'))} |`);}
    for(const persona of ['industry','grad']){const path=r.paths[persona];if(!path)continue;lines.push('',`**${persona==='industry'?'현직자':'대학원생'} 목표:** ${path.goal}`);for(const s of path.semesters)lines.push('',`- ${s.semester}: ${s.intent}${s.note?' / '+s.note:''}`);}
    for(const term of terms){const detail=r.details[term];if(!detail)continue;
      lines.push('',`#### ${term} 상세 설명`,'',detail.summary,'',detail.difference_summary,'','| 관점 | 과목 | 왜 이 과목 | 왜 이 학생 | 왜 이 학기 | 근거 ID |','| --- | --- | --- | --- | --- | --- |');
      for(const c of detail.course_reasons)lines.push(`| ${c.persona==='industry'?'현직자':'대학원생'} | ${cell(name(c.course_id))} | ${cell(c.why_course)} | ${cell(c.why_you)} | ${cell(c.why_now)} | ${c.evidence_refs.join(', ')} |`);
      lines.push('','| 관점 | 비교과 | 우선순위 | 목적 |','| --- | --- | --- | --- |');
      for(const p of ['industry','grad'])for(const a of detail.activities[p])lines.push(`| ${p==='industry'?'현직자':'대학원생'} | ${activities.get(a.activity_id)||a.activity_id} | ${a.priority} | ${cell(a.purpose)} |`);
    }
    if(r.errors?.length)lines.push('','오류: '+r.errors.map(e=>`${e.stage}: ${e.message}`).join(' / '));
  }
}
const summary={run_id:manifest.run_id,status:manifest.status,stage1_few_shot:manifest.stage1_few_shot,stage2_few_shot:manifest.stage2_few_shot,cases:results.map(r=>({student_id:r.student_id,model:r.model,effort:r.effort,status:r.status,timing_ms:r.timing_ms,stage1:r.pool?.courses.map(c=>({course_id:c.course_id,course_name:name(c.course_id),priority:c.priority,fit_reason:c.fit_reason})),paths:Object.fromEntries(Object.entries(r.paths).map(([p,path])=>[p,{...path,semesters:path.semesters.map(s=>({...s,course_names:s.course_ids.map(name)}))}])),activities:Object.fromEntries(Object.entries(r.details).map(([s,d])=>[s,Object.fromEntries(Object.entries(d.activities).map(([p,a])=>[p,a.map(v=>({...v,name:activities.get(v.activity_id)}))]))])),errors:r.errors,calls:r.calls.map(c=>({stage:c.stage,persona:c.persona,semester:c.semester,status:c.status,returned_model:c.returned_model,network_ms:c.network_ms,usage:c.usage}))}))};
await writeFile(resolve(directory,'results.ko.md'),lines.join('\n')+'\n');
await writeFile(resolve(directory,'results-summary.json'),JSON.stringify(summary,null,2)+'\n');
const timingHeader=['student_id','model','reasoning_effort','status','stage1_ready_seconds','plans_ready_seconds','first_detail_ready_seconds','all_ready_seconds','wait_after_stage1_seconds','stage1_courses','industry_courses','grad_courses'];
const csv=[timingHeader.join(',')];
for(const r of results){const t=r.timing_ms;csv.push([r.student_id,r.model,r.effort,r.status,sec(t.stage1_ready),sec(t.plans_ready),sec(t.first_detail_ready),sec(t.all_ready),sec(t.all_ready==null?null:t.all_ready-t.stage1_ready),r.pool?.courses.length??'',r.plan_counts?.industry??'',r.plan_counts?.grad??''].join(','));}
await writeFile(resolve(directory,'timings.csv'),'\uFEFF'+csv.join('\r\n')+'\r\n');
const front=['# 프론트 전달용 응답 시간','','측정일: 2026-11-29. 각 설정에 기존 합성 학생 S001/S002를 각각 1회 입력했다. '+fewShotText+', 상세 설명 few-shot 꺼짐. 두 선배 계획은 병렬이며 학기별 상세 생성은 2개씩 병렬이다.','','1차 결과를 받으면 후보와 이유를 표시할 수 있고, 두 경로가 완료되면 학기별 교과 배치를 표시할 수 있다. 첫 상세 완료부터 해당 학기의 과목별 이유·비교과를 표시할 수 있다. 아래 시간은 모두 추천 시작을 0초로 한 누적 경과 시간이다.','',...lines.slice(lines.indexOf('| 학생 | 모델 | 추론 | 상태 | 1차 완료 | 두 경로 완료 | 첫 상세 완료 | 전체 완료 | 1차 이후 대기 |'),lines.findIndex(l=>l.startsWith('## S001'))-1),'','## 두 학생에서 관찰한 범위','','| 설정 | 1차 완료 | 두 경로 완료 | 첫 상세 완료 | 전체 완료 |','| --- | ---: | ---: | ---: | ---: |'];
for(const [model,effort] of [['gpt-6.1-terra','high'],['gpt-6.1-terra','medium'],['gpt-6.1-sol','high'],['gpt-6.1-sol','medium']]){
  const cases=results.filter(r=>r.model===model&&r.effort===effort);
  const range=key=>{const values=cases.map(r=>r.timing_ms[key]).filter(v=>v!=null);return values.length?`${sec(Math.min(...values))}–${sec(Math.max(...values))}초`:'미완료';};
  front.push(`| ${model} / ${effort} | ${range('stage1_ready')} | ${range('plans_ready')} | ${range('first_detail_ready')} | ${range('all_ready')} |`);
}
front.push('','이 표는 두 사례에서 관찰한 시간 범위이며 P95·SLA가 아니다. 고정 초 뒤에 완료시키는 방식보다 실제 stage1/paths/details 완료 이벤트로 로딩 상태를 갱신한다. 1차 결과를 읽는 동안 2차를 처리할 수 있으며, 첫 상세가 반드시 시간순 첫 학기의 상세라는 뜻은 아니다. 브라우저 통신·화면 렌더링과 여러 사용자 동시 접속 대기는 이번 측정에 포함하지 않았다.','',`전체 결과: results.ko.md / 기계 판독 결과: results-summary.json / 시간표: timings.csv`);
await writeFile(resolve(directory,'frontend-timing.ko.md'),front.join('\n')+'\n');
console.log(`Report: ${resolve(directory,'results.ko.md')}`);
console.log(JSON.stringify(summary.cases.map(c=>({student_id:c.student_id,model:c.model,effort:c.effort,status:c.status,timing_ms:c.timing_ms,stage1_count:c.stage1?.length,errors:c.errors})),null,2));
