import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {desk} from '../desk/orders.js';
import {app} from '../desk/http.js';
import {phases,stability,standard,trace,waterfall} from './trace.js';
import {walk} from './journey.js';
import {markdown} from './report.js';

const manifest=JSON.parse(await readFile('dist/manifest.json','utf8'));
const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
const chunkStages={survey:'survey',inspection:'inspection',pricing:'quote',roster:'roster',proof:'proof',history:'history',crews:'crew',proposals:'alternatives',progress:'progress'};
const pathStages={
  '/api/home/pine/survey':'survey',
  '/api/home/pine/preview':'inspection',
  '/api/home/pine/pricing':'quote',
  '/api/home/pine/roster':'roster',
  '/api/home/pine/proof':'proof',
  '/api/home/pine/history':'history',
  '/api/crews':'crew',
  '/api/home/pine/variants':'alternatives',
  '/api/home/pine/progress':'progress',
};

function visibility(variant,rows) {
  const first=rows.filter(row=>row.phase==='entry'&&row.path.startsWith('/api'));
  assert.deepEqual(first.map(row=>row.path),['/api/homes']);
  for(const [path,stage] of Object.entries(pathStages)) {
    const request=rows.find(row=>row.path===path);
    assert.equal(request?.phase,stage,path);
    assert.equal(request?.status,200,path);
  }
  if(variant==='split') {
    for(const [chunk,stage] of Object.entries(chunkStages)) {
      const matching=manifest.split.find(row=>row.sources.includes('web/'+chunk+'.js'));
      assert.ok(matching?.url.startsWith('chunks/'),chunk);
      assert.equal(rows.find(row=>row.path==='/'+matching.url)?.phase,stage,chunk);
    }
  }
}

async function visit(variant) {
  const model=desk(':memory:',()=>new Date('2026-12-12T00:00:00Z'));
  const server=app(model,resolve('dist',variant));
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const context=await browser.newContext({viewport:standard.viewport,isMobile:true,hasTouch:true,acceptDownloads:true});
  try {
    await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const lab=await trace(context,page,origin);
    const measured=await walk(page,lab,model,origin);
    visibility(variant,measured.requests);
    const layout=stability(measured.end.display.layout);
    assert.ok(layout<=.1);
    assert.deepEqual(errors,[]);
    assert.equal(measured.end.display.viewport,measured.end.display.content);
    return {buckets:phases(measured.requests),waterfall:waterfall(measured.requests),
      initial:measured.initial,runtime:measured.end.values,outcome:measured.result,layout};
  } finally {
    await context.close();
    await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    model.close();
  }
}

try {
  const single=await visit('single');
  const split=await visit('split');
  assert.deepEqual(split.outcome,single.outcome);
  assert.ok(split.buckets.entry.script.wire<single.buckets.entry.script.wire*.7);
  const report={chromium:browser.version(),standard,single,split};
  const folder=resolve(process.env.RETROFIT_REPORT??'dist/report');
  await mkdir(folder,{recursive:true});
  await writeFile(resolve(folder,'traffic.json'),JSON.stringify(report,null,2)+'\n');
  await writeFile(resolve(folder,'comparison.md'),markdown(report));
  console.log(JSON.stringify({single:single.buckets,split:split.buckets,
    layout:[single.layout,split.layout],finished:split.outcome.proof.revision,
    work:split.outcome.proof.work,total:split.outcome.pricing.total},null,2));
} finally {
  await browser.close();
}
