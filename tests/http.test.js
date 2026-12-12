import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {desk} from '../desk/orders.js';
import {app} from '../desk/http.js';
import {bundle} from '../lab/build.js';
import {budget} from '../lab/budget.js';

const plan={items:[{room:'kitchen',device:'table'}],recycling:['pine-c'],revision:0};
async function start(t,folder='dist/split') {
  const model=desk(':memory:');
  const server=app(model,folder);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    await new Promise(resolve=>server.close(resolve));
    model.close();
  });
  const origin='http://127.0.0.1:'+server.address().port;
  async function request(path,options) {
    const response=await fetch(origin+'/api/'+path,options);
    return {status:response.status,data:await response.json()};
  }
  const post=(path,key,value,type='application/json')=>request('home/pine/'+path,{
    method:'POST',headers:{'content-type':type,'x-operation':key},
    body:typeof value==='string'?value:JSON.stringify(value),
  });
  return {model,request,post,origin};
}

test('parallel browser submissions only confirm a single revision',async t=>{
  const {model,post,request}=await start(t);
  const results=await Promise.all([
    post('actions/survey','parallel-one',plan),
    post('actions/survey','parallel-two',{...plan,recycling:[]}),
  ]);
  assert.deepEqual(results.map(row=>row.status).sort(),[201,409]);
  assert.equal(results.find(row=>row.status===409).data.code,'stale');
  const survey=(await request('home/pine/survey')).data;
  assert.equal(survey.revision,1);
  assert.equal(survey.plan.ready,true);
  assert.equal(model.history('pine').length,1);
  assert.equal((await request('home/pine/history')).data[0].title,'保存勘查');
  assert.equal((await request('home/lotus/survey')).data.revision,0);
});

test('API separates alternatives, crew occupancy and application failures',async t=>{
  const {model,request,post}=await start(t);
  assert.equal((await request('homes')).data.length,3);
  assert.equal((await post('preview','browser-preview',plan)).data.ready,true);
  assert.equal((await post('variants','browser-variants',plan)).data.baseline,148000);
  assert.equal(model.survey('pine').revision,0);
  assert.equal((await request('crews?day=2026-12-14')).data.length,5);
  assert.equal((await request('crews?day=unknown')).status,422);
  assert.equal((await request('home/pine/roster')).data.code,'unquoted');
  assert.equal((await request('home/pine/proof')).status,404);
  assert.equal((await request('home/unknown/survey')).data.code,'home');
  assert.equal((await post('actions/survey','media-check',plan,'text/plain')).status,415);
  assert.equal((await post('actions/survey','shape-check','[]')).status,400);
  assert.equal((await post('actions/survey','size-check','x'.repeat(9000))).status,413);
  assert.equal((await post('actions/survey','fault-check','{')).status,400);
  assert.equal(model.history('pine').length,0);
});

test('browser result endpoints include handoff receipt, live progress and exact release date',async t=>{
  const {model,request,post,origin}=await start(t);
  assert.equal((await post('actions/survey','setup-survey',plan)).status,201);
  assert.equal((await post('actions/quote','setup-quote',{revision:1})).status,201);
  const body={revision:2,day:'2026-12-14'};
  const established=await post('actions/schedule','setup-roster',body);
  assert.equal(established.status,201);
  const reopen=await post('actions/schedule','setup-roster',body);
  assert.equal(reopen.status,200);
  assert.deepEqual(reopen.data,{...established.data,reused:true});
  const progress=(await request('home/pine/progress')).data;
  assert.equal(progress.done,0);
  assert.equal(progress.total,3);
  assert.equal(progress.rooms[0].waiting.length,2);
  const response=await fetch(origin+'/api/home/pine/progress.txt');
  assert.match(response.headers.get('content-disposition'),/handoff-pine.txt/);
  assert.match(await response.text(),/计划 2026-12-14/);
  assert.equal(model.history('pine').length,3);
});

test('Rollup outputs separate deferred files with consistent digests and requests',async t=>{
  const output=await mkdtemp(join(tmpdir(),'retrofit-assets-'));
  t.after(()=>rm(output,{recursive:true,force:true}));
  const data=await bundle(output);
  const sizes=budget(data);
  assert.equal(data.single.length,1);
  assert.ok(data.split.length>=9);
  assert.ok(sizes.split.bytes<sizes.single.bytes*.7);
  assert.equal(sizes.split.urls.length,1);
  for(const file of data.split) {
    assert.ok(file.sources.length>=1);
    assert.equal(file.sha256.length,64);
    assert.equal((await readFile(join(output,'split',file.url))).length,file.bytes);
  }
  const {origin}=await start(t,join(output,'split'));
  assert.match(await (await fetch(origin)).text(),/家电换装勘查台/);
  const chosen=data.split.find(row=>row.sources.includes('web/proposals.js'));
  const address=await fetch(origin+'/'+chosen.url);
  assert.match(address.headers.get('cache-control'),/immutable/);
  assert.equal(Number(address.headers.get('content-length')),chosen.bytes);
});

test('shared riser refusal over HTTP reports exact shortfall without exposing another quote',async t=>{
  const {model,request}=await start(t);
  const postHome=(home,path,key,value)=>request('home/'+home+'/'+path,{
    method:'POST',headers:{'content-type':'application/json','x-operation':key},
    body:JSON.stringify(value),
  });
  const lotusBig={items:[{room:'kitchen',device:'compact'},{room:'laundry',device:'wash'},
    {room:'laundry',device:'heat'}],recycling:[]};
  const pineBig={items:[{room:'kitchen',device:'table'},{room:'laundry',device:'shortwash'}],
    recycling:['pine-c']};
  assert.equal((await postHome('lotus','actions/survey','http-lotus-survey',{...lotusBig,revision:0})).status,201);
  assert.equal((await postHome('lotus','actions/quote','http-lotus-quote',{revision:1})).status,201);
  assert.equal((await postHome('lotus','actions/schedule','http-lotus-seat',{revision:2,day:'2026-12-14'})).status,201);
  assert.equal((await postHome('pine','actions/survey','http-pine-survey',{...pineBig,revision:0})).status,201);
  assert.equal((await postHome('pine','actions/quote','http-pine-quote',{revision:1})).status,201);

  const view=await request('home/pine/roster');
  assert.equal(view.status,200);
  const seat=view.data.capacity.segments[0];
  assert.equal(seat.rating,5000);
  assert.equal(seat.committed,3210);
  assert.equal(seat.shortfall,1510);
  assert.deepEqual(seat.others.map(row=>row.home),['lotus']);
  assert.equal(/quotation|estimate|takeback|recycling/.test(JSON.stringify(view.data)),false);

  const refused=await postHome('pine','actions/schedule','http-pine-seat',{revision:2,day:'2026-12-14'});
  assert.equal(refused.status,409);
  assert.equal(refused.data.code,'capacity');
  assert.equal(refused.data.facts.shortfall,1510);
  assert.equal(refused.data.facts.others[0].day,'2026-12-14');
  assert.equal(/旧电灶|台式双口电灶|应付/.test(refused.data.message),false);
  const after=await request('home/pine/survey');
  assert.equal(after.data.state,'quoted');
  assert.equal(after.data.revision,2);
  assert.equal(model.history('pine').filter(row=>row.operation==='schedule').length,0);
  assert.equal(model.workload('2026-12-14').flatMap(row=>row.entries).length,
    model.roster('lotus').visits.steps.length);
});
