import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [chrome, output] = process.argv.slice(2);
if (!chrome || !output || !globalThis.WebSocket) throw new Error('用法：Node.js 22+ verify.mjs <Chrome/Edge 路径> <验收输出目录>');
const scratch = resolve(output);
mkdirSync(scratch,{recursive:true});
const file = name=>join(scratch,name);
const builder = fileURLToPath(new URL('./replay.mjs',import.meta.url));
const date = seconds=>'2026-12-09T10:00:'+String(seconds).padStart(2,'0')+'+08:00';
const g=(id,label,kind)=>({id,label,kind});
const n=(id,group,label,kind,loc)=>({id,group,label,kind,path:loc});
const e=(id,from,to)=>({id,from,to});
const a=(id,label)=>({id,label});
const code=(path,summary,deleted,added)=>({path,summary,diff:'--- a/'+path+'\n+++ b/'+path+'\n@@ -1 +1 @@\n-'+deleted+'\n+'+added});
const op=(type,agent,title,target,extra={})=>({type,agent,title,summary:title,targets:[target],...extra});
const mark=(label,tone)=>({label,tone});
const flow=(source,...parts)=>({kind:'flow',source,rows:[parts.map(part=>typeof part==='string'?{label:part}:part)]});
const web={
  title:'Web · 新建任务回放',project:'任务面板验收',coverage:'demo',
  groups:[g('ui','界面','ui'),g('entry','API','api'),g('service','服务','service'),g('store','数据','data')],
  nodes:[n('view','ui','任务列表','ui','src/tasks.tsx'),n('route','entry','创建任务','api','src/routes.ts'),
    n('service','service','任务服务','service'),n('store','store','任务表','data','db/tasks.sql')],
  edges:[e('front-req','view','route'),e('svc-fwd','route','service'),e('store-write','service','store')],
  agents:[a('browser','界面协作者'),a('server','接口协作者')],
};
const webLog=[
  op('edit','browser','添加新建按钮','view',{startedAt:date(1),time:date(8),status:'ok',
    changes:[code('src/tasks.tsx','连接新建按钮','<TaskList />','<TaskList action={<button>新建</button>} />')],
    nodeVisuals:{view:flow({path:'src/tasks.tsx'},'列表',{label:'新建',icon:'button',change:true})}}),
  op('edit','server','注册新建请求','route',{startedAt:date(3),time:date(10),status:'ok',links:['front-req','svc-fwd'],
    changes:[code('src/routes.ts','注册创建路由','// routes','router.post("/tasks", createTask);')]}),
  op('check','server','创建任务联调通过','route',{startedAt:date(11),time:date(15),status:'ok',links:['front-req','svc-fwd','store-write'],
    evidence:['POST /tasks → 201']}),
  op('edit','server','添加任务归档字段','store',{time:date(19),status:'ok',
    changes:[code('db/tasks.sql','新增归档字段','-- migration','ALTER TABLE tasks ADD COLUMN archived boolean DEFAULT false;')]}),
];
const cli={
  title:'命令行 · 批量索引回放',project:'索引工具验收',coverage:'demo',
  groups:[g('shell','命令','cli'),g('read','扫描','file'),g('transform','分批','job'),g('write','输出','data'),g('report','观测','test')],
  nodes:[n('cmd','shell','索引命令','cli'),n('scan','read','输入扫描','service'),n('batch','transform','批次限制','job','src/partition.ts'),
    n('write','write','写入索引','data'),n('report','report','运行统计','test')],
  edges:[e('go','cmd','scan'),e('scan-batch','scan','batch'),e('batch-write','batch','write'),e('write-report','write','report')],
  agents:[a('indexer','索引协作者')],
};
const cliLog=[
  op('edit','indexer','调整单批上限','batch',{startedAt:date(2),time:date(8),status:'ok',links:['scan-batch','batch-write'],
    changes:[code('src/partition.ts','调整批次大小','const batchSize = 32;','const batchSize = 64;')]}),
  op('check','indexer','管线逐段验证','report',{time:date(9),status:'ok',links:['write-report'],
    evidence:['扫描成功，分批完成，索引文件写入'],
    nodeVisuals:{report:flow({evidenceIndex:0},'扫描','分批',mark('写入','ok'))}}),
];
const game={
  title:'游戏 · 对局状态回放',project:'对局状态机验收',coverage:'demo',
  groups:[g('runtime','对局逻辑','state'),g('display','界面','ui')],
  nodes:[n('lobby','runtime','准备','state'),n('clock','runtime','倒计时','state'),n('match','runtime','对局中','state'),
    n('hud','display','状态提示','ui')],
  edges:[e('prepare','lobby','clock'),e('start','clock','match'),e('reset','match','lobby'),e('hud-status','match','hud')],
  agents:[a('gameplay','玩法协作者')],
};
const gameLog=[op('check','gameplay','验证倒计时后开始对局','clock',{startedAt:date(1),time:date(7),status:'ok',links:['prepare','start','hud-status'],
  evidence:['状态日志：准备 → 倒计时 → 对局中'],
  nodeVisuals:{clock:flow({evidenceIndex:0},'准备','倒计时',mark('对局中','ok'))}})];
