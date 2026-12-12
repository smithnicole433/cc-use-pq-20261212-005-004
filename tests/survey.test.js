import {test} from 'node:test';
import assert from 'node:assert/strict';
import {details,home,item,listing,roomFor} from '../survey/catalog.js';
import {inspection} from '../survey/inspection.js';
import {choices} from '../survey/choice.js';
import {quote,serviceSteps} from '../quote/breakdown.js';
import {action,crewLoad,days,schedule,sequence} from '../installation/calendar.js';

export function fail(code,fn) {
  assert.throws(fn,error=>{
    assert.equal(error.code,code);
    return true;
  });
}
const table={room:'kitchen',device:'table'};
const cold={room:'kitchen',device:'compact'};
const wash={room:'laundry',device:'wash'};
const dryer={room:'laundry',device:'heat'};
const small={room:'laundry',device:'shortwash'};
const at='2026-12-16T01:00:00Z';

test('directory lists household identifiers rather than room and product payloads',()=>{
  const rooms=listing();
  assert.deepEqual(rooms.map(row=>row.id),['lotus','pine','embankment']);
  for(const row of rooms) {
    assert.deepEqual(Object.keys(row),['id','title','building','floor']);
    assert.equal(details(row.id).title,row.title);
    assert.equal(details(row.id).floor,row.floor);
    assert.ok(details(row.id).rooms.length>=2);
    assert.ok(details(row.id).goods.length>=7);
  }
  fail('home',()=>home('no'));
  fail('product',()=>item('no'));
  fail('room',()=>roomFor(home('pine'),'utility'));
});

test('separate physical constraints report measurements, electrical interfaces and water',()=>{
  const broken=[
    {room:'kitchen',device:'tall'},
    {room:'kitchen',device:'stove'},
    dryer,
  ];
  const info=inspection('pine',broken);
  assert.equal(info.ready,false);
  assert.ok(info.rows[0].issues.includes('入户门尺寸不足'));
  assert.ok(info.rows[0].issues.includes('转角净深不足'));
  assert.ok(info.rows[0].issues.includes('安装位置宽深不足'));
  assert.deepEqual(info.rows[1].issues,['接头规格不支持']);
  assert.ok(info.rows[2].issues.includes('给排水条件不支持'));
  assert.equal(info.circuits.find(row=>row.id==='kitchen').overload,1000);
  fail('inspection',()=>quote(info));
});

test('two compliant products can exceed the same assigned branch collectively',()=>{
  const a=inspection('embankment',[wash]);
  const b=inspection('embankment',[dryer]);
  assert.equal(a.ready,true);
  assert.equal(b.ready,true);
  const together=inspection('embankment',[wash,dryer]);
  assert.equal(together.ready,false);
  assert.ok(together.rows.every(row=>row.issues.length===0));
  assert.deepEqual(together.circuits.find(row=>row.id==='base'),{
    id:'base',power:2950,rating:2000,available:0,overload:950,
  });
  const replaced=choices(together);
  assert.equal(replaced.suitable.length,0);
  assert.ok(replaced.unresolved.some(row=>row.issues.includes('base 回路仍超 700 W')));
});

test('alternative products include whole-combination conflicts, even on an unrelated branch',()=>{
  const oversized=inspection('embankment',[{...cold,device:'tall'},wash,dryer]);
  const proposals=choices(oversized);
  const replacement=proposals.unresolved.find(row=>row.device==='compact');
  assert.equal(replacement.replaces,'kitchen-fridge');
  assert.equal(replacement.priceChange,-95000);
  assert.equal(replacement.branch,260);
  assert.deepEqual(replacement.issues,['base 回路仍超 950 W']);
  const reduced=choices(inspection('embankment',[{...cold,device:'tall'},wash]));
  assert.equal(reduced.suitable.find(row=>row.device==='compact').branch,260);
  assert.equal(reduced.suitable.find(row=>row.device==='compact').total,1960);
  assert.equal(reduced.baseline,629000);
});

test('same product model can be fitted in two distinct rooms only while branch permits',()=>{
  const works=inspection('lotus',[wash,{...wash,room:'utility'}]);
  assert.equal(works.ready,true);
  assert.equal(works.circuits[0].power,3400);
  assert.equal(works.circuits[0].available,0);
  assert.equal(new Set(works.rows.map(row=>row.id)).size,2);
  const withDryer=inspection('lotus',[wash,{...wash,room:'utility'},dryer]);
  assert.equal(withDryer.ready,false);
  assert.equal(withDryer.circuits[0].overload,1250);
  fail('duplicate',()=>inspection('lotus',[wash,small]));
  fail('items',()=>inspection('lotus',[]));
  fail('items',()=>inspection('lotus',Array(7).fill(wash)));
  fail('items',()=>inspection('lotus',[null]));
});

test('a proposed takeback must have a compatible replacement in the same room',()=>{
  const valid=inspection('lotus',[wash,cold],['lotus-w','lotus-f']);
  assert.equal(valid.recycling.length,2);
  assert.equal(valid.recycling[0].replacement,'laundry-washer');
  assert.equal(valid.recycling[0].credit,8500);
  fail('recycle',()=>inspection('lotus',[wash],['lotus-f']));
  fail('recycle',()=>inspection('lotus',[{...wash,room:'utility'}],['lotus-w']));
  fail('recycle',()=>inspection('lotus',[wash],['pine-c']));
  fail('recycle',()=>inspection('lotus',[wash],['lotus-w','lotus-w']));
  fail('recycle',()=>inspection('lotus',[wash],null));
});

