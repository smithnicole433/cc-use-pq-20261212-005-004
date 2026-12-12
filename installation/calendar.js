import {assertRule,home} from '../survey/catalog.js';

export const days=['2026-12-14','2026-12-15','2026-12-16'];
const crews=[
  {id:'porter',title:'搬运组',skills:['lift'],slots:[0,1,2,3]},
  {id:'pipe',title:'水路组',skills:['pipe'],slots:[1,2,3,4]},
  {id:'power',title:'电路组',skills:['electric'],slots:[1,2,3,4]},
  {id:'cross',title:'综合组',skills:['pipe','electric'],slots:[2,3,4]},
  {id:'verify',title:'验收组',skills:['verify'],slots:[2,3,4,5]},
];
const hours=['08:30','09:30','10:30','13:30','14:30','15:30'];

export function normalize(day) {
  assertRule(days.includes(day),'date','没有开放该日期',422);
  return day;
}

function occupied(work,day,except) {
  const used=new Set();
  for(const ticket of work) {
    if(ticket.id===except||ticket.visits?.day!==day||ticket.state==='cancelled') continue;
    for(const entry of ticket.visits.steps) used.add(entry.crew+'@'+entry.slot);
  }
  return used;
}

export function sequence(placeId,steps,day,work,except=null) {
  normalize(day);
  const place=home(placeId);
  const used=occupied(work,day,except);
  const assigned=new Map();
  const workrooms=new Set();
  const limit=day==='2026-12-15'?3:5;
  let furthest=0;

  function placeNext(index) {
    if(index===steps.length) return true;
    furthest=Math.max(furthest,index);
    const task=steps[index];
    const readyAfter=task.after.length?Math.max(...task.after.map(id=>assigned.get(id).slot))+1:0;
    const earliest=task.skill==='lift'&&place.floor>=7?2:0;
    for(let slot=Math.max(readyAfter,earliest);slot<=limit;slot++) {
      const roomSlot=task.section+'@'+slot;
      if(workrooms.has(roomSlot)) continue;
      for(const crew of crews) {
        const crewSlot=crew.id+'@'+slot;
        if(used.has(crewSlot)||!crew.skills.includes(task.skill)||!crew.slots.includes(slot)) continue;
        used.add(crewSlot);
        workrooms.add(roomSlot);
        assigned.set(task.id,{...task,crew:crew.id,crewName:crew.title,slot,time:hours[slot],completed:null});
        if(placeNext(index+1)) return true;
        assigned.delete(task.id);
        workrooms.delete(roomSlot);
        used.delete(crewSlot);
      }
    }
    return false;
  }
  if(!placeNext(0)) return {day,ready:false,missing:steps[furthest].id,steps:[]};
  return {day,ready:true,steps:[...assigned.values()]};
}

export function schedule(place,steps,day,work,except) {
  const plan=sequence(place,steps,day,work,except);
  assertRule(plan.ready,'no_slot','所选日期不能排全所有安装与验收任务',409,{missing:plan.missing});
  return plan;
}

export function action(current,id,at) {
  assertRule(current.state==='scheduled'||current.state==='servicing','schedule','未排程或已结单');
  const task=current.visits.steps.find(row=>row.id===id);
  assertRule(task,'task','没有这个上门任务',404);
  assertRule(!task.completed,'completed','该上门任务已办结');
  const waiting=task.after.filter(id=>!current.visits.steps.find(row=>row.id===id).completed);
  assertRule(waiting.length===0,'dependency','需先完成前序任务',409,{waiting});
  const steps=current.visits.steps.map(row=>row.id===id?{...row,completed:at}:row);
  return {...current,state:steps.every(row=>row.completed)?'completed':'servicing',
    visits:{...current.visits,steps}};
}

export function crewLoad(work,day) {
  normalize(day);
  const jobs=work.filter(row=>row.visits?.day===day&&row.state!=='cancelled');
  return crews.map(crew=>{
    const entries=jobs.flatMap(job=>job.visits.steps.filter(row=>row.crew===crew.id).map(row=>({
      order:job.id,step:row.id,label:row.verb,time:row.time,slot:row.slot,completed:row.completed,
    }))).sort((a,b)=>a.slot-b.slot);
    return {id:crew.id,title:crew.title,entries};
  });
}
