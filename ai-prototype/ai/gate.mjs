let active=0;
const waiting=[];
export async function withModelSlot(fn){
  if(active>=2)await new Promise(resolve=>waiting.push(resolve));
  else active++;
  try{return await fn();}
  finally{const next=waiting.shift();if(next)next();else active--;}
}
