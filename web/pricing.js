import {bar,button,card,h,list,money,p} from './dom.js';

export async function render(host,id,nav) {
  const data=await nav.request('pricing');
  if(nav.signal.aborted) return;
  const estimate=data.estimate;
  const rows=estimate.rows.map(row=>[h(4,row.title),p('设备 '+money(row.product)+' · 安装 '+money(row.setup)),
    p('验收 '+money(row.activation)+' · 小计 '+money(row.total),{class:'muted'})]);
  const recycling=estimate.takeback.map(row=>[h(4,row.title),
    p('回收搬运 '+money(row.handling)+' · 旧机抵扣 '+money(row.credit))]);
  host.replaceChildren(h(2,'分项报价',{'data-pricing':id,'data-revision':data.revision}),
    p(data.quoted?'已确认价格':'待确认价格'),
    list(rows),card(h(3,'配送'),p('送货 '+money(estimate.delivery)),p('楼层搬运 '+money(estimate.floor))),
    ...(recycling.length?[card(h(3,'旧机处理'),list(recycling))]:[]),
    p('应付 '+money(estimate.total),{'data-total':estimate.total}),
    ...(!data.quoted?[bar(button('确认报价',()=>nav.submit('quote',{revision:data.revision}),
      {'data-quote':true}))]:[]));
}
