import {bar,button,card,h,list,money,p} from './dom.js';

function price(change) {
  if(change===0) return '设备总价相同';
  const sign=change>0?'增加':'减少';
  return '设备总价'+sign+' '+money(Math.abs(change));
}

export function renderProposals(host,data,adopt) {
  const groups = [
    {rows:data.suitable,label:'这次可用'},
    {rows:data.unresolved,label:'仍需调整'},
  ];
  host.replaceChildren(h(3,'单台替换对照',{'data-replacements':data.id}),p('原设备总价 '+money(data.baseline)),
    ...groups.map(({rows,label})=>card(h(4,label),rows.length?list(rows.map(row=>[
      h(4,row.room+' · '+row.label),
      p('从 '+row.prior+' 换入'),
      p(price(row.priceChange)),
      p(row.circuit+' 回路 '+row.branch+' / '+row.rating+' W'),
      ...(row.issues.length?[p(row.issues.join('、'),{class:'error'})]:[
        bar(button('用作待核候选',()=>adopt(row.replaces,row.device),{'data-alternative':row.device})),
      ]),
    ])):p('没有此类候选。'))));
}
