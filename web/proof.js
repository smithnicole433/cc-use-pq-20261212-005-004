import {bar,card,el,h,list,money,p} from './dom.js';

export async function render(host,id,nav) {
  const record=await nav.request('proof');
  if(nav.signal.aborted) return;
  const work=record.work.map(row=>[
    h(4,row.title),p(row.room+' · '+row.crew+' · 计划 '+row.time),
    p('办结 '+row.finished,{class:'muted'}),
  ]);
  const items=record.rows.map(row=>[h(4,row.title),p(row.roomTitle)]);
  host.replaceChildren(
    h(2,record.home+' · 完工凭据',{'data-proof':id}),
    p('上门 '+record.day+' · 工作版 '+record.revision),
    p('签发 '+record.signed),
    p('应付 '+money(record.amount)),
    card(h(3,'实际设备'),list(items)),
    card(h(3,'已确认作业'),list(work)),
    p('旧机回收 '+(record.recycled.join('、')||'无')),
    bar(el('a',{href:'/api/home/'+id+'/proof.txt',download:true},'下载完工凭据')),
  );
}
