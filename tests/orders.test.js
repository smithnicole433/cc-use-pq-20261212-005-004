import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {desk} from '../desk/orders.js';

const when=()=>new Date('2026-12-16T01:00:00Z');
const pine='pine';
const plan={items:[{room:'kitchen',device:'table'}],recycling:['pine-c']};
const bad={items:[{room:'kitchen',device:'tall'}],recycling:[]};
function requireError(code,fn) {
  assert.throws(fn,error=>{
    assert.equal(error.code,code);
    return true;
  });
}
function model(t,path=':memory:') {
  const work=desk(path,when);
  t.after(()=>work.close());
  return work;
}
function take(work,id=pine) {
  let sequence=0;
  return (kind,input={},key='operation-'+id+'-'+(++sequence))=>
    work.operate(id,kind,key,{revision:work.survey(id).revision,...input});
}

test('only preview is possible before a work revision and it is read-only',t=>{
  const work=model(t);
  const initial=work.survey(pine);
  assert.equal(initial.state,'draft');
  assert.equal(initial.revision,0);
  assert.equal(initial.plan,null);
  assert.equal(work.preview(pine,bad).ready,false);
  assert.equal(work.preview(pine,plan).ready,true);
  assert.equal(work.variants(pine,bad).unresolved.length,1);
  assert.deepEqual(work.survey(pine),initial);
  assert.deepEqual(work.history(pine),[]);
  requireError('unplanned',()=>work.pricing(pine));
  requireError('unquoted',()=>work.roster(pine));
  requireError('no_certificate',()=>work.proof(pine));
  requireError('schedule',()=>work.progress(pine));
});

test('saved incompatible case cannot be quoted but may be corrected',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',bad);
  assert.equal(work.survey(pine).plan.ready,false);
  requireError('inspection',()=>work.pricing(pine));
  requireError('inspection',()=>act('quote'));
  assert.equal(work.survey(pine).revision,1);
  act('survey',plan);
  assert.equal(work.pricing(pine).quoted,false);
  assert.equal(work.pricing(pine).estimate.total,199600);
  act('quote');
  assert.equal(work.pricing(pine).quoted,true);
  assert.equal(work.survey(pine).revision,3);
  assert.deepEqual(work.history(pine).map(row=>row.operation),['survey','survey','quote']);
});

test('rewriting a quoted but unscheduled survey invalidates its prior quotation',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',plan);
  act('quote');
  assert.equal(work.pricing(pine).quoted,true);
  act('survey',{...plan,recycling:[]});
  assert.equal(work.pricing(pine).quoted,false);
  assert.equal(work.pricing(pine).estimate.total,202100);
  requireError('unquoted',()=>work.roster(pine));
  requireError('schedule_state',()=>act('schedule',{day:'2026-12-14'}));
  assert.equal(work.survey(pine).revision,3);
  act('quote');
  assert.equal(work.roster(pine).choices.length,3);
});

test('failed reschedule holds the exact original visits, bill and room progress',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',plan);
  act('quote');
  act('schedule',{day:'2026-12-14'});
  const before=work.roster(pine);
  const progress=work.progress(pine);
  const quotes=work.pricing(pine);
  const crew=work.workload('2026-12-14');
  requireError('no_slot',()=>act('move',{day:'2026-12-15'}));
  assert.deepEqual(work.roster(pine),before);
  assert.deepEqual(work.progress(pine),progress);
  assert.deepEqual(work.pricing(pine),quotes);
  assert.deepEqual(work.workload('2026-12-14'),crew);
  assert.equal(work.history(pine).length,3);
});

test('successful reschedule transfers only active workload and records old day',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',plan);
  act('quote');
  act('schedule',{day:'2026-12-14'});
  assert.equal(work.workload('2026-12-14').flatMap(row=>row.entries).length,3);
  assert.equal(work.workload('2026-12-16').flatMap(row=>row.entries).length,0);
  act('move',{day:'2026-12-16'});
  assert.equal(work.workload('2026-12-14').flatMap(row=>row.entries).length,0);
  assert.equal(work.workload('2026-12-16').flatMap(row=>row.entries).length,3);
  const row=work.history(pine).at(-1);
  assert.equal(row.previousDay,'2026-12-14');
  assert.equal(row.day,'2026-12-16');
  assert.equal(work.pricing(pine).estimate.total,199600);
  requireError('locked',()=>act('survey',plan));
});

test('start of real old-machine removal forbids cancellation and preserves acceptance prerequisites',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',plan);
  act('quote');
  act('schedule',{day:'2026-12-14'});
  const [first,second,third]=work.roster(pine).visits.steps;
  requireError('dependency',()=>act('visit',{id:third.id}));
  act('visit',{id:first.id});
  assert.equal(work.roster(pine).state,'servicing');
  requireError('cancel_state',()=>act('cancel'));
  requireError('schedule_state',()=>act('move',{day:'2026-12-16'}));
  requireError('dependency',()=>act('visit',{id:third.id}));
  assert.deepEqual(work.progress(pine).rooms[0].ready.map(row=>row.id),[second.id]);
  assert.deepEqual(work.progress(pine).rooms[0].done.map(row=>row.id),[first.id]);
  assert.deepEqual(work.progress(pine).rooms[0].waiting.map(row=>row.id),[third.id]);
  assert.match(work.progressText(pine),/台式双口电灶/);
  assert.equal(work.survey(pine).revision,4);
});

