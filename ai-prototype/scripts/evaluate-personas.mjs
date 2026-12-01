import {readFile,writeFile,mkdir,readdir,cp} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {assertCohorts,fingerprint,conditionOrder,auditFewShotPair} from '../ai/evaluation.mjs';

const args=process.argv.slice(2),live=args.includes('--live');
const flag=name=>{const i=args.indexOf(name);if(i<0)return null;if(!args[i+1]||args[i+1].startsWith('--'))throw new Error(`Missing ${name}`);return args[i+1];};
for(let i=0;i<args.length;i++){if(args[i]==='--live')continue;if(['--ids','--cohort','--repeats'].includes(args[i])){i++;continue;}throw new Error(`Unknown option: ${args[i]}`);}
const cohort=flag('--cohort')||'validation',repeats=Number(flag('--repeats')||2);
if(!['development','validation'].includes(cohort)||!Number.isInteger(repeats)||repeats<2||repeats>5)throw new Error('cohort 또는 repeats를 확인해 주세요 (2~5회).');
const root=fileURLToPath(new URL('../',import.meta.url));
const readJson=async path=>JSON.parse(await readFile(path,'utf8'));
const split=await readJson(resolve(root,'data/evaluation-split.json'));
const dataset=await readJson(resolve(root,'data/synthetic-students-50.json'));
const examples=await readJson(resolve(root,'ai/decision-examples.json'));
assertCohorts(dataset,split,examples);
if(createHash('sha256').update(await readFile(resolve(root,'data/synthetic-students-50.json'))).digest('hex')!==split.dataset_sha256)throw new Error('고정한 학생 데이터가 변경됐습니다.');
const ids=flag('--ids')?.split(',')||split.pilot_ids;
if(new Set(ids).size!==ids.length||ids.some(id=>!split[cohort].includes(id)))throw new Error('선택 코호트에 없는 학생이 포함됐습니다.');
if(live&&!process.env.OPENAI_API_KEY)throw new Error('실제 호출에는 API 키 환경변수가 필요합니다.');
const runId=`${live?'live':'dry'}-${new Date().toISOString().replace(/[:.]/g,'-')}-${randomUUID().slice(0,6)}`;
const directory=resolve(root,'output/controlled-evaluation',runId);
await mkdir(resolve(directory,'frozen/data'),{recursive:true});
await cp(resolve(root,'ai'),resolve(directory,'frozen/ai'),{recursive:true});
const dataFiles=['synthetic-students-50.json','courses.json','survey.json','interest-definitions.json','evaluation-split.json'];
for(const name of dataFiles)await cp(resolve(root,'data',name),resolve(directory,'frozen/data',name));
async function hashes(path,prefix=''){
  const result={};for(const entry of await readdir(path,{withFileTypes:true})){const name=prefix+entry.name;if(entry.isDirectory())Object.assign(result,await hashes(resolve(path,entry.name),name+'/'));else result[name]=createHash('sha256').update(await readFile(resolve(path,entry.name))).digest('hex');}return result;
}
const frozenHashes=await hashes(resolve(directory,'frozen'));
const ai=await import(pathToFileURL(resolve(directory,'frozen/ai/index.mjs')).href);
const get=async name=>readJson(resolve(directory,'frozen/data',name));
const [catalog,definition,interests]=await Promise.all(['courses.json','survey.json','interest-definitions.json'].map(get));
const config={model:'gpt-6.1-terra',effort:'high'};
const manifest={run_id:runId,started_at:new Date().toISOString(),status:live?'running':'dry',cohort,student_ids:ids,repeats,config,stage1_fewshot:true,treatment:'2차 plan_few_shot on/off만 변경',planned_calls:ids.length*(1+4*repeats),frozen_hashes:frozenHashes,quality_labels_available:false,cases:[],calls:[]};
const save=(name,value)=>writeFile(resolve(directory,name),JSON.stringify(value,null,2)+'\n');
let checkpoint=Promise.resolve();
function saveManifest(){const value=structuredClone(manifest);const next=checkpoint.then(()=>save('manifest.json',value));checkpoint=next.catch(()=>{});return next;}
await saveManifest();console.log(`Run: ${directory}\n${ids.length} students; ${repeats} repeats/condition; ${manifest.planned_calls} planned calls. live=${live}`);

