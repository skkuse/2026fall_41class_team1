import {readFile} from 'node:fs/promises';
export async function buildRequest(stage,schema,input,{fewShot=false,budget=5000,model='gpt-6.1-terra',effort='high'}={}){
  if(stage==='plan'&&!['industry','grad'].includes(input.persona))throw new Error('계획의 persona를 확인해 주세요.');
  const file=stage==='plan'?`plan-${input.persona}`:stage;
  const prompt=await readFile(new URL(`prompts/${file}.txt`,import.meta.url),'utf8');
  const all=fewShot&&['select','plan'].includes(stage)?JSON.parse(await readFile(new URL('decision-examples.json',import.meta.url),'utf8'))[stage]:[];
  const examples=stage==='plan'?all.filter(e=>e.input.persona===input.persona):all;
  return {model,store:false,reasoning:{effort},max_output_tokens:budget,input:[{role:'system',content:prompt},...examples.flatMap(e=>[{role:'user',content:JSON.stringify(e.input)},{role:'assistant',content:JSON.stringify(e.output)}]),{role:'user',content:JSON.stringify(input)}],text:{format:{type:'json_schema',name:`senior_v3_${stage}`,strict:true,schema}}};
}