const people=Array.from({length:20},(_,index)=>a('crew-'+index,'协作者 '+(index+1)));
const crowd={
  title:'并行 · 二十位 Agent',project:'多人施工验收',coverage:'demo',
  groups:[g('routing','入口','api'),g('work','执行','service'),g('log','观测','test')],
  nodes:[n('entry','routing','调度入口','api'),n('shared','work','共享工作节点','service'),n('observe','log','诊断','test')],
  edges:[e('dispatch','entry','shared'),e('report','shared','observe')],agents:people,
};
const crowdLog=people.map((agent,index)=>{
  const target=index<16?'shared':index<18?'entry':'observe';
  const path='src/task-'+(index+1)+'.js';
  return op('edit',agent.id,'调整工作项 '+(index+1),target,{startedAt:date(2),time:date(12),status:'ok',changedNodes:[target],
    changes:[code(path,'调节阈值','const limit = 8;','const limit = 16;')]});
});
const missing={
  title:'记录中断 · 保留缺口',project:'证据边界验收',coverage:'retrospective',
  gaps:['后台迁移未记录结束时刻，也未取得变更 diff。'],
  groups:[g('work','执行','job')],
  nodes:[n('migration','work','后台迁移','job'),{...n('new-store','work','待接入仓库','data'),initial:false}],
  edges:[],agents:[a('operator','迁移协作者')],
};
const missingLog=[op('edit','operator','迁移仍在进行','migration',{startedAt:date(4),status:'running',topology:{show:['new-store']}})];
const empty={title:'无架构记录',project:'空记录边界验收',coverage:'retrospective',gaps:['架构输入不足'],groups:[],nodes:[],edges:[]};
function render(name,graph,events) {
  const dir = file(name);
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'graph.json'),JSON.stringify(graph,null,2));
  writeFileSync(join(dir,'events.jsonl'),events.map(event=>JSON.stringify(event)).join('\n')+'\n');
  execFileSync(process.execPath,[builder,'render',join(dir,'graph.json'),join(dir,'events.jsonl'),join(dir,'replay.html')],{stdio:'pipe',windowsHide:true});
  return join(dir,'replay.html');
}
const outputs={
  web:render('web',web,webLog),
  cli:render('cli',cli,cliLog),
  game:render('game',game,gameLog),
  crowd:render('crowd',crowd,crowdLog),
  missing:render('missing',missing,missingLog),
  empty:render('empty',empty,[]),
};
const invalid = {...gameLog[0],nodeVisuals:{clock:flow({evidenceIndex:40},'准备','比赛')}};
const rejectDir=mkdtempSync(join(tmpdir(),'replay-invalid-'));
writeFileSync(join(rejectDir,'event.json'),JSON.stringify(invalid));
assert.throws(()=>execFileSync(process.execPath,[builder,'append',join(rejectDir,'events.jsonl'),join(rejectDir,'event.json')],{stdio:'pipe',windowsHide:true}),/须引用/);

