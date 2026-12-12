import {home,item} from './catalog.js';

function counterfactual(rooms,selected,alternative) {
  let deviceTotal=0;
  let branch=0;
  let total=0;
  for(const row of rooms.rows) {
    const next=row.id===selected.id?alternative:row;
    deviceTotal+=item(next.device).cost;
    total+=next.power;
    if(row.circuit===selected.circuit) branch+=next.power;
  }
  return {deviceTotal,branch,total};
}

export function choices(report) {
  const place=home(report.home);
  const baseline=report.rows.reduce((sum,row)=>sum+item(row.device).cost,0);
  const inspections=report.rows.flatMap(row=>row.alternatives.map(candidate=>{
    const model=item(candidate.id);
    const analysis=counterfactual(report,row,{device:model.id,power:model.power});
    const rating=place.circuits[row.circuit];
    const excess=Math.max(0,analysis.branch-rating);
    const remaining=report.rows.filter(item=>item.id!==row.id).flatMap(item=>item.issues.map(issue=>item.title+'：'+issue));
    const otherCircuits=report.circuits.filter(circuit=>circuit.id!==row.circuit&&circuit.overload);
    return {
      replaces:row.id,
      room:row.roomTitle,
      prior:row.title,
      device:model.id,
      label:model.title,
      power:model.power,
      priceChange:analysis.deviceTotal-baseline,
      circuit:row.circuit,
      branch:analysis.branch,
      total:analysis.total,
      rating,
      issues:[...candidate.issues,...remaining,
        ...(excess?[row.circuit+' 回路仍超 '+excess+' W']:[]),
        ...otherCircuits.map(branch=>branch.id+' 回路仍超 '+branch.overload+' W'),
      ],
    };
  }));
  return {
    id:report.home,
    baseline,
    suitable:inspections.filter(row=>!row.issues.length),
    unresolved:inspections.filter(row=>row.issues.length),
  };
}
