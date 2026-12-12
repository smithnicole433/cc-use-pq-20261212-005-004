export class Fault extends Error {
  constructor(response,data) {
    super(data.message);
    Object.assign(this,{status:response.status,code:data.code,details:data.details});
  }
}
export async function query(path,settings) {
  const response=await fetch('/api/'+path,settings);
  const data=await response.json();
  if(!response.ok) throw new Fault(response,data);
  return data;
}
export function send(path,key,input,signal) {
  return query(path,{method:'POST',
    headers:{'content-type':'application/json','x-operation':key},
    body:JSON.stringify(input),signal,
  });
}
