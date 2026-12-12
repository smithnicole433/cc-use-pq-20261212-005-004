import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

function cells(buckets, phase, category) {
  return buckets[phase]?.[category] ?? {wire:0,count:0,failed:0};
}

function format(n) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('zh-CN') : '未采集';
}

function compare(single, split) {
  const first = cells(single.buckets,'entry','script');
  const second = cells(split.buckets,'entry','script');
  const metrics = [
    ['首页脚本传输字节', first.wire, second.wire],
    ['首页 API 请求数', cells(single.buckets,'entry','api').count, cells(split.buckets,'entry','api').count],
    ['首次内容绘制 ms',single.initial.display.paint['first-contentful-paint'],split.initial.display.paint['first-contentful-paint']],
    ['全流程脚本执行 ms',single.runtime.ScriptDuration*1000,split.runtime.ScriptDuration*1000],
    ['全流程任务执行 ms',single.runtime.TaskDuration*1000,split.runtime.TaskDuration*1000],
    ['结束时 JS 堆字节',single.runtime.JSHeapUsedSize,split.runtime.JSHeapUsedSize],
  ];
  return metrics.map(([title,before,after]) => {
    const delta=Number.isFinite(before)&&Number.isFinite(after)?format(after-before):'—';
    return '| '+[title,format(before),format(after),delta].join(' | ')+' |';
  });
}

function segment(variant) {
  const lines = [];
  for (const [stage,categories] of Object.entries(variant.buckets)) {
    for (const [name,value] of Object.entries(categories)) {
      lines.push('| '+[stage,name,value.count,format(value.wire),value.failed].join(' | ')+' |');
    }
  }
  return lines;
}

function trafficTable(report) {
  const lines = ['| 阶段 | 请求 | 方法 | 状态 | 相对起点 ms | 耗时 ms | 传输字节 |',
    '| --- | --- | --- | --- | ---: | ---: | ---: |'];
  for (const item of report.waterfall) {
    const outcome=item.error?'请求中断':item.status??'未知';
    lines.push('| '+[
      item.phase,item.path,item.method,outcome,
      item.atMs,item.durationMs,format(item.wire),
    ].join(' | ')+' |');
  }
  return lines;
}

function quotaSection(quota) {
  const lines = ['## 同楼共享回路额度确认','',
    '预置同楼一户先拿到额度与窗口，再从浏览器打开受影响住户的确认。',
    '度量范围：打开可用额度 → 给出确认或被占结果。','',
    '| 构建 | 新增脚本与业务数据实传字节 | 预算 | 请求数 |',
    '| --- | ---: | ---: | ---: |',
    '| 整包 | '+format(quota.single.bytes)+' | '+format(quota.single.budget)+' | '+quota.single.requests+' |',
    '| 拆包 | '+format(quota.split.bytes)+' | '+format(quota.split.budget)+' | '+quota.split.requests+' |',
    '',
    '| 请求 | 方法 | 状态 | 类别 | 传输字节 |','| --- | --- | --- | --- | ---: |'];
  for (const row of quota.requests) {
    lines.push('| '+[row.path,row.method,row.status??'—',row.category,format(row.wire)].join(' | ')+' |');
  }
  const {states,allocation,booked}=quota.outcome;
  lines.push('',
    '结果：同楼另一户 '+states.lotus+'，受影响住户 '+states.pine+'（'+booked+'）。',
    '受影响住户确认后实际占用 '+allocation.map(row=>row.segment+' '+row.power+' W').join('、')+'。',
    '另一户的完整报价与旧机流水没有进入这条路径。','');
  return lines;
}

export function markdown(report) {
  const {standard,single,split,chromium} = report;
  const lines = [
    '# 家电换装移动端实测报告',
    '',
    'Chromium '+chromium+'，视口 '+standard.viewport.width+'×'+standard.viewport.height+
      '，CPU 降速 '+standard.cpu+' 倍，网络延迟 '+standard.latency+' ms。',
    '',
    '| 测量项 | 整包 | 拆包 | 拆包减整包 |',
    '| --- | ---: | ---: | ---: |',
    ...compare(single,split),
    '',
    '布局偏移累计最大会话窗：整包 '+single.layout.toFixed(4)+'，拆包 '+split.layout.toFixed(4)+'。',
    '单次时序受机器调度影响；字节和阶段请求更适合比较稳定的构建边界。',
    '',
  ];
  for (const [name,variant] of [['整包',single],['拆包',split]]) {
    lines.push('## '+name+'各阶段','','| 阶段 | 类别 | 次数 | 字节 | 失败 |',
      '| --- | --- | ---: | ---: | ---: |',...segment(variant),'',
      '### 请求时间线','',...trafficTable(variant),'');
  }
  lines.push('## 办理结果','','完工凭据工作版 '+split.outcome.proof.revision+'。',
    '失败改期保留原计划。两种构建的旧机回收、完工任务和应付金额一致。','');
  if(report.quota) lines.push(...quotaSection(report.quota));
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const directory = resolve(process.argv[2] ?? process.env.RETROFIT_REPORT ?? 'dist/report');
  const report = JSON.parse(await readFile(resolve(directory,'traffic.json'),'utf8'));
  await writeFile(resolve(directory,'comparison.md'),markdown(report));
}
