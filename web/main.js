import {Fault,query,send} from './api.js';
import {bar,button,card,h,p} from './dom.js';

const lobby=document.getElementById('homes');
const stage=document.getElementById('desk');
const status=document.getElementById('status');
let active;
let pending;
let busy=false;
const tabs={
  survey:{label:'上门勘查',load:()=>import('./survey.js')},
  pricing:{label:'报价明细',load:()=>import('./pricing.js')},
  roster:{label:'上门计划',load:()=>import('./roster.js')},
  history:{label:'办理流水',load:()=>import('./history.js')},
  proof:{label:'完工凭据',load:()=>import('./proof.js')},
};

function notice(text,error=false) {
  status.textContent=text;
  status.classList.toggle('error',error);
}

async function open(id,view='survey') {
  active?.abort();
  active=new AbortController();
  const {signal}=active;
  stage.hidden=false;
  const content=card(p('正在读取工作台…'));
  stage.replaceChildren(bar(...Object.entries(tabs).map(([mode,task])=>
    button(task.label,()=>open(id,mode),{'data-tab':mode,class:'quiet','aria-pressed':mode===view}))),content);
  try {
    const module=await tabs[view].load();
    if(signal.aborted) return;
    const base='home/'+id+'/';
    const request=(part,scope=signal)=>query(base+part,{signal:scope});
    const submit=(operation,data,next=view)=>{
      if(signal.aborted||pending||busy) return;
      pending={id,view,next,signal,path:base+'actions/'+operation,key:crypto.randomUUID(),data};
      return settle();
    };
    const preview=(part,input,scope)=>send(base+part,crypto.randomUUID(),input,scope);
    await module.render(content,id,{signal,request,submit,preview});
  } catch(error) {
    if(!signal.aborted) content.textContent=error.message;
  }
}

async function settle() {
  if(busy||!pending) return;
  busy=true;
  const current=pending;
  notice('正在确认…');
  try {
    const response=await send(current.path,current.key,current.data);
    pending=null;
    notice(response.reused?'已经取回原回执。':'办理完成。');
    if(!current.signal.aborted) await open(current.id,response.state==='completed'?'proof':current.next);
  } catch(error) {
    status.removeAttribute('data-capacity-hold');
    if(pending&&(!(error instanceof Fault)||error.status>=500)) {
      notice('未收到办理回执。',true);
      status.append(' ',button('确认原操作',settle));
    } else {
      pending=null;
      notice(error.message,true);
      if(error.code==='capacity') {
        notice(error.message+'。保留当前草稿，可改设备后再确认。',true);
        status.setAttribute('data-capacity-hold','');
        status.append(' ',button('改换设备',()=>open(current.id,'survey')));
      } else status.removeAttribute('data-capacity-hold');
      if(error.code==='stale') status.append(' ',button('读取当前版',()=>open(current.id,current.view)));
    }
  } finally {busy=false;}
}

query('homes').then(rows=>{
  lobby.replaceChildren(...rows.map(row=>card(h(3,row.title),p(row.building+' · '+row.floor+' 层'),
    bar(button('查看住址',()=>open(row.id),{'data-home':row.id})))));
}).catch(error=>notice(error.message,true));

document.getElementById('crew-board').addEventListener('click',async()=>{
  active?.abort();
  active=new AbortController();
  const {signal}=active;
  stage.hidden=false;
  stage.textContent='正在打开当日工队台…';
  try {
    const module=await import('./crews.js');
    if(!signal.aborted) module.show(stage,signal);
  } catch(error) {
    if(!signal.aborted) stage.textContent=error.message;
  }
});
