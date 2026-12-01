import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
import {createHash} from 'node:crypto';
const paths=process.argv.slice(2).map(p=>resolve(p));
if(paths.length!==2)throw new Error('Usage: node scripts/compare-model-benchmarks.mjs BASELINE EXPANDED');
const read=async(dir,name)=>JSON.parse(await readFile(resolve(dir,name),'utf8'));
const inputs=await Promise.all(paths.map(async path=>({path,manifest:await read(path,'manifest.json'),summary:await read(path,'results-summary.json'),report:await readFile(resolve(path,'results.ko.md'),'utf8')})));
if(inputs[0].manifest.expanded_budgets||!inputs[1].manifest.expanded_budgets)throw new Error('Expected baseline followed by expanded-budget run.');
const key=r=>[r.student_id,r.model,r.effort].join(':'),hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const attempts=inputs.flatMap(run=>run.summary.cases.map(row=>({...row,source_run:basename(run.path),source_directory:run.path,output_budgets:run.manifest.output_budgets,expanded_budgets:Boolean(run.manifest.expanded_budgets)})));
const audits=[];
for(const followup of inputs[1].manifest.cases){
  const baseline=inputs[0].manifest.cases.find(row=>key(row)===key(followup));if(!baseline)throw new Error('Follow-up has no baseline.');
  const requestName=baseline.name+'.select.select.request.json';
  const before=await read(inputs[0].path,requestName),after=await read(inputs[1].path,requestName);
  const {max_output_tokens:oldBudget,...oldRest}=before,{max_output_tokens:newBudget,...newRest}=after;
  if(hash(oldRest)!==hash(newRest))throw new Error('Stage 1 follow-up changed more than the output budget.');
  audits.push({student_id:followup.student_id,model:followup.model,effort:followup.effort,nonbudget_stage1_request_equal:true,baseline_budget:oldBudget,followup_budget:newBudget,input_hash_equal:baseline.input_hash===followup.input_hash});
}
const selected=new Map();for(const row of attempts){const previous=selected.get(key(row));if(!previous||row.status==='completed')selected.set(key(row),row);}
const settings=[['gpt-6.1-terra','high'],['gpt-6.1-terra','medium'],['gpt-6.1-sol','high'],['gpt-6.1-sol','medium']];
const cases=settings.flatMap(([model,effort])=>['S001','S002'].map(student_id=>selected.get(key({student_id,model,effort}))).filter(Boolean));
const sec=ms=>ms==null?'—':(ms/1000).toFixed(2),rows=['| 설정 | 학생 | 출력 한도 | 상태 | 1차 완료 | 두 경로 완료 | 첫 상세 완료 | 전체 완료 | 1차 이후 대기 |','| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |'];
for(const r of cases){const t=r.timing_ms;rows.push(`| ${r.model} / ${r.effort} | ${r.student_id} | ${r.expanded_budgets?'확장':'기본'} | ${r.status} | ${sec(t.stage1_ready)} | ${sec(t.plans_ready)} | ${sec(t.first_detail_ready)} | ${sec(t.all_ready)} | ${sec(t.all_ready==null?null:t.all_ready-t.stage1_ready)} |`);}
const front=['# 프론트 전달용 모델별 응답 시간','','1차 few-shot ON, 2차 계획 few-shot OFF. S001/S002 각각 측정. 모든 시간은 추천 시작부터 검증된 JSON이 도착하기까지의 누적 경과 시간(초)이다. 두 선배의 계획은 병렬이고 4학기 상세는 최대 2개씩 병렬이다.','','**sol high는 기본 한도에서 불완전 응답이 발생해 별도 재실행한 결과를 사용했다.** 기본 한도는 select/plan/explain = 4500/3000/6500토큰, 확장 한도는 9000/6000/10000토큰이다. 확장은 스키마의 추천 수·문장 길이·학생 정보를 바꾸지 않는다. 내부 추론도 출력 한도에 포함된다. 기본 한도 실험과 재실행은 구분해 해석한다.','',...rows,'','## 설정별 두 사례 평균','','| 설정 | 1차 평균 | 두 경로 평균 | 첫 상세 평균 | 전체 평균 |','| --- | ---: | ---: | ---: | ---: |'];
const aggregates=[];
for(const [model,effort] of settings){const group=cases.filter(c=>c.model===model&&c.effort===effort&&c.status==='completed');const averages=Object.fromEntries(['stage1_ready','plans_ready','first_detail_ready','all_ready'].map(field=>[field,group.length?group.reduce((n,c)=>n+c.timing_ms[field],0)/group.length:null]));aggregates.push({model,effort,n:group.length,averages_ms:averages});front.push(`| ${model} / ${effort} | ${sec(averages.stage1_ready)} | ${sec(averages.plans_ready)} | ${sec(averages.first_detail_ready)} | ${sec(averages.all_ready)} |`);}
front.push('','## 초기 기본 한도 실행 기록','','| 설정 | 학생 | 상태 | 실행 경과 | 오류 |','| --- | --- | --- | ---: | --- |');
for(const r of inputs[0].summary.cases.filter(c=>c.status!=='completed'||c.model==='gpt-6.1-sol'&&c.effort==='high'))front.push(`| ${r.model} / ${r.effort} | ${r.student_id} | ${r.status} | ${sec(r.timing_ms.run_duration)} | ${r.errors.map(e=>e.message).join(' / ')||'없음'} |`);
front.push('','1차 완료 시 후보 과목·이유를 먼저 표시하고, 두 경로 완료 시 학기별 과목 배치를 표시한다. 첫 상세 완료부터 준비된 학기의 교과별 이유·비교과를 표시할 수 있다. 첫 상세는 반드시 시간순 첫 학기의 상세를 뜻하지 않는다. 로딩은 고정 타이머 대신 실제 완료 이벤트로 갱신한다.','','두 학생의 단일 관찰 범위이며 P95·SLA·추천 정확도 평가가 아니다. 브라우저 통신·렌더링과 여러 사용자 동시 대기는 포함하지 않았다. 1차 후보는 설정마다 새로 생성해 2차 입력 후보와 출력량도 달라질 수 있다.');
const directory=resolve(paths[0],'..','comparison-'+basename(paths[0]).replace(/^live-/,''));await mkdir(directory,{recursive:true});
await writeFile(resolve(directory,'frontend-timing.ko.md'),front.join('\n')+'\n');
await writeFile(resolve(directory,'results-summary.json'),JSON.stringify({settings:{stage1_few_shot:true,stage2_few_shot:false},source_runs:paths,audits,aggregates,cases,attempts},null,2)+'\n');
await writeFile(resolve(directory,'results.ko.md'),front.join('\n')+'\n\n# 기본 한도에서의 전체 원문 결과\n\n'+inputs[0].report+'\n\n# 확장 한도에서 별도로 실행한 sol high 결과\n\n'+inputs[1].report);
const code=r=>(r.model==='gpt-6.1-terra'?'T':'S')+'-'+(r.effort==='high'?'H':'M');
const compact=['T-H = terra high, T-M = terra medium, S-H = sol high(확장 한도), S-M = sol medium.'];
for(const studentId of ['S001','S002']){
  const group=cases.filter(c=>c.student_id===studentId);
  compact.push('',`**${studentId} 1차 후보**`,'','| 설정 | 과목 수 | 과목 |','| --- | ---: | --- |');
  for(const c of group)compact.push(`| ${code(c)} | ${c.stage1?.length||0} | ${(c.stage1||[]).map(x=>x.course_name).join(', ')} |`);
  compact.push('',`**${studentId} 2차 교과 배치**`,'','| 설정 | 학기 | 공통 | 현직자만 | 대학원생만 |','| --- | --- | --- | --- | --- |');
  for(const c of group){const names=new Map((c.stage1||[]).map(x=>[x.course_id,x.course_name])),label=ids=>ids.map(id=>names.get(id)||id).join(', ')||'—';
    for(const industry of c.paths.industry?.semesters||[]){const grad=c.paths.grad?.semesters.find(s=>s.semester===industry.semester),a=industry.course_ids,b=grad?.course_ids||[];
      compact.push(`| ${code(c)} | ${industry.semester} | ${label(a.filter(id=>b.includes(id)))} | ${label(a.filter(id=>!b.includes(id)))} | ${label(b.filter(id=>!a.includes(id)))} |`);
    }
  }
  compact.push('',`**${studentId} 2차 비교과**`,'','| 설정 | 학기 | 현직자 | 대학원생 |','| --- | --- | --- | --- |');
  for(const c of group)for(const s of c.paths.industry?.semesters||[]){const activity=c.activities[s.semester],label=p=>(activity?.[p]||[]).map(a=>a.name+(a.priority==='optional'?'(선택)':'')).join(', ')||'—';compact.push(`| ${code(c)} | ${s.semester} | ${label('industry')} | ${label('grad')} |`);}
}
await writeFile(resolve(directory,'chat-results.ko.md'),compact.join('\n')+'\n');
console.log(`Comparison: ${directory}`);console.log(JSON.stringify({audits,aggregates},null,2));