const profile = mkdtempSync(join(tmpdir(),'replay-verify-chrome-'));
const child = spawn(chrome,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket;
try {
  let port;
  for(let i=0;i<90&&!port;i++){
    await sleep(100);
    try { port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0] } catch(e){ if(!['ENOENT','EBUSY'].includes(e.code))throw e; }
  }
  assert.ok(port);
  const tabs = await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket = new WebSocket(tabs.find(tab=>tab.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
    socket.addEventListener('open',resolve,{once:true});
    socket.addEventListener('error',reject,{once:true});
  });
  let id = 0;
  const pending = new Map();
  const errors = [];
  const external = [];
  socket.addEventListener('message', ({data})=>{
    const msg=JSON.parse(data);
    if (msg.id) {
      const entry=pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) entry?.reject(msg.error);
      else entry?.resolve(msg.result);
    }
    if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails);
    if(msg.method==='Network.requestWillBeSent' && /^https?:/.test(msg.params.request.url))external.push(msg.params.request.url);
  });
  const send=(method,params={})=> new Promise((resolve,reject)=>{
    const message=++id; pending.set(message,{resolve,reject});
    socket.send(JSON.stringify({id:message,method,params}));
  });
  const evaluate=async expression=>{
    const response=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    assert.ok(!response.exceptionDetails,JSON.stringify(response.exceptionDetails));
    return response.result.value;
  };
  const until=async (condition, text)=>{
    for(let i=0;i<90;i++){
      if(await condition()) return;
      await sleep(35);
    }
    assert.fail(text+' '+JSON.stringify(errors));
  };
  const selector=(q)=>'document.querySelector('+JSON.stringify(q)+')';
  const click=(q)=>evaluate(selector(q)+'.click()');
  const hidden=(q)=>evaluate(selector(q)+'.hidden');
  const text=(q)=>evaluate(selector(q)+'.textContent');
  const capture=async name=>{
    const result=await send('Page.captureScreenshot',{format:'png'});
    writeFileSync(file(name+'.png'),Buffer.from(result.data,'base64'));
  };
  const scrub=(index)=>evaluate('(()=>{const s=document.querySelector("#seek"); s.value="'+index+'"; s.dispatchEvent(new Event("input"));})()');
  const go=async path=>{
    await send('Page.navigate',{url:pathToFileURL(path).href});
    await until(()=>evaluate('document.readyState==="complete" && !!document.querySelector(".step[aria-current]")'),'player ready');
  };








  await Promise.all([send('Page.enable'),send('Runtime.enable'),send('Network.enable')]);
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:950,deviceScaleFactor:1,mobile:false});
  const data = () => evaluate('JSON.parse(document.querySelector("#replay-data").textContent)');
  const inNode=(id,suffix)=>'.node[data-node-id="'+id+'"] '+suffix;
  async function step(eventIndex, phase) {
    const {timeline}=await data();
    const index=timeline.findIndex(frame=>frame.entries.some(activity=>activity.index===eventIndex&&activity.phase===phase));
    assert.ok(index>=0,'expected phase '+phase+' for event '+eventIndex);
    await click('#steps li:nth-child('+(index+1)+') .step');
  }
  const visible=selector=>evaluate('!document.querySelector('+JSON.stringify(selector)+').hidden');
  const noOverlap = () => evaluate('(()=>{const cards=[...document.querySelectorAll(".node[data-visible=true] .brick-face")].map(x=>x.getBoundingClientRect());return cards.every((a,i)=>cards.slice(i+1).every(b=>a.left>=b.right||b.left>=a.right||a.top>=b.bottom||b.top>=a.bottom));})()');

  await go(outputs.web);
  assert.equal(await text('#step-title'),'任务开始前');
  assert.equal((await data()).layout.rows.length>0,true);
  await step(0,'finish');
  assert.match(await text(inNode('view','.mini-board')),/列表.*新建/);
  await click(inNode('view','.node-evidence'));
  await until(()=>evaluate('document.querySelector(".file-card[open] .diff-added")?.textContent.includes("button")'),'Web button diff');
  await step(1,'finish');
  assert.match(await text(inNode('route','.mini-board')),/POST.*tasks/);
  await step(2,'finish');
  assert.match(await text(inNode('route','.mini-board')),/201/);
  await click(inNode('route','.node-evidence'));
  assert.equal(await evaluate('document.activeElement.textContent'),'POST /tasks → 201');

  const viewportState = () => evaluate('(()=>{const v=document.querySelector("#graph-scroll"),g=document.querySelector("#graph"),r=v.getBoundingClientRect(),b=g.getBoundingClientRect();return {scale:b.width/g.offsetWidth,left:v.scrollLeft,top:v.scrollTop,x:r.left+v.clientLeft,y:r.top+v.clientTop,w:v.clientWidth,h:v.clientHeight,sceneX:b.left,sceneY:b.top,sceneW:b.width,sceneH:b.height};})()');
  await click('#canvas-fit');
  let vp=await viewportState();
  assert.ok(vp.sceneW<=vp.w && vp.sceneH<=vp.h);
  assert.ok(vp.sceneX>=vp.x && vp.sceneY>=vp.y);
  await click('#canvas-reset');
  vp=await viewportState();
  assert.equal(Math.round(vp.scale*100),100);
  const cursor={x:Math.round(vp.x+vp.w*.54),y:Math.round(vp.y+vp.h*.48)};
  const world={x:(cursor.x-vp.sceneX)/vp.scale,y:(cursor.y-vp.sceneY)/vp.scale};
  await send('Input.dispatchMouseEvent',{type:'mouseWheel',...cursor,deltaX:0,deltaY:-140});
  await until(async()=>(await viewportState()).scale>1.2,'wheel zooms within viewport');
  vp=await viewportState();
  assert.ok(Math.abs(vp.sceneX+world.x*vp.scale-cursor.x)<2);
  assert.ok(Math.abs(vp.sceneY+world.y*vp.scale-cursor.y)<2);
  const blank=await evaluate('(()=>{const v=document.querySelector("#graph-scroll"),b=v.getBoundingClientRect();for(let y=48;y<180;y+=12){const x=Math.round(b.left+v.clientWidth*.45),yy=Math.round(b.top+y);if(!document.elementFromPoint(x,yy)?.closest(".brick-face,button"))return {x,y:yy};}})()');
  assert.ok(blank);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,...blank});
  await send('Input.dispatchMouseEvent',{type:'mouseMoved',button:'left',buttons:1,x:blank.x-65,y:blank.y+20});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:blank.x-65,y:blank.y+20});
  const panned=await viewportState();
  assert.ok(panned.left>vp.left+40,'blank drag pans by moving the viewport');
  await step(0,'finish');
  assert.equal((await viewportState()).left,panned.left,'timeline preserves manual viewport');
  assert.equal((await viewportState()).scale,panned.scale);
  assert.equal(await evaluate('document.querySelector("#graph .groups").contains(document.querySelector(".node"))'),true);
  await click('#canvas-fit');
  const fitted=await viewportState();
  assert.ok(fitted.sceneW<=fitted.w && fitted.sceneH<=fitted.h);
  await capture('canvas-fit');
  await click('#canvas-reset');

  await capture('web');

  // Exercise the near-fit case at a non-integer pixel ratio while the playback changes cues.
  await click('#canvas-reset');
  await scrub(0);
  await send('Emulation.setDeviceMetricsOverride',{width:1437,height:947,deviceScaleFactor:1.25,mobile:false});
  await evaluate('(()=>{const v=document.querySelector("#graph-scroll");v.style.height="693.375px";v.style.width="calc(100% - .375px)";document.querySelector("#graph").style.setProperty("--minimum-graph-height",(693.375/.81+.375)+"px");})()');
  await until(async()=>(await viewportState()).h<696,'fractional canvas viewport is ready');
  const sourceViewport=await viewportState();
  const mouse={x:Math.round(sourceViewport.x+sourceViewport.w*.5),y:Math.round(sourceViewport.y+sourceViewport.h*.45)};
  await evaluate('document.querySelector("#graph-scroll").dispatchEvent(new WheelEvent("wheel",' + JSON.stringify({clientX:mouse.x,clientY:mouse.y,deltaY:-Math.log(.81)/.002,cancelable:true}) + '))');
  await until(async()=>Math.abs((await viewportState()).scale-.81)<.01,'81% zoom is ready');
  await evaluate('(()=>{const speed=document.querySelector("#speed");speed.value=4;speed.dispatchEvent(new Event("change"));})()');
  const motion=await evaluate('(()=>{const root=document.querySelector("#graph"), v=document.querySelector("#graph-scroll"), staticTitle=root.querySelector(".group-title"), play=document.querySelector("#play"), seek=document.querySelector("#seek");const frames=[];play.click();return new Promise(resolve=>{const start=performance.now();function sample(now){const r=root.getBoundingClientRect(),h=staticTitle.getBoundingClientRect();frames.push([r.left,r.top,h.top,v.clientWidth,v.clientHeight,v.scrollLeft,v.scrollTop,Number(seek.value)]);if((play.dataset.state==="pause"||frames.length<20)&&now-start<6500)requestAnimationFrame(sample);else{if(play.dataset.state==="pause")play.click();resolve(frames);}}requestAnimationFrame(sample);});})()');
  assert.ok(motion.length>=35,'playback sampled multiple cues frame by frame');
  assert.ok(motion.at(-1)[7]>motion[0][7]+5000,'playback is visibly advancing during the measured frames');
  for(let column=0;column<7;column++) {
    const values=motion.map(frame=>frame[column]);
    assert.ok(Math.max(...values)-Math.min(...values)<.05,'zoomed playback viewport jumps on column '+column);
  }
  await capture('canvas-stable-playback');

  // Model a scrollbar being shown and hidden while the camera remains at its chosen position.
  await evaluate('(()=>{const v=document.querySelector("#graph-scroll"); v.style.height="695.125px"; document.querySelector("#graph").style.setProperty("--minimum-graph-height",(651/.81)+"px");})()');
  await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await scrub(0);
  const scrollbarFrames=await evaluate('(()=>{const v=document.querySelector("#graph-scroll"),g=document.querySelector("#graph"),h=g.querySelector(".group-title"),p=document.querySelector("#play");const frames=[];p.click();return new Promise(resolve=>{function sample(){v.style.overflowX=frames.length%2===0?"scroll":"auto";frames.push([g.getBoundingClientRect().top,h.getBoundingClientRect().top,v.clientHeight]);if(frames.length<24)requestAnimationFrame(sample);else{v.style.overflowX="";p.click();resolve(frames);}}requestAnimationFrame(sample);});})()');
  for(let column=0;column<2;column++) {
    const values=scrollbarFrames.map(frame=>frame[column]);
    assert.ok(Math.max(...values)-Math.min(...values)<.05,'painting a scrollbar moves the zoomed canvas on column '+column);
  }

  await evaluate('document.querySelector("#graph-scroll").removeAttribute("style")');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:950,deviceScaleFactor:1,mobile:false});

  await step(3,'point');
  assert.match(await text(inNode('store','.mini-table')),/archived.*false/);
  assert.equal(await noOverlap(),true);

  await go(outputs.cli);
  await step(0,'finish');
  assert.match(await text(inNode('batch','.mini-board')),/32.*64/);
  await click(inNode('batch','.node-evidence'));
  await until(()=>evaluate('document.querySelector(".file-card[open] .diff-added")?.textContent.includes("batchSize = 64")'),'CLI scalar exact diff');
  assert.equal(await noOverlap(),true);
  const cliCenters=await evaluate('Array.from(document.querySelectorAll(".node .brick-face"), n=>n.getBoundingClientRect()).map(r=>(r.top+r.bottom)/2)');
  assert.ok(Math.max(...cliCenters)-Math.min(...cliCenters)<1,'the known cross-layer chain is aligned');
  await capture('cli');

  await go(outputs.game);
  await step(0,'finish');
  assert.match(await text(inNode('clock','.mini-board')),/准备.*倒计时.*对局中/);
  assert.equal(await noOverlap(),true);
  await click(inNode('clock','.node-diagram'));
  assert.equal(await evaluate('document.activeElement.textContent'),'状态日志：准备 → 倒计时 → 对局中');
  const gameCenters=await evaluate('Array.from(document.querySelectorAll(".node[data-layer=runtime] .brick-face"), n=>n.getBoundingClientRect()).map(r=>(r.top+r.bottom)/2)');
  assert.ok(gameCenters[0]<gameCenters[1]&&gameCenters[1]<gameCenters[2],'same-layer predecessors read in order even with a back edge');
  await capture('game');

  await go(outputs.crowd);
  await step(0,'start');
  assert.equal(await text('#activity-summary'),'20 位 Agent 同时施工');
  assert.equal(await evaluate('document.querySelectorAll(".work-badge").length'),20);
  assert.equal(await evaluate('new Set(Array.from(document.querySelectorAll(".work-identity"), x=>x.textContent)).size'),20);
  assert.equal(await evaluate('document.querySelectorAll(".node[data-node-id=shared] .work-badge:not([hidden])").length'),2);
  assert.equal(await noOverlap(),true);
  assert.equal(await text(inNode('shared','.crew-overflow')),'+14');
  await click(inNode('shared','.crew-overflow'));
  assert.equal(await evaluate('document.querySelectorAll(".crew-roster-entry").length'),16);
  await click('.crew-roster-entry:nth-child(16)');
  assert.equal(await text('#step-title'),'调整工作项 16');
  await until(()=>evaluate('document.querySelector(".file-card[open] .diff-added")?.textContent.includes("limit = 16")'),'16th Agent source change');
  assert.equal(await evaluate('document.querySelector(".file-card[open]").dataset.path'),'src/task-16.js');
  await capture('crowd');

  await go(outputs.missing);
  await step(0,'start');
  assert.match(await text('#step-type'),/施工中/);
  assert.equal(await visible('#step-code'),false);
  assert.equal(await evaluate('document.querySelector("[data-node-id=new-store]").dataset.present'),'false');
  assert.equal(await evaluate('document.querySelectorAll(".mini-mark").length'),0);
  await scrub(await evaluate('document.querySelector("#seek").max'));
  assert.equal(await evaluate('document.querySelector("[data-node-id=new-store]").dataset.present'),'false');
  assert.equal(await text(inNode('migration','.node-state')), '进行中');
  await evaluate('document.querySelector("#gaps").open=true');
  assert.match(await text('#gap-list'),/未记录结束/);
  await capture('missing');

  await go(outputs.empty);
  assert.match(await text('#groups'),/未包含可核实/);
  assert.equal(await evaluate('document.querySelector("#play").disabled'),true);
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:820,deviceScaleFactor:1,mobile:true});
  await go(outputs.cli);
  await step(0,'finish');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'),true);
  assert.ok(await evaluate('document.querySelector("#graph-scroll").scrollWidth > document.querySelector("#graph-scroll").clientWidth'));
  assert.equal(await noOverlap(),true);
  await capture('mobile-cli');

  await click('#canvas-fit');
  const mb=await viewportState();
  const cx=Math.round(mb.x+mb.w*.5), cy=Math.round(mb.y+mb.h*.48);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:cx-37,y:cy,id:1},{x:cx+37,y:cy,id:2}]});
  await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:cx-66,y:cy,id:1},{x:cx+66,y:cy,id:2}]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await until(async()=>(await viewportState()).scale>mb.scale*1.55,'two-finger pinch zooms on mobile');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'),true);
  await capture('canvas-mobile-pinch');

  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('通过：Web、CLI、游戏、20 Agent、同节点收纳、缺失与空记录、精确证据、画布滚轮、锚点、平移、适应、81% 播放逐帧稳定、触屏双指、移动端、离线。' + '\n' + scratch);
} finally {
  socket?.close();
  child.kill();
}
