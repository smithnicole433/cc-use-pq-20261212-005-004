import {resolve} from 'node:path';
import {desk} from './orders.js';
import {app} from './http.js';

const variant=process.env.RETROFIT_BUILD??'split';
if(!['split','single'].includes(variant)) throw new Error('请指定构建');
const model=desk(process.env.RETROFIT_DB??'installation.sqlite');
const service=app(model,resolve('dist',variant));
service.listen(Number(process.env.PORT??8080),'127.0.0.1',()=>{
  console.log('家电换装勘查台 http://127.0.0.1:'+service.address().port);
});
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>service.close(()=>model.close()));
