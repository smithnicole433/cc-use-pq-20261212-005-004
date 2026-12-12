import {Denied,home,item,segmentsFor} from '../survey/catalog.js';

// 本户拟改装设备落在楼栋共享回路上的负荷。房间自家支路经 routes 汇入楼栋回路段；
// 没有汇入楼栋回路的住址（routes 为空）不参与共享额度。
export function allocation(plan) {
  const place=home(plan.home);
  const segments=segmentsFor(place);
  if(!segments.length) return [];
  const loads=new Map();
  for(const row of plan.rows) {
    const target=place.routes?.[row.circuit];
    if(!target||!segments.some(segment=>segment.id===target)) continue;
    loads.set(target,(loads.get(target)??0)+(row.power??item(row.device).power));
  }
  return [...loads].map(([segment,power])=>({segment,power}));
}

// 工单实际承诺的份额在排期时固化，避免日后勘查改动影响既有承诺。
function snapshot(ticket) {
  return ticket.visits?.allocations??(ticket.plan?allocation(ticket.plan):[]);
}

// 仍在占用共享回路的工单，按楼栋和回路段汇总。
// 已取消的工单在取消时清空 visits，额度随之释放；已开始施工的工单继续占用，
// 所以晚到的确认无法把已经在施工的旧单挤出额度。
export function usage(work) {
  const cells=new Map();
  for(const ticket of work) {
    if(!ticket.visits||ticket.state==='cancelled') continue;
    const place=home(ticket.id);
    for(const row of snapshot(ticket)) {
      if(!row.power) continue;
      const key=place.building+'/'+row.segment;
      const cell=cells.get(key)??{segment:row.segment,total:0,holders:new Map()};
      cell.total+=row.power;
      const holder=cell.holders.get(ticket.id)??
        {home:ticket.id,title:place.title,power:0,day:ticket.visits.day};
      holder.power+=row.power;
      cell.holders.set(ticket.id,holder);
      cells.set(key,cell);
    }
  }
  return cells;
}

// 额度视图只含功率与承诺户数，不携带其它住户的报价、旧机或勘查明细。
// 本户既有的承诺单独记为 own：改期时先释放自己的旧份额，再核对新方案。
export function summary(homeId,plan,work) {
  const place=home(homeId);
  const requested=new Map();
  if(plan) {
    for(const row of allocation({...plan,home:homeId})) requested.set(row.segment,row.power);
  }
  const cells=usage(work);
  return {
    building:place.building,
    segments:segmentsFor(place).map(segment=>{
      const cell=cells.get(place.building+'/'+segment.id);
      const committed=cell?.total??0;
      const own=cell?.holders.get(homeId)?.power??0;
      const required=requested.get(segment.id)??0;
      const others=[...(cell?.holders.values()??[])].filter(row=>row.home!==homeId);
      const demand=committed-own+required;
      return {
        id:segment.id,title:segment.title,rating:segment.rating,
        committed,own,required,households:others.length,others,
        available:Math.max(0,segment.rating-committed),
        remaining:segment.rating-demand,
        shortfall:Math.max(0,demand-segment.rating),
      };
    }),
  };
}

export function assertCapacity(check) {
  const short=check.segments.find(row=>row.shortfall>0);
  if(!short) return check;
  throw new Denied('capacity',
    short.title+'额度不足：本户需 '+short.required+' W，'+
      (short.households?'另有 '+short.households+' 户已承诺 '+(short.committed-short.own)+' W，':'已承诺 '+short.committed+' W，')+
      '楼栋额度 '+short.rating+' W，还差 '+short.shortfall+' W',
    409,{building:check.building,segment:short.id,title:short.title,
      required:short.required,committed:short.committed,own:short.own,
      rating:short.rating,shortfall:short.shortfall,households:short.households,
      others:short.others});
}
