import {createProvider} from './index.mjs';
let text='';for await(const c of process.stdin)text+=c;
const {operation,input}=JSON.parse(text);
if(!['selectCourses','planPath','explainSemester','chat'].includes(operation))throw new Error('알 수 없는 AI 작업');
process.stdout.write(JSON.stringify(await createProvider()[operation](input))+'\n');