test('pricing separates equipment, setup, activation, handling and takeback credit',()=>{
  const withReturn=quote(inspection('pine',[table],['pine-c']));
  assert.equal(withReturn.rows[0].title,'台式双口电灶');
  assert.equal(withReturn.rows[0].product,148000);
  assert.equal(withReturn.rows[0].setup,21000);
  assert.equal(withReturn.rows[0].activation,4500);
  assert.equal(withReturn.products,173500);
  assert.equal(withReturn.delivery,9000);
  assert.equal(withReturn.floor,19600);
  assert.equal(withReturn.removals,-2500);
  assert.equal(withReturn.total,199600);
  const straight=quote(inspection('pine',[table],[]));
  assert.equal(straight.total-withReturn.total,2500);
  const heavy=quote(inspection('lotus',[{room:'kitchen',device:'stove'}]));
  assert.equal(heavy.rows[0].setup,25000);
});

test('service work depends on room, electrical or water skills and approved old item',()=>{
  const list=serviceSteps(inspection('lotus',[wash,cold],['lotus-w']));
  assert.deepEqual(list.map(row=>row.skill),['lift','pipe','verify','electric','verify']);
  assert.deepEqual(list.map(row=>row.id),[
    'laundry-washer-remove','laundry-washer-setup','laundry-washer-test','kitchen-fridge-setup','kitchen-fridge-test',
  ]);
  assert.deepEqual(list[1].after,['laundry-washer-remove']);
  assert.deepEqual(list[2].after,['laundry-washer-setup']);
  assert.deepEqual(list[3].after,[]);
  assert.deepEqual(list[4].after,['kitchen-fridge-setup']);
  assert.equal(list[0].section,'生活阳台');
  assert.equal(list[4].section,'厨房');
});

test('high-floor removal avoids early lift usage and determines full sequence feasibility',()=>{
  const steps=serviceSteps(inspection('pine',[table],['pine-c']));
  const standard=sequence('pine',steps,days[0],[]);
  assert.equal(standard.ready,true);
  assert.deepEqual(standard.steps.map(row=>row.slot),[2,3,4]);
  assert.deepEqual(standard.steps.map(row=>row.crew),['porter','power','verify']);
  const early=sequence('pine',steps,days[1],[]);
  assert.equal(early.ready,false);
  assert.equal(early.missing,'kitchen-cooker-test');
  assert.deepEqual(early.steps,[]);
  fail('no_slot',()=>schedule('pine',steps,days[1],[]));
  fail('date',()=>schedule('pine',steps,'unexpected',[]));
});

test('crew occupancy remains partitioned by dates and cancelled jobs',()=>{
  const original=serviceSteps(inspection('lotus',[wash,cold]));
  const current=schedule('lotus',original,days[0],[]);
  const occupied={id:'lotus',state:'scheduled',visits:current};
  const next=serviceSteps(inspection('pine',[small,table]));
  const same=sequence('pine',next,days[0],[occupied]);
  const another=sequence('pine',next,days[2],[occupied]);
  assert.equal(same.ready,true);
  assert.equal(another.ready,true);
  const slots=new Set(current.steps.map(row=>row.crew+'@'+row.slot));
  assert.equal(same.steps.some(row=>slots.has(row.crew+'@'+row.slot)),false);
  const uncancelled=crewLoad([occupied],days[0]);
  assert.equal(uncancelled.flatMap(row=>row.entries).length,4);
  assert.deepEqual(crewLoad([occupied],days[2]).flatMap(row=>row.entries),[]);
  assert.deepEqual(crewLoad([{...occupied,state:'cancelled'}],days[0]).flatMap(row=>row.entries),[]);
  assert.deepEqual(sequence('lotus',original,days[0],[occupied],'lotus'),current);
});

test('calendar never double books a room even when two different crews are free',()=>{
  const steps=serviceSteps(inspection('lotus',[wash,dryer]));
  const installed=schedule('lotus',steps,days[0],[]);
  const marks=installed.steps.map(row=>row.section+'@'+row.slot);
  assert.equal(marks.length,4);
  assert.equal(new Set(marks).size,marks.length);
  const byId=new Map(installed.steps.map(row=>[row.id,row.slot]));
  for(const entry of installed.steps) {
    assert.ok(entry.after.every(id=>byId.get(id)<entry.slot));
    assert.equal(entry.completed,null);
  }
});

test('visit progression distinguishes safe start, premature acceptance and completion',()=>{
  const steps=serviceSteps(inspection('pine',[table],['pine-c']));
  const visits=schedule('pine',steps,days[0],[]);
  const work={state:'scheduled',visits};
  const [remove,setup,test]=steps;
  fail('dependency',()=>action(work,setup.id,at));
  fail('dependency',()=>action(work,test.id,at));
  fail('task',()=>action(work,'missing',at));
  const started=action(work,remove.id,at);
  assert.equal(started.state,'servicing');
  assert.equal(started.visits.steps[0].completed,at);
  assert.equal(work.visits.steps[0].completed,null);
  fail('completed',()=>action(started,remove.id,at));
  const equipped=action(started,setup.id,at);
  const done=action(equipped,test.id,at);
  assert.equal(done.state,'completed');
  fail('schedule',()=>action(done,test.id,at));
  assert.ok(done.visits.steps.every(row=>row.completed===at));
});
