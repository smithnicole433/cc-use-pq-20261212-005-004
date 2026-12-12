import {card,h,list,p} from './dom.js';

export function renderInspection(host,data) {
  const details=data.rows.map(row=>{
    const alternatives=row.alternatives.map(item=>[
      h(4,item.title),p(item.issues.length?item.issues.join('、'):'尺寸及接口可行，仍需复核组合'),
    ]);
    return [
      h(4,row.title+' · '+row.roomTitle),
      p(row.issues.length?row.issues.join('、'):'尺寸及接口可行',{class:row.issues.length?'error':'muted'}),
      ...(alternatives.length?[list(alternatives)]:[]),
    ];
  });
  const circuits=data.circuits.map(row=>[
    h(4,row.id),
    p('合计 '+row.power+' W / '+row.rating+' W'),
    ...(row.overload?[p('超额 '+row.overload+' W',{class:'error'})]:[p('余量 '+row.available+' W')]),
  ]);
  host.replaceChildren(card(
    h(3,data.ready?'组合可以换装':'组合需要调整',{'data-preview-result':String(data.ready)}),
    h(4,'各房间'),list(details),
    h(4,'回路合计'),list(circuits),
    ...(data.recycling.length?[p('回收 '+data.recycling.map(row=>row.title).join('、'))]:[]),
  ));
}
