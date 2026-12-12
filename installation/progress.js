import {assertRule} from '../survey/catalog.js';

export function progress(ticket) {
  assertRule(ticket.visits,'schedule','该工单暂无上门计划');
  const assigned=ticket.visits.steps;
  const completed=new Map(assigned.filter(row=>row.completed).map(row=>[row.id,row.completed]));
  const rooms=new Map();
  for(const task of assigned) {
    const row=rooms.get(task.section)??{
      room:task.section,done:[],ready:[],waiting:[],
    };
    const barriers=task.after.filter(id=>!completed.has(id));
    const state=completed.has(task.id)?'done':barriers.length?'waiting':'ready';
    row[state].push({
      id:task.id,label:task.verb,crew:task.crewName,time:task.time,
      arranged:ticket.visits.day,
      finished:completed.get(task.id)??null,
      prerequisites:barriers.map(id=>assigned.find(item=>item.id===id).verb),
    });
    rooms.set(row.room,row);
  }
  return {
    id:ticket.id,
    revision:ticket.revision,
    state:ticket.state,
    day:ticket.visits.day,
    done:completed.size,
    total:assigned.length,
    rooms:[...rooms.values()],
  };
}

export function visitText(data) {
  const lines=['家电换装现场交接','住址 '+data.id,'计划 '+data.day,'工作版 '+data.revision,''];
  const labels={done:'已完成',ready:'可开工',waiting:'待前置'};
  for(const row of data.rooms) {
    lines.push(row.room);
    for(const [code,value] of Object.entries(labels)) {
      for(const task of row[code]) {
        lines.push([value,task.label,task.crew,task.time,
          task.finished??task.prerequisites.join('、'),
        ].join('\t'));
      }
    }
    lines.push('');
  }
  return lines.join('\n')+'\n';
}

export function dailyBrief(crews,day) {
  const results=[];
  const households=new Set();
  for(const crew of crews) {
    const complete=crew.entries.filter(row=>row.completed);
    const pending=crew.entries.filter(row=>!row.completed);
    const overnight=crew.entries.reduce((last,row)=>
      !last||row.slot>last.slot?row:last,null);
    for(const row of crew.entries) households.add(row.order);
    results.push({
      id:crew.id,
      title:crew.title,
      booked:crew.entries.length,
      complete:complete.length,
      pending:pending.length,
      from:crew.entries[0]?.time??null,
      until:overnight?.time??null,
    });
  }
  return {
    day,
    crews:results,
    households:households.size,
    booked:results.reduce((sum,row)=>sum+row.booked,0),
    complete:results.reduce((sum,row)=>sum+row.complete,0),
  };
}
