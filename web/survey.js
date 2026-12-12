import {bar,button,card,el,field,form,h,list,p,select} from './dom.js';

function notes(data) {
  const rooms=data.home.rooms.map(row=>[
    h(4,row.title),p('安装位 '+row.width+' × '+row.depth+' mm'),
    p('接口 '+row.sockets.join('、')+' · 回路 '+row.circuit),
  ]);
  return card(h(3,'现场条件'),p('入户门宽 '+data.home.door+' mm · 转角净深 '+data.home.turn+' mm'),
    list(rooms));
}

export async function render(host,id,nav) {
  const data=await nav.request('survey');
  if(nav.signal.aborted) return;
  const built=[];
  const preview=card();
  const label=h(2,data.home.title+' · 上门勘查',{'data-survey':id,'data-revision':data.revision});
  const available=['draft','surveyed','quoted','cancelled'].includes(data.state);
  for(const room of data.home.rooms) {
    for(const category of room.categories) {
      const choices=data.home.goods.filter(item=>item.category===category);
      const control=select(room.id+'-'+category,[{id:'',title:'不更换'},...choices]);
      control.value=data.plan?.rows.find(row=>row.id===control.name)?.device??'';
      built.push({room,category,control,caption:field(room.title+' · '+
        ({fridge:'冷藏',cooker:'烹饪',washer:'洗衣',dryer:'干衣'})[category],control)});
    }
  }
  const recycle=data.home.old.map(row=>{
    const input=el('input',{type:'checkbox',name:row.id,checked:data.plan?.recycling.some(selected=>selected.id===row.id)});
    return {input,caption:field('回收 '+row.title,input)};
  });
  const input=()=>({
    items:built.filter(({control})=>control.value).map(({control,room})=>({room:room.id,device:control.value})),
    recycling:recycle.filter(({input})=>input.checked).map(({input})=>input.name),
  });
  let running;
  async function check() {
    running?.abort();
    running=new AbortController();
    const signal=AbortSignal.any([nav.signal,running.signal]);
    preview.textContent='正在核对勘查…';
    try {
      const payload=input();
      const [report,feature]=await Promise.all([nav.preview('preview',payload,signal),import('./inspection.js')]);
      if(!signal.aborted) feature.renderInspection(preview,report);
    } catch(error) {
      if(!signal.aborted) preview.textContent=error.message;
    }
  }
  async function compare() {
    running?.abort();
    running=new AbortController();
    const signal=AbortSignal.any([nav.signal,running.signal]);
    preview.textContent='正在比较单台替换…';
    try {
      const [report,feature]=await Promise.all([nav.preview('variants',input(),signal),import('./proposals.js')]);
      if(signal.aborted) return;
      feature.renderProposals(preview,report,(field,device)=>{
        built.find(row=>row.control.name===field).control.value=device;
        check();
      });
    } catch(error) {
      if(!signal.aborted) preview.textContent=error.message;
    }
  }
  const edit=form(()=>nav.submit('survey',{...input(),revision:data.revision}),'保存勘查','data-save',
    ...built.map(row=>row.caption),...recycle.map(row=>row.caption),
    bar(button('预估适配',check,{'data-preview-open':true,class:'quiet'}),
      button('比较替换设备',compare,{'data-variants-open':true,class:'quiet'})));
  edit.addEventListener('input',()=>{
    running?.abort();
    preview.replaceChildren();
  });
  const summary=data.plan?card(h(3,'已保存勘查'),p(data.plan.ready?'适配已通过':'勘查有待核对事项',
    {'data-fit':String(data.plan.ready)})):
    p('还没有保存勘查。');
  host.replaceChildren(label,notes(data),summary,...(available?[edit,preview]:[]));
}
