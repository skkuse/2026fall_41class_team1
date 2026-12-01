import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {assertCohorts,conditionOrder,auditFewShotPair,comparePaths} from '../ai/evaluation.mjs';
import {prepareStudent,buildPlanRequest} from '../ai/index.mjs';
const get=async name=>JSON.parse(await readFile(new URL('../'+name,import.meta.url),'utf8'));
const [dataset,examples,split,catalog,definition,interests]=await Promise.all(['data/synthetic-students-50.json','ai/decision-examples.json','data/evaluation-split.json','data/courses.json','data/survey.json','data/interest-definitions.json'].map(get));
test('example/development/validation cohorts are disjoint and balanced',()=>{
  assertCohorts(dataset,split,examples);assert.equal(split.examples.length,2);assert.equal(split.development.length,28);assert.equal(split.validation.length,20);
  const records=dataset.records.filter(r=>split.validation.includes(r.id));
  for(const field of ['A','E','W','C','T'])assert.equal(records.filter(r=>r.survey.student.field===field).length,4);
  for(const type of ['JS','JM','GS','GM'])assert.equal(records.filter(r=>r.survey.type===type).length,5);
  const bad=structuredClone(split);bad.validation[0]='S002';assert.throws(()=>assertCohorts(dataset,bad,examples));
});
test('few-shot pair changes only example messages',async()=>{
  const prepared=prepareStudent({record:dataset.records.find(r=>r.id==='S006'),catalog,definition,interests});
  const metadata=prepared.candidates.slice(0,2),pool={courses:metadata.map(c=>({course_id:c.course_id,fit_reason:'고정 입력 점검용 추천 근거입니다.',priority:'core'}))};
  const request=async on=>buildPlanRequest({...prepared,pool,metadata,persona:'industry',options:{plan_few_shot:on}});
  const on=await request(true),off=await request(false);auditFewShotPair(on,off);
  const altered=structuredClone(off);const payload=JSON.parse(altered.input.at(-1).content);payload.pool.courses[0].fit_reason='다른 근거';altered.input.at(-1).content=JSON.stringify(payload);assert.throws(()=>auditFewShotPair(on,altered));
  const otherModel=structuredClone(off);otherModel.reasoning.effort='low';assert.throws(()=>auditFewShotPair(on,otherModel));
});
test('repetitions counterbalance condition order',()=>{
  for(const id of split.pilot_ids)for(const persona of ['industry','grad'])assert.deepEqual(conditionOrder(id,persona,1),conditionOrder(id,persona,2).reverse());
});
test('course overlap and semester overlap are distinguished',()=>{
  const a={semesters:[{semester:'3-1',course_ids:['A']},{semester:'3-2',course_ids:['B']}]},b={semesters:[{semester:'3-1',course_ids:['B']},{semester:'3-2',course_ids:['A']}]};
  const result=comparePaths(a,b);assert.equal(result.course_jaccard,1);assert.equal(result.schedule_jaccard,0);assert.equal(result.timing_changes.length,2);
});