async function call(name,request,operation,input,metadata){
  const row={name,...metadata,status:'queued',request_hash:fingerprint(request),usage:[]};manifest.calls.push(row);await save(name+'.request.json',request);await saveManifest();
  const provider=ai.createProvider({...config,onUsage:event=>row.usage.push(event),fetchImpl:async(url,options)=>{
    const actual=JSON.parse(options.body);if(fingerprint(actual)!==row.request_hash)throw new Error('계획한 요청과 실제 API 요청이 다릅니다.');
    row.status='running';row.started_at=new Date().toISOString();await saveManifest();
    const response=await fetch(url,options),body=await response.json();await save(name+'.response.json',body);
    return {ok:response.ok,status:response.status,json:async()=>body};
  }});
  try{const output=await provider[operation](input);await save(name+'.json',output);row.status='completed';return output;}
  catch(error){row.status='failed';row.error=error.message;return null;}
  finally{row.completed_at=new Date().toISOString();await saveManifest();console.log(`${name}: ${row.status}`);}
}

const cases=ids.map(id=>{
  const record=dataset.records.find(r=>r.id===id),prepared=ai.prepareStudent({record,catalog,definition,interests,fewShot:true,planFewShot:true});
  const entry={student_id:id,field:record.survey.student.field,type:record.survey.type,status:'input_verified',profile:record.profile,student:record.survey.student,scenes:record.survey.scenes};manifest.cases.push(entry);return {id,record,prepared,entry};
});
await Promise.all(cases.map(async c=>{await save(c.id+'.input.json',c.prepared);const request=await ai.buildSelectionRequest(c.prepared,config);await save(c.id+'.select-planned.request.json',request);if(live){c.pool=await call(c.id+'.select',request,'selectCourses',c.prepared,{student_id:c.id,stage:'select'});c.entry.status=c.pool?'pool_ready':'selection_failed';if(c.pool)c.entry.pool_hash=fingerprint(c.pool);}}));
if(live){
  const jobs=[];
  for(const c of cases.filter(c=>c.pool)){
    const metadata=c.pool.courses.map(p=>catalog.courses.find(course=>course.course_id===p.course_id));
    for(let repeat=1;repeat<=repeats;repeat++)for(const persona of ['industry','grad']){
      const inputs=Object.fromEntries(['on','off'].map(condition=>[condition,{...c.prepared,pool:c.pool,metadata,persona,options:{...c.prepared.options,plan_few_shot:condition==='on'}}]));
      const requests=Object.fromEntries(await Promise.all(['on','off'].map(async condition=>[condition,await ai.buildPlanRequest(inputs[condition],config)])));
      const audit=auditFewShotPair(requests.on,requests.off);
      await save(`${c.id}.${persona}.r${repeat}.audit.json`,{student_id:c.id,persona,repeat,pool_hash:c.entry.pool_hash,...audit});
      for(const condition of conditionOrder(c.id,persona,repeat))jobs.push({name:`${c.id}.${persona}.${condition}.r${repeat}`,request:requests[condition],input:inputs[condition],metadata:{student_id:c.id,stage:'plan',persona,condition,repeat,pool_hash:c.entry.pool_hash,common_input_hash:audit.common_input_hash}});
    }
  }
  await Promise.all(jobs.map(job=>call(job.name,job.request,'planPath',job.input,job.metadata)));
  for(const c of cases.filter(c=>c.pool)){const rows=manifest.calls.filter(r=>r.student_id===c.id&&r.stage==='plan');c.entry.status=rows.every(r=>r.status==='completed')?'completed':'completed_with_errors';}
  manifest.status=manifest.calls.every(r=>r.status==='completed')?'completed':'completed_with_errors';
}else manifest.status='dry_completed';
manifest.completed_at=new Date().toISOString();
const after=await hashes(resolve(directory,'frozen'));if(fingerprint(after)!==fingerprint(frozenHashes))throw new Error('실행 중 고정 자료가 변경됐습니다.');
await saveManifest();console.log(`Finished: ${directory}`);
if(live&&manifest.status!=='completed')process.exitCode=1;
