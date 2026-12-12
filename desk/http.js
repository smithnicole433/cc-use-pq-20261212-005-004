import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join,extname} from 'node:path';
import {assertRule,Denied} from '../survey/catalog.js';
import {timeline} from './proof.js';

const format={'.html':'text/html','.css':'text/css','.js':'text/javascript'};
function send(res,status,type,body,headers={}) {
  res.writeHead(status,{'content-type':type+'; charset=utf-8','cache-control':'no-store',...headers});
  res.end(body);
}
const json=(res,status,data)=>send(res,status,'application/json',JSON.stringify(data));

async function payload(req) {
  assertRule(req.headers['content-type']?.split(';')[0]==='application/json','media','请使用 JSON 提交',415);
  const parts=[];
  let size=0;
  for await(const part of req) {
    size+=part.length;
    if(size<=8192) parts.push(part);
  }
  assertRule(size<=8192,'size','办理内容太长',413);
  let value;
  try {value=JSON.parse(Buffer.concat(parts));}
  catch {throw new Denied('json','不能解析提交内容',400);}
  assertRule(value&&typeof value==='object'&&!Array.isArray(value),'json','请提交单个办理对象',400);
  return value;
}

function read(model,url) {
  const path=url.pathname;
  if(path==='/api/homes') return model.rooms();
  if(path==='/api/crews/brief') return model.workloadBrief(url.searchParams.get('day'));
  if(path==='/api/crews') return model.workload(url.searchParams.get('day'));
  const home=path.match(/^\/api\/home\/([a-z]+)\/(survey|pricing|roster|history|proof|progress)$/);
  assertRule(home,'route','找不到该查询入口',404);
  if(home[2]==='history') return timeline(model.history(home[1]));
  return model[home[2]](home[1]);
}

async function asset(path,folder,res) {
  const file=path==='/'?'index.html':path.slice(1);
  assertRule(/^(?:chunks\/)?[\w-]+\.(?:html|css|js)$/.test(file),'asset','没有此资源',404);
  let contents;
  try {contents=await readFile(join(folder,file));}
  catch(error) {
    if(error.code==='ENOENT') throw new Denied('asset','没有此资源',404);
    throw error;
  }
  send(res,200,format[extname(file)],contents,{
    'cache-control':file.startsWith('chunks/')?'public,max-age=31536000,immutable':'no-cache',
    'content-length':contents.length,
  });
}

export function app(model,folder) {
  return createServer(async(req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    try {
      const url=new URL(req.url,'http://localhost');
      const path=url.pathname;
      if(req.method==='POST') {
        const route=path.match(/^\/api\/home\/([a-z]+)\/(preview|variants|actions\/(survey|quote|schedule|move|cancel|visit))$/);
        assertRule(route,'route','没有这个办理入口',404);
        const input=await payload(req);
        if(route[2]==='preview') return json(res,200,model.preview(route[1],input));
        if(route[2]==='variants') return json(res,200,model.variants(route[1],input));
        const result=model.operate(route[1],route[3],req.headers['x-operation'],input);
        return json(res,result.reused?200:201,result);
      }
      assertRule(req.method==='GET','method','此入口仅用于查询',405);
      const file=path.match(/^\/api\/home\/([a-z]+)\/proof\.txt$/);
      if(file) return send(res,200,'text/plain',model.printable(file[1]),{
        'content-disposition':'attachment; filename="installation-'+file[1]+'.txt"',
      });
      const tasks=path.match(/^\/api\/home\/([a-z]+)\/progress\.txt$/);
      if(tasks) return send(res,200,'text/plain',model.progressText(tasks[1]),{
        'content-disposition':'attachment; filename="handoff-'+tasks[1]+'.txt"',
      });
      if(path.startsWith('/api/')) return json(res,200,read(model,url));
      return await asset(path,folder,res);
    } catch(error) {
      if(error instanceof Denied) return json(res,error.status,{code:error.code,message:error.message,facts:error.facts});
      console.error(error);
      json(res,500,{code:'internal',message:'工作台暂不可用'});
    }
  });
}
