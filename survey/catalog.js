export class Denied extends Error {
  constructor(code,message,status=409,facts={}) {
    super(message);
    Object.assign(this,{code,status,facts});
  }
}
export function assertRule(value,code,message,status,facts) {
  if(!value) throw new Denied(code,message,status,facts);
}

const product=(id,title,category,width,depth,power,socket,water,cost)=>{
  return {id,title,category,width,depth,power,socket,water,cost};
};
export const goods=[
  product('compact','窄体双门冰箱','fridge',620,580,260,'ground',null,285000),
  product('tall','宽体节能冰箱','fridge',740,710,300,'ground',null,380000),
  product('wash','静音滚筒洗衣机','washer',598,635,1700,'ground','cold',249000),
  product('shortwash','短身洗衣机','washer',570,528,1450,'ground','cold',219000),
  product('heat','热泵干衣机','dryer',602,620,1250,'ground','drain',299000),
  product('stove','嵌入式电灶','cooker',595,550,3100,'heavy',null,234000),
  product('table','台式双口电灶','cooker',560,510,1850,'ground',null,148000),
];

const room=(id,title,categories,width,depth,sockets,water,circuit)=>{
  return {id,title,categories,width,depth,sockets,water,circuit};
};
// 楼栋给共享回路核定的总额度。同一栋楼的多户接入同一段回路，共用一份额度。
const segment=(id,title,rating)=>({id,title,rating});
const buildingSegments={
  '荷花里':[segment('riser','楼栋共享回路',5000)],
};
export const homes=[
  {id:'lotus',title:'荷花里二室',building:'荷花里',floor:4,door:770,turn:710,
    circuits:{base:3400,kitchen:3800},
    routes:{base:'riser',kitchen:'riser'},
    rooms:[
      room('kitchen','厨房',['fridge','cooker'],790,720,['ground','heavy'],[], 'kitchen'),
      room('laundry','生活阳台',['washer','dryer'],650,680,['ground'],['cold','drain'],'base'),
      room('utility','家务间',['washer','dryer'],625,660,['ground'],['cold','drain'],'base'),
    ],
    old:[{id:'lotus-w',title:'旧洗衣机',category:'washer',room:'laundry',credit:8500},
         {id:'lotus-f',title:'旧冰箱',category:'fridge',room:'kitchen',credit:12000}]},
  {id:'pine',title:'荷花里高层小户',building:'荷花里',floor:8,door:685,turn:575,
    circuits:{base:2200,kitchen:2400},
    routes:{base:'riser',kitchen:'riser'},
    rooms:[
      room('kitchen','厨房',['fridge','cooker'],675,590,['ground'],[],'kitchen'),
      room('laundry','洗衣角',['washer','dryer'],590,580,['ground'],['cold'],'base'),
    ],
    old:[{id:'pine-c',title:'旧电灶',category:'cooker',room:'kitchen',credit:7500}]},
  {id:'embankment',title:'河堤家属院',building:'河堤家属院',floor:2,door:700,turn:695,
    circuits:{base:2000,kitchen:3200},routes:{},
    rooms:[
      room('laundry','生活阳台',['washer','dryer'],685,710,['ground'],['cold','drain'],'base'),
      room('kitchen','厨房',['fridge','cooker'],690,720,['ground','heavy'],[],'kitchen'),
    ],
    old:[{id:'bank-f',title:'旧冰箱',category:'fridge',room:'kitchen',credit:9500}]},
];
export function segmentsFor(place) {
  return buildingSegments[place.building]??[];
}


export function home(id) {
  const row=homes.find(item=>item.id===id);
  assertRule(row,'home','找不到该住址',404);
  return row;
}
export function item(id) {
  const row=goods.find(item=>item.id===id);
  assertRule(row,'product','找不到所选设备',404);
  return row;
}
export function roomFor(place,id) {
  const row=place.rooms.find(item=>item.id===id);
  assertRule(row,'room','该住址没有所选房间',422);
  return row;
}

export function listing() {
  return homes.map(({id,title,building,floor})=>({id,title,building,floor}));
}

export function details(id) {
  const place=home(id);
  return {...place,goods:goods.map(({id,title,category})=>({id,title,category}))};
}
