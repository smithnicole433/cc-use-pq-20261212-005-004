import {home} from '../survey/catalog.js';
import {allocation} from '../installation/capacity.js';

export function certificate(work,at) {
  return {
    id:work.id,home:home(work.id).title,revision:work.revision,
    signed:at,day:work.visits.day,amount:work.quote.total,
    quotation:work.quote,
    capacity:work.visits.allocations??allocation(work.plan),
    rows:work.plan.rows.map(({device,title,roomTitle})=>({device,title,roomTitle})),
    recycled:work.plan.recycling.map(item=>item.title),
    work:work.visits.steps.map(row=>({
      title:row.verb,room:row.section,crew:row.crewName,time:row.time,finished:row.completed,
    })),
  };
}

export function printable(record) {
  const headings=[
    '家电换装成果单',record.home,'工作版 '+record.revision,
    '上门日期 '+record.day,'签发 '+record.signed,
    '应付（分） '+record.amount,'',
  ];
  const recovered=record.recycled.length?record.recycled.join('、'):'无';
  return [...headings,
    '旧机回收 '+recovered,
    ...record.rows.map(row=>row.roomTitle+' · '+row.title),
    '',
    ...record.work.map(task=>[
      task.room,task.title,task.crew,'计划 '+task.time,'已办 '+task.finished,
    ].join(' · ')),
    '',
    ...(record.capacity??[]).map(row=>'共享回路 '+row.segment+' 占用 '+row.power+' W'),
    '',
  ].join('\n');
}

export function timeline(events) {
  const words={survey:'保存勘查',quote:'确认报价',schedule:'确定上门',move:'改期',cancel:'取消',visit:'完成现场任务'};
  return events.map(row=>({
    ...row,title:words[row.operation],
    description:row.operation==='move'?row.previousDay+' → '+row.day:row.day??row.state,
  }));
}
