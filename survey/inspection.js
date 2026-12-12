import {assertRule,goods,home,item,roomFor} from './catalog.js';

function fit(place,room,device) {
  const issues=[];
  if(!room.categories.includes(device.category)) issues.push('房间用途不同');
  if(device.width>place.door) issues.push('入户门尺寸不足');
  if(device.depth>place.turn) issues.push('转角净深不足');
  if(device.width>room.width||device.depth>room.depth) issues.push('安装位置宽深不足');
  if(!room.sockets.includes(device.socket)) issues.push('接头规格不支持');
  if(device.water&&!room.water.includes(device.water)) issues.push('给排水条件不支持');
  return issues;
}

export function inspection(id,input,oldIds=[]) {
  const place=home(id);
  assertRule(Array.isArray(input)&&input.length>=1&&input.length<=6,'items','请选择一至六台设备',422);
  assertRule(Array.isArray(oldIds)&&new Set(oldIds).size===oldIds.length,'recycle','回收清单无效',422);
  const occupied=new Set();
  const circuitTotals=Object.fromEntries(Object.keys(place.circuits).map(id=>[id,0]));
  const rows=input.map(row=>{
    assertRule(row&&typeof row==='object','items','设备条目无效',422);
    const room=roomFor(place,row.room);
    const device=item(row.device);
    const key=room.id+'-'+device.category;
    assertRule(!occupied.has(key),'duplicate','同一房间不能重复配置同类设备',422);
    occupied.add(key);
    const issues=fit(place,room,device);
    circuitTotals[room.circuit]+=device.power;
    return {
      id:key,room:room.id,roomTitle:room.title,device:device.id,title:device.title,
      circuit:room.circuit,power:device.power,issues,
      alternatives:goods.filter(row=>row.id!==device.id&&row.category===device.category)
        .map(candidate=>({id:candidate.id,title:candidate.title,issues:fit(place,room,candidate)})),
    };
  });
  const circuits=Object.entries(circuitTotals).map(([id,power])=>({
    id,power,rating:place.circuits[id],
    available:Math.max(0,place.circuits[id]-power),
    overload:Math.max(0,power-place.circuits[id]),
  }));
  const recycling=oldIds.map(id=>{
    const old=place.old.find(row=>row.id===id);
    assertRule(old,'recycle','找不到所选旧机',422);
    const replacement=rows.find(row=>row.room===old.room&&item(row.device).category===old.category);
    assertRule(replacement,'recycle','所选旧件需要有同房间同类别的替换设备',422);
    return {id,title:old.title,credit:old.credit,replacement:replacement.id,room:old.room};
  });
  return {home:id,rows,circuits,recycling,ready:rows.every(row=>!row.issues.length)&&circuits.every(row=>!row.overload)};
}
