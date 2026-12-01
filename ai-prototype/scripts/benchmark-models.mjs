// End-to-end latency measurements using only the existing synthetic students.
// Run with --live for paid API calls. No credentials or HTTP headers are saved.
import {readFile,writeFile,mkdir,readdir,cp} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';

const args=process.argv.slice(2);
const value=flag=>{const i=args.indexOf(flag);if(i<0)return null;if(!args[i+1]||args[i+1].startsWith('--'))throw new Error(`Missing ${flag}`);return args[i+1];};
for(let i=0;i<args.length;i++){if(['--live','--expanded-budgets','--no-select-few-shot'].includes(args[i]))continue;if(['--model','--effort','--ids','--baseline-summary'].includes(args[i])){i++;continue;}throw new Error(`Unknown argument: ${args[i]}`);}
const filterModel=value('--model'),filterEffort=value('--effort'),filterIds=value('--ids')?.split(','),expanded=args.includes('--expanded-budgets'),fewShot=!args.includes('--no-select-few-shot');
const baselinePath=value('--baseline-summary'),baseline=baselinePath?JSON.parse(await readFile(resolve(baselinePath),'utf8')):null;
if(filterModel&&!['gpt-6.1-terra','gpt-6.1-sol'].includes(filterModel)||filterEffort&&!['high','medium'].includes(filterEffort)||filterIds?.some(id=>!['S001','S002'].includes(id)))throw new Error('Unknown benchmark setting.');
const budgets=expanded?{select:9000,plan:6000,explain:10000}:{select:4500,plan:3000,explain:6500};
const live=args.includes('--live'),root=fileURLToPath(new URL('../',import.meta.url));
if(live&&!process.env.OPENAI_API_KEY)throw new Error('OPENAI_API_KEY is required.');
const runId=`${live?'live':'dry'}-${new Date().toISOString().replace(/[:.]/g,'-')}-${randomUUID().slice(0,6)}`;
const directory=resolve(root,'output/model-benchmark',runId);
await mkdir(resolve(directory,'frozen/data'),{recursive:true});
await cp(resolve(root,'ai'),resolve(directory,'frozen/ai'),{recursive:true});
for(const name of ['synthetic-students-50.json','courses.json','survey.json','interest-definitions.json'])await cp(resolve(root,'data',name),resolve(directory,'frozen/data',name));
const hash=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');
async function hashes(path,prefix=''){
  const result={};for(const entry of await readdir(path,{withFileTypes:true})){const name=prefix+entry.name;if(entry.isDirectory())Object.assign(result,await hashes(resolve(path,entry.name),name+'/'));else result[name]=createHash('sha256').update(await readFile(resolve(path,entry.name))).digest('hex');}return result;
}
const read=async name=>JSON.parse(await readFile(resolve(directory,'frozen/data',name),'utf8'));
const [dataset,catalog,definition,interests]=await Promise.all(['synthetic-students-50.json','courses.json','survey.json','interest-definitions.json'].map(read));
if(dataset.records.length!==50||dataset.records.some(r=>r.synthetic!==true))throw new Error('Only the fixed synthetic cohort is allowed.');
const {createProvider,prepareStudent,buildSelectionRequest,buildPlanRequest}=await import(pathToFileURL(resolve(directory,'frozen/ai/index.mjs')).href);
const frozenHashes=await hashes(resolve(directory,'frozen'));
const order=[
  ['S001','gpt-6.1-terra','high'],['S002','gpt-6.1-sol','medium'],
  ['S001','gpt-6.1-terra','medium'],['S002','gpt-6.1-sol','high'],
  ['S001','gpt-6.1-sol','high'],['S002','gpt-6.1-terra','medium'],
  ['S001','gpt-6.1-sol','medium'],['S002','gpt-6.1-terra','high'],
].filter(([id,model,effort])=>(!filterModel||model===filterModel)&&(!filterEffort||effort===filterEffort)&&(!filterIds||filterIds.includes(id)));
const manifest={run_id:runId,live,status:'running',started_at:new Date().toISOString(),stage1_few_shot:fewShot,stage2_few_shot:false,baseline_summary:baselinePath?resolve(baselinePath):null,repeats_per_student_setting:1,expanded_budgets:expanded,concurrency:{cases:1,personas:2,explanations:2},timing_definition:'wall-clock until validated output, starting before selectCourses; includes local instrumentation; no cross-case queue',output_budgets:budgets,frozen_hashes:frozenHashes,planned_calls:order.length*7,cases:[]};
let checkpoint=Promise.resolve();
const save=(name,value)=>writeFile(resolve(directory,name),JSON.stringify(value,null,2)+'\n');
function saveManifest(){const snapshot=structuredClone(manifest);const next=checkpoint.then(()=>save('manifest.json',snapshot));checkpoint=next.catch(()=>{});return next;}
await saveManifest();console.log(`Run: ${directory}\n${order.length} end-to-end cases; up to ${manifest.planned_calls} calls. live=${live}`);
for(const [studentId,model,effort] of order){
  const record=dataset.records.find(r=>r.id===studentId),prepared=prepareStudent({record,catalog,definition,interests,fewShot,planFewShot:false});
  const name=`${studentId}.${model}.${effort}`,row={name,student_id:studentId,model,effort,status:live?'queued':'dry',input_hash:hash(prepared),calls:[],timing_ms:{},errors:[]};manifest.cases.push(row);
  const selectionRequest=await buildSelectionRequest(prepared,{model,effort,budget:budgets.select});
  if((selectionRequest.input.length-2)/2!==Number(fewShot)||!selectionRequest.text.format.strict)throw new Error('Stage 1 few-shot/schema settings differ.');
  if(baseline){
    const reference=baseline.cases.find(c=>c.student_id===studentId&&c.model===model&&c.effort===effort);
    if(!reference?.source_directory||reference.status!=='completed'||baseline.settings?.stage2_few_shot!==false)throw new Error('A completed, stage-2-fewshot-OFF baseline is required.');
    const old=JSON.parse(await readFile(resolve(reference.source_directory,name+'.select.select.request.json'),'utf8'));
    const stripExamples=request=>({...request,input:[request.input[0],request.input.at(-1)]});
    if(hash(stripExamples(old))!==hash(stripExamples(selectionRequest)))throw new Error('More than the selection few-shot examples changed.');
    row.baseline_audit={source_directory:reference.source_directory,baseline_examples:(old.input.length-2)/2,current_examples:(selectionRequest.input.length-2)/2,request_without_examples_equal:true,common_request_hash:hash(stripExamples(old))};
    await save(name+'.fewshot-audit.json',row.baseline_audit);
  }
  await save(name+'.input.json',{record,prepared});await save(name+'.select-planned.request.json',selectionRequest);
  await saveManifest();if(!live)continue;
  let started;
  const elapsed=()=>Math.round(performance.now()-started);
  const ai=createProvider({model,effort,budgets,onUsage:event=>{
    const call=row.calls.findLast(c=>c.response_id===event.response_id);if(call)call.usage=event;
  },fetchImpl:async(url,options)=>{
    const request=JSON.parse(options.body),payload=JSON.parse(request.input.at(-1).content),stage=request.text.format.name.replace('senior_v3_','');
    const suffix=stage==='plan'?payload.persona:stage==='explain'?payload.semester:'select';
    const callName=`${name}.${stage}.${suffix}`,call={name:callName,stage,persona:payload.persona||null,semester:payload.semester||null,requested_model:request.model,effort:request.reasoning.effort,output_budget:request.max_output_tokens,few_shot_count:(request.input.length-2)/2,status:'running',request_hash:hash(request),started_at:new Date().toISOString()};row.calls.push(call);
    if(call.few_shot_count!==(stage==='select'?Number(fewShot):0))throw new Error('Unexpected few-shot setting.');
    await save(callName+'.request.json',request);await saveManifest();
    const networkStart=performance.now();
    try{
      const response=await fetch(url,options),body=await response.json();
      call.network_ms=Math.round(performance.now()-networkStart);call.response_id=body.id;call.returned_model=body.model;call.http_status=response.status;call.response_status=body.status;call.status=response.ok&&body.status==='completed'?'received':'failed';
      await save(callName+'.response.json',body);return {ok:response.ok,status:response.status,json:async()=>body};
    }catch(error){call.status='failed';call.network_ms=Math.round(performance.now()-networkStart);call.error=error.message;throw error;}
    finally{call.completed_at=new Date().toISOString();await saveManifest();console.log(`${callName}: ${call.status} ${(call.network_ms/1000).toFixed(2)}s`);}
  }});
  const output={student_id:studentId,model,effort,student:record,pool:null,paths:{},details:{}};
  row.status='running';row.started_at=new Date().toISOString();started=performance.now();
  try{
    output.pool=await ai.selectCourses(prepared);row.timing_ms.stage1_ready=elapsed();
    row.stage1_count=output.pool.courses.length;await save(name+'.selection.json',output.pool);await saveManifest();
    console.log(`${name}: stage1 ready ${(row.timing_ms.stage1_ready/1000).toFixed(2)}s (${row.stage1_count} courses)`);
    const metadata=output.pool.courses.map(p=>catalog.courses.find(c=>c.course_id===p.course_id));
    const planInputs=['industry','grad'].map(persona=>({...prepared,pool:output.pool,metadata,persona}));
    const planRequests=await Promise.all(planInputs.map(input=>buildPlanRequest(input,{model,effort,budget:budgets.plan})));
    const common=req=>{const {persona,goal,...rest}=JSON.parse(req.input.at(-1).content);return rest;};
    if(hash(common(planRequests[0]))!==hash(common(planRequests[1])))throw new Error('Persona inputs do not share the same data.');
    row.pool_hash=hash(output.pool);row.shared_plan_input_hash=hash(common(planRequests[0]));
    const planStart=elapsed();
    await Promise.all(planInputs.map(async input=>{
      try{const path=await ai.planPath(input);output.paths[input.persona]=path;row.timing_ms[input.persona+'_plan_ready']=elapsed();await save(name+'.'+input.persona+'.json',path);}
      catch(error){row.errors.push({stage:'plan',persona:input.persona,message:error.message});}
    }));
    if(Object.keys(output.paths).length!==2)throw new Error('Both persona plans are required for explanations.');
    row.timing_ms.plans_ready=elapsed();row.timing_ms.plan_phase=row.timing_ms.plans_ready-planStart;
    console.log(`${name}: plans ready ${(row.timing_ms.plans_ready/1000).toFixed(2)}s`);await saveManifest();
    const detailStart=elapsed();let next=0;
    await Promise.all(Array.from({length:Math.min(2,prepared.semesters.length)},async()=>{
      while(next<prepared.semesters.length){const semester=prepared.semesters[next++];
        try{
          const detail=await ai.explainSemester({...prepared,pool:output.pool,paths:output.paths,metadata,semester});
          output.details[semester]=detail;row.timing_ms['detail_'+semester+'_ready']=elapsed();
          row.timing_ms.first_detail_ready??=elapsed();await save(name+'.explain-'+semester+'.json',detail);
        }catch(error){row.errors.push({stage:'explain',semester,message:error.message});}
      }
    }));
    row.timing_ms.explanation_phase=elapsed()-detailStart;
    row.status=Object.keys(output.details).length===prepared.semesters.length?'completed':'partial';
    if(row.status==='completed')row.timing_ms.all_ready=elapsed();
  }catch(error){row.errors.push({stage:output.pool?'pipeline':'select',message:error.message});row.status=Object.keys(output.paths).length?'partial':'failed';}
  finally{
    row.timing_ms.run_duration=elapsed();row.completed_at=new Date().toISOString();
    row.plan_counts=Object.fromEntries(Object.entries(output.paths).map(([p,path])=>[p,path.semesters.reduce((n,s)=>n+s.course_ids.length,0)]));
    await save(name+'.result.json',{...output,timing_ms:row.timing_ms,status:row.status,errors:row.errors});await saveManifest();
    console.log(`${name}: ${row.status}, total ${(row.timing_ms.run_duration/1000).toFixed(2)}s`);
  }
}
manifest.status=manifest.cases.every(c=>c.status===(live?'completed':'dry'))?'completed':'completed_with_errors';
manifest.completed_at=new Date().toISOString();
if(hash(await hashes(resolve(directory,'frozen')))!==hash(frozenHashes))throw new Error('Frozen code/data changed during benchmark.');
await saveManifest();console.log(`Finished: ${directory}`);
if(manifest.status!=='completed')process.exitCode=1;
