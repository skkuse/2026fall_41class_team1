import {readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {makeCohorts,assertCohorts} from '../ai/evaluation.mjs';
const root=new URL('../',import.meta.url),get=async name=>JSON.parse(await readFile(new URL(name,root),'utf8'));
const [dataset,examples]=await Promise.all(['data/synthetic-students-50.json','ai/decision-examples.json'].map(get));
const path=new URL('data/evaluation-split.json',root);
const datasetHash=createHash('sha256').update(await readFile(new URL('data/synthetic-students-50.json',root))).digest('hex');
let split;
try{split=await get('data/evaluation-split.json');assertCohorts(dataset,split,examples);if(split.dataset_sha256!==datasetHash)throw new Error('학생 데이터가 변경됐습니다.');console.log('Existing cohort split preserved.');}
catch(error){
  if(error.code!=='ENOENT')throw error;
  const observed=new Set();
  for(const dir of (await readdir(new URL('output/ai-lab/',root))).filter(n=>n.startsWith('live-'))){
    for(const name of await readdir(new URL(`output/ai-lab/${dir}/`,root)))if(/^S\d{3}\.selection\.json$/.test(name))observed.add(name.slice(0,4));
  }
  split=makeCohorts(dataset,examples,[...observed]);split.dataset_sha256=datasetHash;
  await writeFile(path,JSON.stringify(split,null,2)+'\n');
}
console.log(JSON.stringify({examples:split.examples,development:split.development.length,validation:split.validation,pilot:split.pilot_ids},null,2));
