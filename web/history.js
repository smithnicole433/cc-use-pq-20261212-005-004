import {h,list,p} from './dom.js';

export async function render(host,id,nav) {
  const events=await nav.request('history');
  if(nav.signal.aborted) return;
  const rows=events.map(row=>[
    h(4,'工作版 '+row.revision+' · '+row.title),
    p(row.at,{class:'muted'}),
    p(row.task?row.description+' · '+row.task:row.description),
  ]);
  host.replaceChildren(h(2,'换装办理流水',{'data-history':id}),
    rows.length?list(rows):p('没有已保存的操作。'));
}
