import {assertRule,home,item} from '../survey/catalog.js';

const charge={deliver:9000,setup:21000,steps:2800,remove:5000,launch:4500};

export function quote(plan) {
  assertRule(plan.ready,'inspection','现场勘查未通过，无法报价',409,{inspection:plan});
  const place=home(plan.home);
  const rows=plan.rows.map(row=>{
    const device=item(row.device);
    const work=charge.setup+(device.socket==='heavy'?4000:0);
    return {id:row.id,title:row.title,product:device.cost,setup:work,activation:charge.launch,
      total:device.cost+work+charge.launch};
  });
  const takeback=plan.recycling.map(row=>({...row,handling:charge.remove,net:charge.remove-row.credit}));
  const delivery=charge.deliver;
  const floor=Math.max(0,place.floor-1)*charge.steps;
  const products=rows.reduce((sum,row)=>sum+row.total,0);
  const removals=takeback.reduce((sum,row)=>sum+row.net,0);
  return {rows,takeback,delivery,floor,products,removals,total:products+removals+floor+delivery};
}

export function serviceSteps(plan) {
  const steps=[];
  for(const row of plan.rows) {
    const id=row.id;
    const removal=plan.recycling.find(old=>old.replacement===id);
    const setupAfter=[];
    if(removal) {
      steps.push({id:id+'-remove',section:row.roomTitle,verb:'回收 '+removal.title,skill:'lift',after:[]});
      setupAfter.push(id+'-remove');
    }
    steps.push({id:id+'-setup',section:row.roomTitle,verb:'安装 '+row.title,
      skill:item(row.device).water?'pipe':'electric',after:setupAfter});
    steps.push({id:id+'-test',section:row.roomTitle,verb:'验收 '+row.title,skill:'verify',after:[id+'-setup']});
  }
  return steps;
}
