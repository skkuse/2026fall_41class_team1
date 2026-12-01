import {readFile} from 'node:fs/promises';
import {prepareStudent,createProvider,buildSelectionRequest} from '../ai/index.mjs';

const args=process.argv.slice(2),live=args.includes('--live');
const idAt=args.indexOf('--id'),id=idAt<0?'S001':args[idAt+1];
for(let i=0;i<args.length;i++){if(['--live','--no-select-few-shot','--plan-few-shot'].includes(args[i]))continue;if(args[i]==='--id'){i++;continue;}throw new Error(`Unknown option: ${args[i]}`);}
const get=async name=>JSON.parse(await readFile(new URL('../data/'+name,import.meta.url),'utf8'));
const [dataset,catalog,definition,interests]=await Promise.all(['synthetic-students-50.json','courses.json','survey.json','interest-definitions.json'].map(get));
const record=dataset.records.find(r=>r.id===id);if(!record?.synthetic)throw new Error('고정 합성 학생 ID를 지정해 주세요.');
const prepared=prepareStudent({record,catalog,definition,interests,fewShot:!args.includes('--no-select-few-shot'),planFewShot:args.includes('--plan-few-shot')});
const config={model:'gpt-6.1-terra',effort:'medium'};
if(!live){process.stdout.write(JSON.stringify({live:false,student_id:id,request:await buildSelectionRequest(prepared,config)},null,2)+'\n');}
else{
  const ai=createProvider(config),pool=await ai.selectCourses(prepared);console.error('selection ready');
  const metadata=pool.courses.map(c=>catalog.courses.find(db=>db.course_id===c.course_id));
  const paths=Object.fromEntries(await Promise.all(['industry','grad'].map(async persona=>[persona,await ai.planPath({...prepared,pool,metadata,persona})])));console.error('paths ready');
  const details={};let next=0;
  await Promise.all(Array.from({length:Math.min(2,prepared.semesters.length)},async()=>{while(next<prepared.semesters.length){const semester=prepared.semesters[next++];details[semester]=await ai.explainSemester({...prepared,pool,metadata,paths,semester});console.error(`detail ready: ${semester}`);}}));
  process.stdout.write(JSON.stringify({student_id:id,config,pool,paths,details},null,2)+'\n');
}
