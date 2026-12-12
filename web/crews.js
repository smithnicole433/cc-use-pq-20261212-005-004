import {query} from './api.js';
import {bar,button,card,h,list,p} from './dom.js';

export function show(host,signal) {
  let active;
  const result=card();
  async function load(day) {
    active?.abort();
    active=new AbortController();
    const scope=AbortSignal.any([signal,active.signal]);
    result.textContent='正在读取工队占用…';
    try {
      const data=await query('crews?'+new URLSearchParams({day}),{signal:scope});
      if(scope.aborted) return;
      const crews=data.map(row=>card(h(4,row.title),row.entries.length?list(row.entries.map(item=>[
        h(4,item.time+' · '+item.label),p(item.order+' · '+(item.completed?'已办结':'待办理')),
      ])):p('当天没有已确认任务。')));
      const brief=card();
      const open=button('查看交班汇总',async()=>{
        try {
          const summary=await query('crews/brief?'+new URLSearchParams({day}),{signal:scope});
          if(!scope.aborted) displayBrief(brief,summary);
        } catch(error) {
          if(!scope.aborted) brief.textContent=error.message;
        }
      },{'data-brief-open':day,class:'quiet'});
      result.replaceChildren(h(3,day,{'data-crew-day':day}),...crews,bar(open),brief);
    } catch(error) {
      if(!scope.aborted) result.textContent=error.message;
    }
  }
  const choices=['2026-12-14','2026-12-15','2026-12-16'];
  host.replaceChildren(h(2,'工队日台',{'data-crew-board':true}),
    bar(...choices.map(day=>button(day,()=>load(day),{'data-crew-date':day,class:'quiet'}))),result);
}

export function displayBrief(host,data) {
  const rows=data.crews.filter(row=>row.booked>0).map(row=>[
    h(4,row.title),
    p('已办 '+row.complete+' · 待办 '+row.pending+' · 合计 '+row.booked),
    p('最早 '+row.from+' · 最晚 '+row.until),
  ]);
  const summary=p('服务 '+data.households+' 户 · 已办 '+data.complete+' / '+data.booked+' 个任务');
  host.replaceChildren(h(3,'工队交班汇总',{'data-crew-brief':data.day}),
    summary,rows.length?list(rows):p('这个日期暂无工队预约。'));
}
