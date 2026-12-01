import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,basename} from 'node:path';
const [baselinePath,runPath]=process.argv.slice(2);
if(!baselinePath||!runPath)throw new Error('Usage: node scripts/compare-selection-fewshot.mjs BASELINE_SUMMARY OFF_RUN');
const directory=resolve(runPath),read=async p=>JSON.parse(await readFile(p,'utf8'));
const baseline=await read(resolve(baselinePath)),manifest=await read(resolve(directory,'manifest.json'));
if(manifest.stage1_few_shot!==false||manifest.stage2_few_shot!==false)throw new Error('Expected both few-shot settings OFF.');
const catalog=await read(resolve(directory,'frozen/data/courses.json')),name=id=>catalog.courses.find(c=>c.course_id===id)?.course_name||id;
const names=ids=>ids.map(name).join(', ')||'—',sec=n=>n==null?'—':(n/1000).toFixed(2),cell=s=>String(s??'').replaceAll('|','\\|').replaceAll('\n','<br>');
const unique=v=>[...new Set(v)],jaccard=(a,b)=>{const x=new Set(a),y=new Set(b),union=new Set([...x,...y]);return union.size?[...x].filter(v=>y.has(v)).length/union.size:1;};
function languageFlags(value,path=''){
  if(typeof value==='string')return /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u.test(value)?[{path,text:value}]:[];
  if(!value||typeof value!=='object')return [];
  return Object.entries(value).flatMap(([key,v])=>languageFlags(v,path?path+'.'+key:key));
}
const cases=[];
for(const row of manifest.cases){
  if(row.model!=='gpt-6.1-terra'||row.effort!=='medium')throw new Error('This comparison is fixed to terra/medium.');
  if(!row.baseline_audit?.request_without_examples_equal||row.baseline_audit.baseline_examples!==1||row.baseline_audit.current_examples!==0)throw new Error('Few-shot isolation audit is missing.');
  const reference=baseline.cases.find(r=>r.student_id===row.student_id&&r.model===row.model&&r.effort===row.effort);
  if(!reference||reference.status!=='completed')throw new Error('Completed ON reference missing.');
  const on=await read(resolve(reference.source_directory,row.name+'.result.json')),off=await read(resolve(directory,row.name+'.result.json'));
  const oldIds=(on.pool?.courses||[]).map(c=>c.course_id),newIds=(off.pool?.courses||[]).map(c=>c.course_id);
  const oldCall=reference.calls.find(c=>c.stage==='select'),newCall=row.calls.find(c=>c.stage==='select');
  const paths=Object.fromEntries(['industry','grad'].map(persona=>{
    const before=on.paths[persona]?.semesters||[],after=off.paths[persona]?.semesters||[];
    const courses=terms=>terms.flatMap(t=>t.course_ids),pairs=terms=>terms.flatMap(t=>t.course_ids.map(id=>t.semester+':'+id));
    return [persona,{course_jaccard:jaccard(courses(before),courses(after)),semester_course_jaccard:jaccard(pairs(before),pairs(after)),before:before.map(s=>({...s,course_names:s.course_ids.map(name)})),after:after.map(s=>({...s,course_names:s.course_ids.map(name)}))}];
  }));
  cases.push({student_id:row.student_id,model:row.model,effort:row.effort,audit:row.baseline_audit,status:{on:on.status,off:off.status},timing_ms:{on:on.timing_ms,off:off.timing_ms},selection:{on_count:oldIds.length,off_count:newIds.length,jaccard:jaccard(oldIds,newIds),added:newIds.filter(id=>!oldIds.includes(id)).map(id=>({course_id:id,course_name:name(id)})),removed:oldIds.filter(id=>!newIds.includes(id)).map(id=>({course_id:id,course_name:name(id)})),on:on.pool?.courses.map(c=>({...c,course_name:name(c.course_id)}))||[],off:off.pool?.courses.map(c=>({...c,course_name:name(c.course_id)}))||[]},selection_usage:{on:oldCall?.usage?.usage,off:newCall?.usage?.usage},paths,language_flags:{on:languageFlags({pool:on.pool,paths:on.paths,details:on.details}),off:languageFlags({pool:off.pool,paths:off.paths,details:off.details})},errors:off.errors,on_result_path:resolve(reference.source_directory,row.name+'.result.json'),off_result_path:resolve(directory,row.name+'.result.json')});
}
const lines=['# terra medium: 1차 few-shot ON/OFF 비교','','기존 합성 S001/S002만 사용했다. 모델 gpt-6.1-terra, reasoning medium, 2차 few-shot OFF, 출력 한도 select/plan/explain=4500/3000/6500으로 고정했다. 실제 1차 요청을 비교해 예시 메시지 외에는 동일함을 확인했다. ON은 앞선 측정값, OFF는 이번 실행값이다. 프롬프트·스키마·언어 지시를 수정하지 않았다.','','학생당 조건별 1회 관찰이다. 실행 시각과 캐시 상태가 달라 시간 차이를 few-shot의 인과 효과로 단정하지 않는다. 2차 후보·근거는 1차에서 새로 생성되므로 후속 계획의 차이는 후보 변화와 모델의 반복 변동을 함께 포함한다. Jaccard는 겹침이며 추천 적합도 점수가 아니다.','','| 학생 | 1차 ON | 1차 OFF | 두 경로 ON | 두 경로 OFF | 첫 상세 ON | 첫 상세 OFF | 전체 ON | 전체 OFF |','| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |'];
for(const c of cases){const a=c.timing_ms.on,b=c.timing_ms.off;lines.push(`| ${c.student_id} | ${sec(a.stage1_ready)} | ${sec(b.stage1_ready)} | ${sec(a.plans_ready)} | ${sec(b.plans_ready)} | ${sec(a.first_detail_ready)} | ${sec(b.first_detail_ready)} | ${sec(a.all_ready)} | ${sec(b.all_ready)} |`);}
const averages=Object.fromEntries(['stage1_ready','plans_ready','first_detail_ready','all_ready'].map(key=>[key,Object.fromEntries(['on','off'].map(condition=>{const values=cases.map(c=>c.timing_ms[condition][key]).filter(v=>v!=null);return [condition,values.length?values.reduce((a,b)=>a+b,0)/values.length:null];}))]));
lines.push('','| 학생 | ON 후보 수 | OFF 후보 수 | 후보 Jaccard | OFF 추가 | OFF 제외 |','| --- | ---: | ---: | ---: | --- | --- |');
for(const c of cases)lines.push(`| ${c.student_id} | ${c.selection.on_count} | ${c.selection.off_count} | ${c.selection.jaccard.toFixed(3)} | ${c.selection.added.map(x=>x.course_name).join(', ')||'—'} | ${c.selection.removed.map(x=>x.course_name).join(', ')||'—'} |`);
for(const c of cases){
  lines.push('',`## ${c.student_id}`,'','### 1차 후보·추천 이유 원문','','| 과목 | ON 이유 | OFF 이유 |','| --- | --- | --- |');
  for(const id of unique([...c.selection.on.map(x=>x.course_id),...c.selection.off.map(x=>x.course_id)]))lines.push(`| ${name(id)} | ${cell(c.selection.on.find(x=>x.course_id===id)?.fit_reason)||'—'} | ${cell(c.selection.off.find(x=>x.course_id===id)?.fit_reason)||'—'} |`);
  for(const persona of ['industry','grad']){const p=c.paths[persona];lines.push('',`### ${persona==='industry'?'현직자':'대학원생'} 교과 배치`,'',`과목 겹침 ${p.course_jaccard.toFixed(3)}, 학기·과목 겹침 ${p.semester_course_jaccard.toFixed(3)}.`,'','| 학기 | ON | OFF |','| --- | --- | --- |');for(const term of unique([...p.before.map(s=>s.semester),...p.after.map(s=>s.semester)]))lines.push(`| ${term} | ${names(p.before.find(s=>s.semester===term)?.course_ids||[])} | ${names(p.after.find(s=>s.semester===term)?.course_ids||[])} |`);}
  lines.push('','### 1차 토큰 사용량','','| 조건 | 입력 토큰 | 캐시 입력 토큰 | 출력 토큰 | 내부 추론 토큰 |','| --- | ---: | ---: | ---: | ---: |');for(const condition of ['on','off']){const u=c.selection_usage[condition];lines.push(`| ${condition.toUpperCase()} | ${u?.input_tokens??'—'} | ${u?.input_tokens_details?.cached_tokens??'—'} | ${u?.output_tokens??'—'} | ${u?.output_tokens_details?.reasoning_tokens??'—'} |`);}
  lines.push('',`일본어·한자 스크립트 발견 필드: ON ${c.language_flags.on.length}, OFF ${c.language_flags.off.length}. 미검출은 모든 언어·내용 오류가 없다는 의미는 아니다.`);
}
const output=resolve(directory,'comparison');await mkdir(output,{recursive:true});
const analysis={model:'gpt-6.1-terra',effort:'medium',stage2_few_shot:false,comparison:'stage1 few-shot ON historical / OFF current',baseline_summary:resolve(baselinePath),off_run:directory,quality_labels_available:false,repeats_per_student_condition:1,averages_ms:averages,cases};
await writeFile(resolve(output,'comparison.ko.md'),lines.join('\n')+'\n');await writeFile(resolve(output,'comparison.json'),JSON.stringify(analysis,null,2)+'\n');
console.log(`Comparison: ${output}`);console.log(JSON.stringify({averages_ms:averages,cases:cases.map(c=>({student_id:c.student_id,status:c.status,on_count:c.selection.on_count,off_count:c.selection.off_count,added:c.selection.added,removed:c.selection.removed,selection_jaccard:c.selection.jaccard,language_flags:{on:c.language_flags.on.length,off:c.language_flags.off.length}}))},null,2));