test('cancel before arrival releases crews and gives a new survey a clean slate',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',plan);
  act('quote');
  act('schedule',{day:'2026-12-14'});
  act('cancel');
  assert.equal(work.survey(pine).state,'cancelled');
  assert.equal(work.workload('2026-12-14').flatMap(row=>row.entries).length,0);
  assert.equal(work.roster(pine).visits,null);
  act('survey',{...plan,recycling:[]});
  assert.equal(work.survey(pine).state,'surveyed');
  assert.equal(work.pricing(pine).estimate.takeback.length,0);
  assert.equal(work.history(pine)[3].previousDay,'2026-12-14');
  requireError('no_certificate',()=>work.proof(pine));
});

test('final certificate is issued with actual scope and cannot be edited by a later operation',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',plan);
  act('quote');
  act('schedule',{day:'2026-12-14'});
  for(const row of work.roster(pine).visits.steps) act('visit',{id:row.id});
  const result=work.proof(pine);
  assert.equal(result.revision,6);
  assert.equal(result.day,'2026-12-14');
  assert.equal(result.signed,when().toISOString());
  assert.equal(result.amount,199600);
  assert.deepEqual(result.recycled,['旧电灶']);
  assert.ok(result.work.every(row=>row.finished===result.signed));
  assert.match(work.printable(pine),/应付（分） 199600/);
  assert.equal(work.progress(pine).done,3);
  requireError('locked',()=>act('survey',bad));
  requireError('cancel_state',()=>act('cancel'));
  assert.deepEqual(work.proof(pine),result);
});

test('receipts bind full operation even across changed current revisions',t=>{
  const work=model(t);
  const original={...plan,revision:0};
  const first=work.operate(pine,'survey','same-receipt',original);
  take(work)('quote');
  const repeat=work.operate(pine,'survey','same-receipt',{revision:0,recycling:original.recycling,items:original.items});
  assert.deepEqual(repeat,{...first,reused:true});
  requireError('different_request',()=>work.operate(pine,'quote','same-receipt',original));
  requireError('different_request',()=>work.operate('lotus','survey','same-receipt',original));
  requireError('stale',()=>work.operate(pine,'survey','fresh-receipt',original));
  assert.equal(work.survey(pine).revision,2);
  assert.equal(work.history(pine).length,2);
});

test('reopening retains every lifecycle object and recognized prior result',async t=>{
  const temp=await mkdtemp(join(tmpdir(),'retrofit-data-'));
  t.after(()=>rm(temp,{recursive:true,force:true}));
  const file=join(temp,'work.sqlite');
  const first=desk(file,when);
  const change=take(first);
  change('survey',plan);
  change('quote');
  const booked=change('schedule',{day:'2026-12-14'},'persist-confirm');
  const queue=first.workload('2026-12-14');
  const before=first.roster(pine);
  first.close();
  const next=model(t,file);
  assert.deepEqual(next.roster(pine),before);
  assert.deepEqual(next.workload('2026-12-14'),queue);
  assert.deepEqual(next.operate(pine,'schedule','persist-confirm',{day:'2026-12-14',revision:2}),
    {...booked,reused:true});
  const action=next.roster(pine).visits.steps[0];
  take(next)('visit',{id:action.id},'first-visit');
  assert.equal(next.progress(pine).rooms[0].done.length,1);
  assert.equal(next.survey(pine).revision,4);
});

test('daily handoff aggregates confirmed work without treating partial completion as a finished order',t=>{
  const work=model(t);
  const act=take(work);
  act('survey',plan);
  act('quote');
  act('schedule',{day:'2026-12-14'});
  const empty=work.workloadBrief('2026-12-16');
  assert.equal(empty.households,0);
  assert.equal(empty.complete,0);
  const used=work.workloadBrief('2026-12-14');
  assert.equal(used.households,1);
  assert.equal(used.booked,3);
  assert.equal(used.complete,0);
  const opening=work.roster(pine).visits.steps[0];
  act('visit',{id:opening.id});
  const brief=work.workloadBrief('2026-12-14');
  assert.equal(brief.complete,1);
  const crew=brief.crews.find(row=>row.id==='porter');
  assert.equal(crew.complete,1);
  assert.equal(crew.pending,0);
  assert.equal(crew.from,'10:30');
  assert.equal(crew.until,'10:30');
  assert.equal(work.survey(pine).state,'servicing');
});

const lotusBig={items:[{room:'kitchen',device:'compact'},{room:'laundry',device:'wash'},
  {room:'laundry',device:'heat'}],recycling:[]};
const pineBig={items:[{room:'kitchen',device:'table'},{room:'laundry',device:'shortwash'}],recycling:[]};

