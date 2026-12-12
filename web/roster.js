import {bar,button,card,field,form,h,list,p,select} from './dom.js';

function timeline(data,nav) {
  const {visits,revision}=data;
  const complete=new Set(visits.steps.filter(row=>row.completed).map(row=>row.id));
  const tasks=visits.steps.map(row=>{
    const ahead=row.after.filter(id=>!complete.has(id));
    const enabled=!row.completed&&!ahead.length;
    return [
      h(4,row.verb),p(row.section+' · '+row.time+' · '+row.crewName),
      p(row.completed?'已完成':ahead.length?'等候前序任务':'尚未办理',{'data-task-status':row.id}),
      ...(row.completed?[]:[bar(button('完成此任务',()=>nav.submit('visit',{id:row.id,revision}),
        {'data-visit':row.id,disabled:!enabled}))]),
    ];
  });
  return card(h(3,'上门 '+visits.day,{'data-day':visits.day}),list(tasks));
}

function quota(data) {
  if(!data.capacity?.segments.length) return null;
  const rows=data.capacity.segments.map(row=>{
    const state=row.shortfall
      ? p('额度被占：还需 '+row.shortfall+' W',{'data-quota-shortfall':row.shortfall,class:'error'})
      : p('剩余 '+row.remaining+' W',{'data-quota-remaining':row.remaining});
    const others=row.others??[];
    const holders=others.length
      ?[h(4,'已承诺住户'),list(others.map(holder=>
        [p(holder.title+' · '+holder.power+' W · 已排 '+(holder.day??'—'),
          {'data-quota-holder':holder.home})]))]
      :[];
    return [h(4,row.title),
      p('楼栋额度 '+row.rating+' W · 已承诺 '+row.committed+' W · 可用 '+row.available+' W',
        {'data-quota-available':row.available}),
      p('本户需 '+row.required+' W'+(row.own?'（含本户既有 '+row.own+' W）':'')),
      state,...holders];
  });
  return card(h(3,'楼栋共享回路',{'data-quota':data.capacity.building}),
    p('同一栋楼的住户共用这段回路的额度；确认后新负荷计入已承诺。'),
    list(rows));
}

export async function render(host,id,nav) {
  const data=await nav.request('roster');
  if(nav.signal.aborted) return;
  const moving=data.state==='scheduled';
  const canChoose=moving||data.state==='quoted';
  const options=data.choices.map(row=>({id:row.day,title:row.day+(row.ready?'':' · 无完整窗口')}));
  const unavailable=data.choices.filter(item=>!item.ready);
  const explanations=unavailable.map(item=>{
    const hint=item.missing?.split('-').at(-1);
    const reasons={test:'缺少验收时段',setup:'缺少对应安装时段',remove:'缺少旧机回收时段'};
    return [h(4,item.day),p(reasons[hint]??'缺少完整上门窗口')];
  });
  const picker=select('day',options);
  if(data.visits) picker.value=data.visits.day;
  const formNode=form(fields=>nav.submit(moving?'move':'schedule',{day:fields.day,revision:data.revision}),
    moving?'确认改期':'确认上门日期','data-schedule',
    field('选择上门日期',picker));
  const progress=card();
  async function details() {
    progress.textContent='正在打开交接内容…';
    try {
      const [record,module]=await Promise.all([nav.request('progress'),import('./progress.js')]);
      if(!nav.signal.aborted) module.showProgress(progress,record);
    } catch(error) {
      if(!nav.signal.aborted) progress.textContent=error.message;
    }
  }
  const seat=quota(data);
  host.replaceChildren(h(2,'上门编排',{'data-roster':id,'data-revision':data.revision}),
    ...(seat?[seat]:[]),
    ...(data.visits?[timeline(data,nav),
      bar(button('按房间查看交接',details,{'data-progress-open':true,class:'quiet'})),progress]:[]),
    ...(canChoose?[formNode]:[]),
    ...(canChoose&&explanations.length?[card(h(3,'不可预约日期'),list(explanations))]:[]),
    ...(moving?[bar(button('取消这次上门',()=>nav.submit('cancel',{revision:data.revision},'survey'),
      {'data-cancel':true,class:'quiet'}))]:[]));
}
