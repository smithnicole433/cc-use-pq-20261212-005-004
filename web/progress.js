import {bar,card,el,h,list,p} from './dom.js';

const labels={done:'已完成',ready:'可开始',waiting:'等候前序'};
export function showProgress(host,data) {
  const cards=data.rooms.map(room=>{
    const entries=Object.keys(labels).flatMap(kind=>room[kind].map(task=>[
      h(4,task.label),
      p(labels[kind]+' · '+task.time+' · '+task.crew),
      ...(task.prerequisites.length?[p('先办 '+task.prerequisites.join('、'),{class:'muted'})]:[]),
    ]));
    return card(h(3,room.room),list(entries));
  });
  host.replaceChildren(h(3,'按房间交接',{'data-progress':data.id}),
    p(data.day+' · 工作版 '+data.revision),
    p('已完成 '+data.done+' / '+data.total+' 个任务'),
    el('progress',{'aria-label':'上门进度',value:data.done,max:data.total}),
    ...cards,bar(el('a',{href:'/api/home/'+data.id+'/progress.txt',download:true},'下载现场交接')));
}
