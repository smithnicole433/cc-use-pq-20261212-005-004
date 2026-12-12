import assert from 'node:assert/strict';

// 同一栋楼两户共用一段楼栋回路：单户都通过，合起来超出楼栋额度。
export const lotusPlan={
  items:[{room:'kitchen',device:'compact'},{room:'laundry',device:'wash'},{room:'laundry',device:'heat'}],
  recycling:[],
};
export const pinePlan={
  items:[{room:'kitchen',device:'table'},{room:'laundry',device:'shortwash'}],
  recycling:['pine-c'],
};

function seed(model,id,kind,input) {
  return model.operate(id,kind,'quota-'+id+'-'+kind,
    {revision:model.survey(id).revision,...input});
}

// 预先让同楼另一户拿到额度与窗口，再从浏览器打开受影响住户的确认。
export function seedConflict(model) {
  seed(model,'lotus','survey',lotusPlan);
  seed(model,'lotus','quote',{});
  seed(model,'lotus','schedule',{day:'2026-12-14'});
  seed(model,'pine','survey',pinePlan);
  seed(model,'pine','quote',{});
  const seat=model.roster('lotus').visits;
  assert.equal(model.survey('lotus').state,'scheduled');
  assert.equal(model.survey('pine').state,'quoted');
  return {lotus:model.roster('lotus').capacity.segments[0],seat};
}

export async function quotaWalk(page,lab,model,origin) {
  const loc=selector=>page.locator(selector);
  const click=selector=>loc(selector).click();
  const wait=selector=>loc(selector).waitFor({state:'visible'});
  const option=(name,value)=>loc('[name="'+name+'"]').selectOption(value);

  seedConflict(model);
  await page.goto(origin);
  await wait('[data-home="pine"]');
  await page.waitForLoadState('networkidle');
  await click('[data-home="pine"]');
  await wait('[data-survey="pine"][data-revision="2"]');

  // 度量从打开可用额度开始，到给出确认或被占结果为止。
  lab.boundary('quota');
  await click('[data-tab="roster"]');
  await wait('[data-quota="荷花里"]');
  const notice=await loc('[data-quota]').evaluate(node=>node.closest('.card').innerText);
  assert.match(notice,/楼栋额度 5000 W/);
  assert.match(notice,/已承诺 3210 W/);
  assert.match(notice,/还需 1510 W/);
  assert.match(notice,/荷花里二室/);
  assert.equal(/报价|应付|旧机/.test(notice),false);
  await option('day','2026-12-14');
  await click('[data-schedule]');
  await page.getByText(/额度不足/).waitFor();
  assert.equal(model.survey('pine').state,'quoted');
  assert.equal(model.roster('pine').visits,null);
  assert.equal(await loc('[data-capacity-hold]').count(),1);

  const rows=lab.rows().filter(row=>row.phase==='quota');
  const used=rows.reduce((sum,row)=>sum+(row.wire??0),0);
  assert.ok(rows.every(row=>!row.path.startsWith('/api/home/lotus')),'不预载另一户的报价或旧机流水');
  assert.equal(rows.some(row=>/\/(pricing|history|proof)$/.test(row.path)),false);

  // 同楼住户取消并实际释放后，本户依实际剩余重新办理。
  lab.boundary('rebook');
  seed(model,'lotus','cancel',{});
  assert.equal(model.roster('pine').capacity.segments[0].committed,0);
  await click('[data-tab="roster"]');
  await wait('[data-quota="荷花里"]');
  await option('day','2026-12-14');
  await click('[data-schedule]');
  await wait('[data-day="2026-12-14"]');
  const booked=model.roster('pine');
  assert.equal(model.survey('pine').state,'scheduled');
  assert.deepEqual(booked.visits.allocations,[{segment:'riser',power:3300}]);

  assert.equal(rows.some(row=>/^(\/api\/home\/lotus\/|.*lotus-)/.test(row.path)),false);
  await page.waitForLoadState('networkidle');
  return {
    quota:{bytes:used,requests:rows.map(row=>({path:row.path,method:row.method,
      status:row.status??null,category:row.category,wire:row.wire}))},
    result:{notice,booked:booked.visits.day,allocation:booked.visits.allocations,
      states:{lotus:model.survey('lotus').state,pine:model.survey('pine').state},
      lotusReleased:model.roster('lotus').visits,
      scripts:rows.filter(row=>row.category==='script').length,
      data:rows.filter(row=>row.category!=='script').reduce((sum,row)=>sum+(row.wire??0),0)},
    end:await lab.metrics(),requests:lab.rows(),
  };
}