test('two households on one building riser each fit alone but not together',t=>{
  const work=model(t);
  const lotus=take(work,'lotus');
  lotus('survey',lotusBig);
  lotus('quote');
  assert.equal(work.roster('lotus').capacity.segments[0].required,3210);
  assert.equal(work.roster('lotus').capacity.segments[0].shortfall,0);
  lotus('schedule',{day:'2026-12-14'});
  const pine=take(work,'pine');
  pine('survey',pineBig);
  pine('quote');
  const shared=work.roster('pine').capacity.segments[0];
  assert.equal(shared.rating,5000);
  assert.equal(shared.committed,3210);
  assert.equal(shared.shortfall,1510);
  assert.equal(shared.households,1);
  assert.equal(shared.own,0);
  assert.throws(()=>pine('schedule',{day:'2026-12-14'}),error=>{
    assert.equal(error.code,'capacity');
    assert.equal(error.status,409);
    assert.equal(error.facts.shortfall,1510);
    assert.equal(error.facts.others[0].home,'lotus');
    return true;
  });
  // 被占的一户保留可修改草稿：勘查与报价还在，未排上门，也没有用工队时段。
  assert.equal(work.survey('pine').state,'quoted');
  assert.equal(work.roster('pine').visits,null);
  assert.equal(work.workload('2026-12-14').flatMap(row=>row.entries).length,
    work.roster('lotus').visits.steps.length);
  // 改小设备后同一户可以再确认。
  pine('survey',{...pineBig,items:[{room:'laundry',device:'shortwash'}]});
  pine('quote');
  assert.equal(work.roster('pine').capacity.segments[0].shortfall,0);
  pine('schedule',{day:'2026-12-14'});
  assert.equal(work.survey('pine').state,'scheduled');
});

test('near-simultaneous confirmations give the riser seat to exactly one household',t=>{
  const work=model(t);
  const lotus=take(work,'lotus');
  lotus('survey',lotusBig);
  lotus('quote');
  const pine=take(work,'pine');
  pine('survey',pineBig);
  pine('quote');
  const seat={day:'2026-12-14'};
  const attempt=[
    ()=>work.operate('lotus','schedule','race-lotus',{...seat,revision:2}),
    ()=>work.operate('pine','schedule','race-pine',{...seat,revision:2}),
  ];
  const settled=attempt.map(fn=>{
    try {return {ok:true,value:fn()};}
    catch(error) {return {ok:false,code:error.code,facts:error.facts};}
  });
  assert.equal(settled.filter(row=>row.ok).length,1);
  const loser=settled.find(row=>!row.ok);
  assert.equal(loser.code,'capacity');
  assert.ok(loser.facts.shortfall>0);
  const winner=settled.find(row=>row.ok);
  assert.equal(winner.value.state,'scheduled');
  const winnerId=winner.value.id;
  const loserId=winnerId==='lotus'?'pine':'lotus';
  assert.equal(work.survey(loserId).state,'quoted');
  assert.equal(work.roster(loserId).visits,null);
  const stored=work.roster(winnerId).visits.allocations;
  assert.deepEqual(stored,[{segment:'riser',power:winnerId==='lotus'?3210:3300}]);
});

test('cancelling a commitment frees the real remaining riser load for the next household',t=>{
  const work=model(t);
  const lotus=take(work,'lotus');
  lotus('survey',lotusBig);
  lotus('quote');
  lotus('schedule',{day:'2026-12-14'});
  const pine=take(work,'pine');
  pine('survey',pineBig);
  pine('quote');
  requireError('capacity',()=>pine('schedule',{day:'2026-12-14'}));
  lotus('cancel');
  assert.equal(work.roster('pine').capacity.segments[0].committed,0);
  assert.equal(work.roster('pine').capacity.segments[0].shortfall,0);
  pine('schedule',{day:'2026-12-14'});
  assert.equal(work.survey('pine').state,'scheduled');
  assert.equal(work.roster('pine').capacity.segments[0].committed,3300);
});

test('a started job keeps its riser share and the certificate matches the installed combination',t=>{
  const work=model(t);
  const lotus=take(work,'lotus');
  lotus('survey',lotusBig);
  lotus('quote');
  lotus('schedule',{day:'2026-12-14'});
  lotus('visit',{id:work.roster('lotus').visits.steps[0].id});
  assert.equal(work.survey('lotus').state,'servicing');
  requireError('cancel_state',()=>lotus('cancel'));
  const pine=take(work,'pine');
  pine('survey',pineBig);
  pine('quote');
  // 已开工的一户继续占用额度，晚来的确认无法把它挤掉。
  requireError('capacity',()=>pine('schedule',{day:'2026-12-14'}));
  assert.equal(work.roster('lotus').capacity.segments[0].committed,3210);
  for(const row of work.roster('lotus').visits.steps) {
    if(!work.roster('lotus').visits.steps.find(task=>task.id===row.id).completed) lotus('visit',{id:row.id});
  }
  const slip=work.proof('lotus');
  assert.deepEqual(slip.capacity,[{segment:'riser',power:3210}]);
  assert.deepEqual(slip.rows.map(row=>row.device).sort(),['compact','heat','wash']);
  assert.ok(slip.work.every(row=>row.finished===slip.signed));
  assert.match(work.printable('lotus'),/共享回路 riser 占用 3210 W/);
});
