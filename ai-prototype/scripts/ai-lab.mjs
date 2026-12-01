// Standalone AI-only runner. Never reads account/session files or source survey responses.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createProvider,prepareStudent,buildSelectionRequest,buildPlanRequest,validateSelection} from '../ai/index.mjs';
const args=process.argv.slice(2),live=args.includes('--live'),fewShot=!args.includes('--no-select-few-shot'),planFewShot=args.includes('--plan-few-shot');
if(planFewShot&&args.includes('--no-plan-few-shot'))throw new Error('2차 few-shot 옵션은 하나만 지정해 주세요.');
const value=flag=>{const i=args.indexOf(flag);if(i<0)return null;if(!args[i+1]||args[i+1].startsWith('--'))throw new Error(`Missing value: ${flag}`);return args[i+1];};
const stage=value('--stage')||'select',ids=value('--ids')?.split(','),poolDir=value('--pool-dir');
for(let i=0;i<args.length;i++){if(['--live','--few-shot','--no-select-few-shot','--plan-few-shot','--no-plan-few-shot'].includes(args[i]))continue;if(['--stage','--ids','--pool-dir'].includes(args[i])){i++;continue;}throw new Error(`Unknown option: ${args[i]}`);}
if(!['select','plan','all'].includes(stage))throw new Error('stage: select / plan / all');
if(stage==='plan'&&!poolDir)throw new Error('plan 실험은 고정된 1차 결과의 --pool-dir가 필요합니다.');
const get=async name=>JSON.parse(await readFile(new URL('../data/'+name,import.meta.url),'utf8'));
const [dataset,catalog,definition,interests]=await Promise.all(['synthetic-students-50.json','courses.json','survey.json','interest-definitions.json'].map(get));
if(!catalog.description_source||!catalog.summary.with_description)throw new Error('강의 개요를 먼저 반영해 주세요: python scripts/enrich-courses.py');
if(dataset.records.length!==50||dataset.records.some(r=>r.synthetic!==true))throw new Error('합성 50명 데이터만 허용합니다.');
if(ids?.some(id=>!dataset.records.some(r=>r.id===id)))throw new Error('합성 데이터에 없는 학생 ID입니다.');
const records=dataset.records.filter(r=>!ids||ids.includes(r.id));
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const runId=(live?'live-':'dry-')+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,6);
const dir=new URL('../output/ai-lab/'+runId+'/',import.meta.url);await mkdir(dir,{recursive:true});
const save=(name,data)=>writeFile(new URL(name,dir),JSON.stringify(data,null,2)+'\n');
const summary={run_id:runId,live,stage,few_shot:fewShot,plan_few_shot:planFewShot,records:[],catalog_hash:catalog.content_sha256,dataset_hash:digest(dataset),definition_hash:digest(definition),interests_hash:digest(interests),quality_evaluated:false};
for(const record of records){
  const prepared=prepareStudent({record,catalog,definition,interests,fewShot,planFewShot});
  const request=await buildSelectionRequest(prepared),inputHash=digest({context:prepared.context,candidates:prepared.candidates,semesters:prepared.semesters});
  const payload=JSON.parse(request.input.at(-1).content);
  if(!payload.student_context.type.description||!payload.student_context.axes.approach.positive.definition||!payload.student_context.axes.career.negative.definition)throw new Error('Required context missing');
  for(const c of payload.candidates){const source=catalog.courses.find(s=>s.course_id===c.course_id);if(c.description!==(source.description||null))throw new Error('Description lost in request');}
  const row={student_id:record.id,input_hash:inputHash,request_hash:digest(request),candidates:prepared.candidates.length,descriptions:payload.candidates.filter(c=>c.description).length,usage:[],status:'input_verified'};
  await save(record.id+'.request.json',request);
  await save(record.id+'.input.json',{student_id:record.id,input_hash:inputHash,...prepared,catalog_hash:catalog.content_sha256});
  try{
    let pool,metadata;
    async function capturePlans(){
      metadata=pool.courses.map(c=>catalog.courses.find(d=>d.course_id===c.course_id));
      const requests=await Promise.all(['industry','grad'].map(persona=>buildPlanRequest({...prepared,pool,metadata,persona})));
      const common=payload=>{const {persona,goal,...rest}=JSON.parse(payload.input.at(-1).content);return rest;};
      const sharedHash=digest(common(requests[0]));
      if(sharedHash!==digest(common(requests[1])))throw new Error('두 페르소나의 공통 입력이 다릅니다.');
      row.pool_hash=digest(pool);row.shared_input_hash=sharedHash;
      row.plan_request_hashes=requests.map(digest);
      row.grounding=pool.courses.every(c=>Array.isArray(c.description_evidence))?'source_quotes':'legacy_reason_only';
      await save(record.id+'.shared.json',{student_id:record.id,input_hash:inputHash,pool_hash:row.pool_hash,shared_input_hash:sharedHash,grounding:row.grounding,source_pool_directory:poolDir});
      await Promise.all(requests.map((request,i)=>save(record.id+'.plan-'+(i?'grad':'industry')+'.request.json',request)));
    }
    if(stage==='plan'){
      const stored=JSON.parse(await readFile(resolve(poolDir,record.id+'.selection.json'),'utf8'));
      if(stored.student_id!==record.id||stored.input_hash!==inputHash)throw new Error('고정 후보의 학생/교과 입력 해시가 다릅니다.');
      pool=validateSelection(stored.pool,prepared.candidates,prepared.count,prepared.minimum);
      await capturePlans();row.status='paired_input_verified';
    }
    if(live){
      const ai=createProvider({onUsage:event=>row.usage.push(event)});
      if(stage!=='plan')pool=await ai.selectCourses(prepared);
      await save(record.id+'.selection.json',{student_id:record.id,input_hash:inputHash,pool});
      if(stage!=='select'){
        if(!metadata)await capturePlans();const paths={};
        await Promise.all(['industry','grad'].map(async persona=>{paths[persona]=await ai.planPath({...prepared,pool,metadata,persona});await save(record.id+'.'+persona+'.json',paths[persona]);}));
        if(stage==='all')for(const semester of prepared.semesters){const detail=await ai.explainSemester({...prepared,paths,pool,metadata,semester});await save(record.id+'.explain-'+semester+'.json',detail);}
        const sets=Object.fromEntries(['industry','grad'].map(p=>[p,new Set(paths[p].semesters.flatMap(s=>s.course_ids))]));
        await save(record.id+'.comparison.json',{quality_evaluated:false,common:[...sets.industry].filter(id=>sets.grad.has(id)),industry_only:[...sets.industry].filter(id=>!sets.grad.has(id)),grad_only:[...sets.grad].filter(id=>!sets.industry.has(id))});
      }
      row.status='completed';
    }
  }catch(error){row.status='failed';row.error=error.message;process.exitCode=1;}
  summary.records.push(row);await save('summary.json',summary);console.log(`${record.id}: ${row.status}`);
}
console.log(`Results: ${fileURLToPath(dir)}`);
