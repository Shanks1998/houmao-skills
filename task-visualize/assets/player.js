(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const { graph, events, timeline, layout, visuals } = JSON.parse(byId('replay-data').textContent);
  const coverage = { live: '随任务记录', retrospective: '依据历史补建', demo: '模拟任务' };
  const typeNames = { inspect: '勘察', design: '设计', edit: '修改', check: '验证', issue: '问题', decision: '决策', deliver: '交付' };
  const statusNames = { ok: '成功', failed: '失败', running: '进行中', skipped: '已跳过', unknown: '结果未知' };
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const edges = new Map(graph.edges.map(edge => [edge.id, edge]));
  const entities = new Map([...nodes, ...edges]);
  const nodeCards = new Map();
  const stepButtons = [];
  const steps = byId('steps');
  const diagram = byId('graph');
  const graphScroll = byId('graph-scroll');
  const canvas = byId('connections');
  const context = canvas.getContext('2d');
  const motionCanvas = byId('motion');
  const motionContext = motionCanvas.getContext('2d');
  const portContext = byId('port-light').getContext('2d');
  const readout = document.querySelector('.readout .details');
  const diagramColors = getComputedStyle(document.documentElement);
  const routeColor = diagramColors.getPropertyValue('--blue').trim();
  const failureColor = diagramColors.getPropertyValue('--failure').trim();
  const idleCable = diagramColors.getPropertyValue('--cable-idle').trim();
  const doneCable = diagramColors.getPropertyValue('--cable-done').trim();
  const agents = new Map((graph.agents ?? []).map((agent,index) => {
    let hash = 2166136261;
    for (const char of agent.id) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
    const value = hash >>> 0;
    const hue = value % 360;
    const color = 'hsl(' + hue + ' 67% 76%)';
    return [agent.id,{...agent,color,hue,sprite:value % 3,number:index+1}];
  }));
  const lastStep = timeline.length - 1;
  const scopeIndex = timeline.findIndex(entry => entry.kind === 'scope');
  const easeOut = diagramColors.getPropertyValue('--ease-out').trim();
  const easing = new Animation(new KeyframeEffect(null, [], { duration: 1, fill: 'both', easing: easeOut }));
  const stepDuration = 2000;
  const baselinePlaybackRate = 2;
  const baselineDuration = 240;
  const routeDuration = 1160;
  const flowDots = [
    { radius: 3.2, opacity: 1 },
    { radius: 2.8, opacity: 0.86 },
    { radius: 2.4, opacity: 0.72 },
  ];
  const cameraDuration = 240;
  const assemblyDuration = 330;
  const arrivalDuration = 1100;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const seek = byId('seek');
  const progress = seek.parentElement;
  const transportElapsed = byId('transport-elapsed');
  const speed = byId('speed');
  const play = byId('play');
  const back = byId('back');
  const next = byId('next');

  let present = new Set();
  let seen = new Set();
  let position = 0;
  let selectedNode;
  let beforeStep = new Set();
  let playback;
  let scene;
  let followGraph = true;
  let pinnedActivity;
  let detailKey;
  let nodeEffects = [];
  let playing = false;
  let completed = false;
  let rate = baselinePlaybackRate * Number(speed.value);
  let elapsed = 0;
  let settledCardCue;
  let sampledAt;
  let frame;

  function element(tag, className, content) {
    const result = document.createElement(tag);
    if (className) result.className = className;
    if (content !== undefined) result.textContent = content;
    return result;
  }

  function populateList(id, entries) {
    byId(id).replaceChildren(...entries.map(entry => element('li', '', entry)));
  }

  function edgeName(id) {
    const edge = edges.get(id);
    const route = nodes.get(edge.from).label + ' → ' + nodes.get(edge.to).label;
    return edge.label ? route + ' · ' + edge.label : route;
  }

  function entityName(id) {
    return nodes.has(id) ? nodes.get(id).label : edgeName(id);
  }

  function activeEdge(edge, state = present) {
    return state.has(edge.id) && state.has(edge.from) && state.has(edge.to);
  }


  const diagramGlyphs = {
    window: [
      [[4,6],[23.8,5.3],[25,23.5],[4.3,24],[4,6]],
      [[4.6,10],[24,9.5]], [[8,14],[10,13.9]], [[8,18],[17,17.6]],
    ],
    toggle: [
      [[9,9],[21,9],[25,11.5],[25,18.5],[21,21],[9,21],[5,18.5],[5,11.5],[9,9]],
      [[19,11.5],[21.8,13],[22.6,15.1],[21.4,17.6],[19,18.4],[16.4,17],[15.6,14.8],[16.7,12.4],[19,11.5]],
    ],
    button: [[[4.5,9.5],[25.5,9.5],[25.5,20.5],[4.5,20.5],[4.5,9.5]], [[10,15],[20,15]]],
    parser: [
      [[11,6],[8,6],[8,12],[5,15],[8,17.5],[8,24],[11,24]],
      [[19,6],[22,6],[22,12],[25,15],[22,17.5],[22,24],[19,24]],
    ],
    lock: [
      [[7,13],[23,13],[23,24],[7,24],[7,13]], [[10,13],[10,9],[12,6],[18,6],[20,9],[20,13]],
      [[15,17],[15,20.5]],
    ],
    bell: [
      [[5.3,21.5],[7.5,18.6],[8,13.5],[8.4,10.5],[10,7.7],[13.5,5.8],[17.7,6.2],[20,8.9],[21,14.5],[21.8,18.5],[24.2,21.3],[5.3,21.5]],
      [[13,24.5],[14.4,25.9],[16.6,24.6]], [[14.2,5.6],[14.6,3.6]],
    ],
    branch: [
      [[4.5,15.2],[12.4,15],[18.2,8.2],[24.4,8]],
      [[12.4,15],[18.8,22.1],[24.3,22]],
      [[21.4,4.9],[25.4,8],[21.8,11.4]], [[21.5,18.8],[25.4,22],[21.5,25.6]],
    ],
    shield: [
      [[15,4],[24.5,7.6],[22.6,18],[19.5,22.2],[14.4,26],[8.9,21.8],[6.7,18.2],[5.5,8],[15,4]],
      [[10.4,14.9],[13.5,18],[19.6,11.8]],
    ],
    account: [
      [[4.5,7],[24.2,6.4],[25,22.4],[4.8,23.1],[4.5,7]],
      [[12,11],[9.7,11.3],[9,13.2],[10.2,15.1],[12.3,14.6],[13,12.5],[12,11]],
      [[7.9,19.8],[9.4,17.8],[12.9,17.8],[14.2,19.5]], [[16.9,12.3],[22,12]], [[16.9,16.6],[22,16.4]],
    ],
    plane: [
      [[4.2,12],[25.8,4.8],[19.1,25.3],[13.7,18.4],[4.2,12]],
      [[24.8,5.5],[13.7,18.4],[10.9,22.4],[10.7,17.4]],
    ],
    queue: [
      [[5.5,7],[23.6,6.5],[24,12],[5.5,12.6],[5.5,7]],
      [[5.5,14],[23.7,13.5],[24.2,19],[5.8,19.5],[5.5,14]],
      [[6,22.2],[24,21.8]], [[19,9.6],[20.3,9.6]], [[19,16.6],[20.3,16.6]],
    ],
    code: [
      [[10.3,8.5],[3.9,14.7],[10.2,21.4]],
      [[19.8,8.3],[26.1,14.6],[19.6,21.1]],
      [[17,5.8],[13,24.4]],
    ],
    stack: [
      [[4.4,6.9],[24.3,6.4],[25,13.4],[4.4,13.7],[4.4,6.9]],
      [[4.4,16.5],[24.6,16.1],[25.1,23],[4.8,23.9],[4.4,16.5]],
      [[8.1,10.3],[9.7,10.3]], [[8.1,20.2],[9.7,20.1]],
      [[16.2,10.2],[21.2,10.1]], [[16.2,20.1],[21.2,20]],
    ],
    database: [
      [[5.2,8.1],[7,5.9],[11.8,4.7],[17.3,4.4],[22.6,5.5],[24.8,7.8],[22.2,10.1],[17.8,11.1],[11.6,11.1],[7,10.1],[5.2,8.1]],
      [[5.2,8.3],[5.5,22],[7.5,24.4],[12.3,25.6],[17.7,25.4],[22.6,24],[24.2,21.6],[24.7,8.1]],
      [[5.5,15.2],[8.1,17.4],[13.6,18.4],[19.5,18],[24.3,15.2]],
    ],
    file: [
      [[6.9,4.1],[17.7,3.6],[23.9,10.3],[23.8,26],[6.8,26],[6.9,4.1]],
      [[17.3,4],[17.3,10.8],[23.5,10.4]], [[11,15.6],[20,15]], [[11,19.8],[19.5,19.4]],
    ],
    play: [[[8,4.5],[23.4,14.5],[8,25.3],[8,4.5]]],
    pause: [[[8.2,5.5],[8.5,24.2]], [[20.2,5.2],[20.4,24.3]]],
    replay: [
      [[23.9,10],[24.8,15.7],[23.3,21.4],[18.9,24.9],[13.2,25.4],[8.3,22.8],[5.4,18.4],[5.5,13.2],[8.4,8],[13,5.6],[18.3,6.3],[21.8,9.7]],
      [[16.6,10.4],[23.8,10.7],[23.4,3.9]],
    ],
    previous: [[[22.5,5.1],[8.1,14.7],[22.6,24.7],[22.5,5.1]], [[5.2,5.2],[5.5,25]]],
  };
  const filledGlyphs = new Set(['play', 'previous']);

  function drawDiagramIcon(kind, color, className = '') {
    const canvas = element('canvas', ('diagram-icon ' + className).trim());
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = canvas.height = 80;
    const pen = canvas.getContext('2d');
    if (!pen) return canvas;
    pen.scale(80 / 30, 80 / 30);
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    pen.strokeStyle = pen.fillStyle = color;
    pen.lineWidth = kind === 'pause' ? 3.6 : 1.8;
    for (const [index, points] of diagramGlyphs[kind].entries()) {
      const shape = new Path2D();
      shape.moveTo(...points[0]);
      for (const point of points.slice(1)) shape.lineTo(...point);
      if (index === 0 && filledGlyphs.has(kind)) pen.fill(shape);
      else pen.stroke(shape);
    }
    return canvas;
  }

  const roleIcons = { ui:'window', api:'code', service:'stack', data:'database', queue:'queue',
    cli:'code', state:'branch', test:'shield', file:'file', job:'queue', external:'plane' };
  function architectureIcon(item) {
    if (Object.hasOwn(roleIcons, item.kind ?? '')) return roleIcons[item.kind];
    const name = [item.id, item.label, item.path].filter(Boolean).join(' ');
    if (/数据库|存储|database|storage|\.sql\b/i.test(name)) return 'database';
    if (/队列|调度|queue|job/i.test(name)) return 'queue';
    if (/状态|路由|state|router/i.test(name)) return 'branch';
    if (/接口|命令|\b(api|cli)\b/i.test(name)) return 'code';
    if (/界面|页面|客户端|\b(ui|client)\b/i.test(name)) return 'window';
    return 'stack';
  }

  function buildGraph() {
    const container = byId('groups');
    diagram.style.setProperty('--minimum-graph-width', (graph.groups.length * 188 + 28) + 'px');
    diagram.style.setProperty('--minimum-graph-height', (layout.rows.reduce((sum,height)=>sum+height,0)+101) + 'px');
    diagram.style.setProperty('--replay-rows', layout.rows.map(height=>'minmax('+height+'px,1fr)').join(' '));
    if (!graph.nodes.length) {
      container.dataset.empty = '';
      container.append(element('p', 'empty', '当前记录未包含可核实的架构节点。'));
      return;
    }
    const columns = new Map();
    for (const group of graph.groups) {
      const column = element('section', 'group');
      column.dataset.layer = group.id;
      const heading = element('h3', 'group-title');
      heading.id = 'architecture-layer-' + group.id;
      const layerIcon = architectureIcon(group);
      heading.append(drawDiagramIcon(layerIcon, '#a5b9d7', 'layer-heading-icon'), element('span', '', group.label));
      column.setAttribute('aria-labelledby', heading.id);
      column.append(heading);
      columns.set(group.id, column);
      container.append(column);
    }
    for (const node of graph.nodes) {
      const card = element('article', 'node');
      card.dataset.nodeId = node.id;
      card.setAttribute('aria-label', node.label);
      card.dataset.layer = node.group;
      const placement = layout.positions[node.id];
      card.dataset.primary = String(placement.primary);
      card.dataset.workingSlot = String(placement.working);
      card.style.gridRow = placement.row;
      card.style.setProperty("--row-nudge", (placement.nudge ?? 0) + "px");
      const face = element('span', 'brick-face');
      const header = element('button', 'node-head');
      header.type = 'button';
      header.setAttribute('aria-controls', 'node-detail');
      if (node.description) header.setAttribute('aria-description', node.description);
      const signal = element('span', 'node-signal');
      signal.setAttribute('aria-hidden', 'true');
      const emblem = element('span', 'node-emblem');
      emblem.setAttribute('aria-hidden', 'true');
      emblem.append(drawDiagramIcon(architectureIcon(node), '#a5b9d7', 'card-icon'), signal);
      header.append(emblem, element('strong', 'node-label', node.label), element('span', 'node-state'));

      const content = element('span', 'node-content');
      const action = element('span', 'node-action');
      action.append(element('span', 'node-action-kind'), element('span', 'node-operator'));
      const evidence = element('button', 'node-evidence');
      evidence.type = 'button';
      const arrow = element('span', 'node-evidence-arrow', '↗');
      arrow.setAttribute('aria-hidden', 'true');
      const diagram = element('button', 'node-diagram');
      diagram.type = 'button';
      diagram.setAttribute('aria-controls', 'step-context');
      const accessible = element('span', 'visually-hidden');
      accessible.id = 'node-sketch-caption-' + node.id;
      accessible.append(element('span', 'node-purpose', node.description ?? node.path ?? ''),
        element('span', 'node-subject'), element('span', 'node-result'));
      diagram.setAttribute('aria-describedby', accessible.id);
      evidence.append(element('span', 'node-evidence-label'), arrow);
      content.append(action, diagram, evidence, accessible);
      face.append(header, content, element('span', 'node-agents'), element('span', 'work-crews'));
      const hat = element('span', 'hat');
      hat.setAttribute('aria-hidden', 'true');
      const overflow = element('button','crew-overflow');
      overflow.type = 'button';
      overflow.hidden = true;
      overflow.setAttribute('aria-controls','node-detail');
      face.append(hat, overflow);
      card.append(face);
      card.addEventListener('click', input => {
        if (input.target.closest('.crew-overflow')) {
          pausePlayback();
          setSelectedNode(node.id);
          byId('node-crew-list').querySelector('button:not(:disabled)')?.focus({preventScroll:true});
          byId('node-detail').scrollIntoView({block:'nearest'});
        } else if (input.target.closest('.node-evidence, .node-diagram')) openNodeEvidence(node.id);
        else setSelectedNode(selectedNode === node.id ? undefined : node.id);
      });
      columns.get(node.group).append(card);
      nodeCards.set(node.id, card);
    }
  }

  function buildTimeline() {
    timeline.forEach((entry, index) => {
      const item = element('li');
      const button = element('button', 'step');
      button.type = 'button';
      const marker = element('span', 'step-marker', String(index).padStart(2, '0'));
      const text = element('span', 'step-label');
      text.append(element('span', 'step-name', frameTitle(entry)));
      const activity = entry.entries[0];
      const event = activity && events[activity.index];
      const metadata = [
        entry.time?.slice(11, 19),
        entry.parallel > 1 ? `${entry.parallel} 位 Agent 同时施工` : activityLabel(activity),
      ].filter(Boolean).join(' · ');
      text.append(element('span', 'step-caption', metadata));
      if (event?.status && !isWorking(activity)) button.dataset.status = event.status;
      button.append(marker, text);
      button.addEventListener('click', () => jump(index));
      stepButtons.push(button);
      item.append(button);
      steps.append(item);
    });
  }

  function frameTitle(entry) {
    if (entry.kind === 'baseline') return '任务开始前';
    if (entry.kind === 'scope') return '定位本次变更';
    return events[entry.entries[0].index].title;
  }

  function isWorking(activity) {
    return activity?.phase === 'start' || activity?.phase === 'active' || events[activity?.index]?.status === 'running';
  }

  function activityLabel(activity) {
    if (!activity) return '';
    const event = events[activity.index];
    return [agents.get(event.agent)?.label, typeNames[event.type],
      isWorking(activity) ? '施工中' : statusNames[event.status]].filter(Boolean).join(' · ');
  }

  function restoreBaseline() {
    present.clear();
    seen.clear();
    for (const [id, entity] of entities) {
      if (entity.initial !== false) {
        present.add(id);
        seen.add(id);
      }
    }
  }

  function applyChanges(event) {
    for (const id of event.topology?.hide ?? []) present.delete(id);
    for (const id of event.topology?.show ?? []) {
      present.add(id);
      seen.add(id);
    }
  }

  function collectFocus(entry) {
    const targets = new Set(entry.targets?.nodes);
    const links = new Map((entry.targets?.edges ?? []).map(id => [id, {}]));
    const workers = new Map();
    const failures = new Set();
    function markNode(id, agent, failed) {
      targets.add(id);
      if (failed) failures.add(id);
      if (agent) {
        if (!workers.has(id)) workers.set(id, new Map());
        workers.get(id).set(agent.id, agent);
      }
    }
    for (const id of entry.targets?.topology ?? []) {
      if (nodes.has(id)) targets.add(id);
      else links.set(id, {});
    }
    for (const activity of entry.entries) {
      const event = events[activity.index];
      const agent = agents.get(event.agent);
      const working = isWorking(activity);
      const failed = !working && event.status === 'failed';
      const failureNodes = new Set(event.failureNodes ?? []);
      const changed = [...(event.topology?.show ?? []), ...(event.topology?.hide ?? [])];
      const owned = new Set([...(event.changedNodes ?? event.targets ?? []), ...changed.filter(id => nodes.has(id))]);
      const touched = new Set([...(event.targets ?? []), ...(event.changedNodes ?? []), ...(event.links ?? []),
        ...changed]);
      for (const id of touched) {
        if (nodes.has(id)) markNode(id, owned.has(id) ? agent : undefined, failed && failureNodes.has(id));
        else {
          const edge = edges.get(id);
          if (!links.has(id)) links.set(id, { agent, activity });
          markNode(edge.from, owned.size ? undefined : agent, failed && failureNodes.has(edge.from));
          markNode(edge.to, undefined, failed && failureNodes.has(edge.to));
        }
      }
    }
    for (const edge of graph.edges) {
      if (activeEdge(edge, beforeStep) !== activeEdge(edge) && !links.has(edge.id)) links.set(edge.id, {});
    }
    for (const [id] of links) {
      targets.add(edges.get(id).from);
      targets.add(edges.get(id).to);
    }
    return { targets, links, workers, failures };
  }

  function nodeState(id) {
    if (present.has(id)) return '已存在';
    return seen.has(id) ? '已移除' : '待落位';
  }

  function setSelectedNode(id) {
    const previous = selectedNode;
    selectedNode = id;
    updateNodeDetail();
    if (!id && previous) nodeCards.get(previous).querySelector('.node-head').focus();
  }

  function updateNodeDetail() {
    for (const [id, card] of nodeCards) {
      card.querySelector('.node-head').setAttribute('aria-pressed', String(id === selectedNode));
    }
    const detail = byId('node-detail');
    detail.hidden = !selectedNode;
    if (!selectedNode) return;
    const node = nodes.get(selectedNode);
    const connections = graph.edges.filter(edge => activeEdge(edge) && (edge.from === node.id || edge.to === node.id));
    const content = byId('node-detail-text');
    content.replaceChildren(element('strong', '', node.label + ' · ' + nodeState(node.id)));
    for (const line of [node.path, node.description].filter(Boolean)) content.append(element('p', '', line));
    const dependencies = element('details', 'node-dependencies');
    dependencies.open = content.dataset.open === 'true' && content.dataset.node === node.id;
    dependencies.addEventListener('toggle', () => {
      if (dependencies.isConnected) content.dataset.open = String(dependencies.open);
    });
    content.dataset.node = node.id;
    const incoming = connections.filter(edge => edge.to === node.id).length;
    const outgoing = connections.filter(edge => edge.from === node.id).length;
    dependencies.append(element('summary', '', '关联节点与链路'),
      element('p', '', '入链路 ' + incoming + ' · 出链路 ' + outgoing));
    if (connections.length) {
      const list = element('ul');
      list.append(...connections.map(edge => element('li', '', edgeName(edge.id))));
      dependencies.append(list);
    }
    content.append(dependencies);
    renderCrewRoster(node.id);
  }


  // The four columns are poses. Rows are add, edit, remove and check.
  const spritePositions = ['0%', '33.333333%', '66.666667%', '100%'];
  const actionStyles = {
    add: { label: '新增内容', row: 0, duration: 1120 },
    edit: { label: '修改内容', row: 1, duration: 1040 },
    remove: { label: '删除内容', row: 2, duration: 1200 },
    check: { label: '验证', row: 3, duration: 1380 },
    work: { label: '施工中', row: 0, frame: 3 },
    transfer: { label: '转场中', row: 0, frame: 3 },
  };
  const crewViews = new Map();
const crewByNode = new Map();
  let rosterKey = '';

  function renderCrewRoster(id) {
    const roster = byId('node-crew-list');
    const members = crewByNode.get(id) ?? [];
    const key = id + '/' + members.map(member => [member.agent.id,member.index,member.view.action].join(':')).join(',');
    if (key === rosterKey) return;
    rosterKey = key;
    roster.hidden = members.length === 0;
    roster.replaceChildren();
    if (!members.length) return;
    roster.append(element('strong', '', members.length + ' 位 Agent'));
    const list = element('div', 'crew-roster-items');
    for (const {agent,index,view} of members) {
      const entry = element('button','crew-roster-entry');
      entry.type = 'button';
      entry.append(agentLabel(agent), element('span','',actionStyles[view.action]?.label ?? '施工中'));
      if (index === undefined) entry.disabled = true;
      else entry.addEventListener('click', () => openCrewActivity(index));
      list.append(entry);
    }
    roster.append(list);
  }

  function openCrewActivity(index) {
    pausePlayback();
    const current = playback.cues[position].entry;
    for (let step = position; step >= 0; step--) {
      const activity = playback.cues[step].entry.entries.find(item => item.index === index);
      if (!activity) continue;
      pinnedActivity = step === position ? index : undefined;
      renderActivity(current, step === position ? undefined : {activity, cueIndex:step});
      const file = showChanges(!byId('step-code').hidden);
      const detail = byId('evidence-block');
      revealDetails(file || (!detail.hidden ? detail : byId('step-context')));
      return;
    }
  }

  function updateCrewSeats(occupancy) {
    crewByNode.clear();
    for (const [id, card] of nodeCards) {
      const members = occupancy.get(id) ?? [];
      const visible = members.slice(0, 2);
      for (const member of members) member.view.shell.hidden = !visible.includes(member);
      const overflow = card.querySelector('.crew-overflow');
      const rest = Math.max(0,members.length - visible.length);
      const label = '+' + rest;
      overflow.hidden = rest === 0;
      if (rest) {
        if (overflow.textContent !== label) overflow.textContent = label;
        overflow.setAttribute('aria-label','查看此节点的 ' + members.length + ' 位 Agent');
      }
      const multiple = String(members.length > 1);
      if (card.dataset.multiCrew !== multiple) card.dataset.multiCrew = multiple;
      if (members.length) crewByNode.set(id,members);
    }
    if (selectedNode) renderCrewRoster(selectedNode);
  }



  function fileAction(change) {
    if (['add', 'edit', 'remove'].includes(change.operation)) return change.operation;
    let added = false, removed = false, hunk = false;
    for (const line of (change.diff ?? '').split(/\r?\n/)) {
      if (line.startsWith('diff --git ')) hunk = false;
      else if (line.startsWith('@@ ')) hunk = true;
      else if (hunk && line.startsWith('+')) added = true;
      else if (hunk && line.startsWith('-')) removed = true;
      else if (!hunk && line === '--- /dev/null') return 'add';
      else if (!hunk && line === '+++ /dev/null') return 'remove';
    }
    if (added && removed) return 'edit';
    if (added) return 'add';
    if (removed) return 'remove';
    return undefined;
  }

  function changesForNode(event, id, assigned) {
    const nodePath = (nodes.get(id)?.path ?? '').replace(/\\/g, '/').replace(/\/$/, '');
    return (event.changes ?? []).filter(change => {
      const path = change.path.replace(/\\/g, '/');
      return change.nodes ? change.nodes.includes(id)
        : assigned.size === 1 || (nodePath && (path === nodePath || path.startsWith(nodePath + '/')));
    });
  }

  function nodeWork(event, id, assigned, changes = changesForNode(event, id, assigned)) {
    if (event.type === 'check' || event.type === 'inspect') return ['check'];
    const kinds = new Set();
    if (event.topology?.show?.includes(id)) kinds.add('add');
    if (event.topology?.hide?.includes(id)) kinds.add('remove');
    for (const change of changes) {
      const kind = fileAction(change);
      if (kind) kinds.add(kind);
    }
    return kinds.size ? [...kinds] : ['work'];
  }

  function eventNodeCards(event, index) {
    const compiled = visuals[index];
    if (!['edit', 'check', 'issue'].includes(event.type) && !Object.keys(compiled).length) return [];
    const topology = [...(event.topology?.show ?? []), ...(event.topology?.hide ?? [])].filter(id => nodes.has(id));
    const assigned = new Set(event.type === 'edit'
      ? [...(event.changedNodes ?? event.targets ?? []), ...topology]
      : [...(event.targets ?? []), ...(event.failureNodes ?? []), ...Object.keys(compiled), ...topology]);
    return [...assigned].filter(id => nodes.has(id)).map(id => {
      const changes = changesForNode(event, id, assigned);
      const visual = compiled[id];
      const source = visual?.source;
      const change = source?.path ? event.changes?.find(file => file.path === source.path)
        : source?.evidenceIndex === undefined ? changes.find(file => file.diff) ?? changes[0] : undefined;
      const kinds = nodeWork(event, id, assigned, changes);
      const actionKind = event.type === 'edit'
        ? kinds.length === 1 && ['add', 'remove'].includes(kinds[0]) ? kinds[0] : 'edit'
        : event.type;
      const note = event.nodeNotes?.[id];
      const action = note?.action ?? ({ add: '新增', edit: '修改', remove: '删除' }[actionKind] ?? typeNames[event.type]);
      return [id, {
        action, actionKind, agent: agents.get(event.agent),
        subject: note?.subject ?? change?.path.split(/[\\/]/).at(-1) ?? event.title,
        technical: note?.technical ?? Boolean(change),
        working: note?.working ?? (event.type === 'edit' ? '正在处理此节点的变更。' : '正在核对结果。'),
        result: note?.result ?? change?.summary ?? event.summary,
        failed: event.status === 'failed' && (event.failureNodes?.includes(id) ?? true),
        change,
        hasEvidence: Boolean(event.evidence?.length),
        status: event.status,
        visual,
        evidenceIndex: source?.evidenceIndex,
      }];
    });
  }

  const miniViews = new Map();

  function cueMotion(view, target, keyframes, duration, delay = 0) {
    const animation = new Animation(new KeyframeEffect(target, keyframes, { duration, fill: 'both' }));
    view.effects.push({ animation, duration, delay });
  }

  function miniToken(token, working, retained = false) {
    const part = element('span', 'mini-token');
    const tone = working ? token.change ? 'planned' : token.tone || token.pending ? 'working' : undefined : token.tone;
    if (tone) part.dataset.tone = tone;
    if (token.mono) part.dataset.mono = 'true';
    if (token.change) part.dataset.change = 'true';
    if (token.icon && diagramGlyphs[token.icon]) part.append(drawDiagramIcon(token.icon, '#b0c5ec', 'mini-icon'));
    const label = working ? token.pending ?? token.label : token.label;
    if (label) part.append(element('span', 'mini-token-label', label));
    const mark = { ok: '✓', failed: '×', remove: '−' }[tone];
    if (mark && !retained) part.append(element('span', 'mini-mark', mark));
    return part;
  }

  function miniConnector(className = 'mini-connector') {
    const connector = element('span', className);
    connector.append(element('span', 'mini-pulse'));
    return connector;
  }

  function miniLine(tokens, working) {
    const row = element('span', 'mini-line');
    for (const [index, token] of tokens.entries()) {
      if (index) row.append(miniConnector());
      row.append(miniToken(token, working));
    }
    return row;
  }

  function miniTable(spec, working) {
    const table = element('span', 'mini-table');
    const row = element('span', 'mini-table-row');
    row.dataset.field = working && spec.change ? 'planned' : 'target';
    if (spec.change) row.dataset.change = 'true';
    const icon = spec.change ? element('span', 'mini-field-icon', '+')
      : drawDiagramIcon('database', '#a7bfe9', 'mini-icon');
    const value = element('span', 'mini-table-value', working ? spec.pending ?? '…' : spec.tag);
    if (!working) {
      value.dataset.tone = spec.tone;
      if (spec.tone === 'ok') value.append(element('span', 'mini-mark', '✓'));
    }
    row.append(icon, element('code', '', spec.field), value);
    table.append(row);
    return table;
  }

  function buildMiniBoard(spec, working) {
    const board = element('span', 'mini-board');
    board.setAttribute('aria-hidden', 'true');
    if (spec.kind === 'table') {
      board.append(miniTable(spec, working));
    } else if (spec.kind === 'merge') {
      const merge = element('span', 'mini-merge');
      const inputs = element('span', 'mini-inputs');
      inputs.append(...spec.inputs.map(token => miniToken(token, working)));
      merge.append(inputs, miniConnector('mini-fork'), miniToken(spec.output, working));
      board.append(merge);
    } else {
      if (spec.kind === 'rows') board.classList.add('mini-rows');
      for (const row of (working && spec.workingRows ? spec.workingRows : spec.rows)) {
        board.append(miniLine(row, working));
      }
    }
    if (spec.retired && !working) {
      const retired = miniToken({ ...spec.retired, tone: 'remove' }, false, true);
      retired.classList.add('mini-retired');
      board.append(retired);
    }
    return board;
  }

  function renderMiniDiagram(card, record) {
    const diagram = card.querySelector('.node-diagram');
    const id = card.dataset.nodeId;
    const entry = record?.card;
    const working = isWorking(record?.activity);
    const key = record ? record.activity.index + ':' + working : 'idle';
    diagram.disabled = !entry || working;
    if (diagram.disabled) diagram.removeAttribute('title');
    if (miniViews.get(id)?.key === key) return;
    for (const { animation } of miniViews.get(id)?.effects ?? []) animation.cancel();
    if (!record) {
      diagram.replaceChildren();
      miniViews.delete(id);
      return;
    }
    const fallback = { kind: 'flow', rows: [[{
      label: entry.subject, mono: entry.technical, icon: entry.change ? 'file' : undefined,
      tone: entry.failed ? 'failed' : entry.actionKind === 'remove' ? 'remove'
        : entry.actionKind === 'check' && entry.status === 'ok' ? 'ok' : undefined,
      change: entry.actionKind === 'add' || entry.actionKind === 'edit',
    }]] };
    const spec = entry?.visual ?? fallback;
    const board = buildMiniBoard(spec, working);
    diagram.replaceChildren(board);
    const view = { key, effects: [], start: playback.cues[record.cueIndex].at };
    miniViews.set(id, view);
    const delay = working ? 0 : spec.delay ?? 0;
    const pulses = [...board.querySelectorAll('.mini-pulse')];
    for (const [index, pulse] of pulses.entries()) {
      cueMotion(view, pulse, [
        { left: '0%', opacity: 0 }, { opacity: .95, offset: .22 },
        { opacity: .78, offset: .78 }, { left: '100%', opacity: 0 },
      ], 260, delay + index * 145);
    }
    if (working) return;
    for (const part of board.querySelectorAll('[data-change="true"]')) {
      const initial = entry.actionKind === 'add'
        ? { opacity: .34, transform: 'translateX(-7px)', borderColor: '#719ae24d' }
        : { opacity: .44, transform: 'translateY(-2px)' };
      cueMotion(view, part, [initial, { opacity: 1, transform: 'none' }], 330, delay);
    }
    for (const mark of board.querySelectorAll('.mini-mark')) {
      cueMotion(view, mark, [
        { opacity: 0, transform: 'scale(.66)' },
        { opacity: 1, transform: 'scale(1.12)', offset: .72 },
        { opacity: 1, transform: 'none' },
      ], 220, delay + Math.max(110, pulses.length * 145));
    }
    const retired = board.querySelector('.mini-retired');
    if (retired) cueMotion(view, retired, [
      { opacity: .9, transform: 'translate(-50%, 4px)' },
      { opacity: .7, transform: 'translate(-50%, 0)', offset: .35 },
      { opacity: 0, transform: 'translate(-50%, -8px)' },
    ], 490);
    if (entry.actionKind === 'remove') {
      const part = board.querySelector('[data-tone="remove"]');
      if (part) cueMotion(view, part, [
        { opacity: 1, transform: 'none' }, { opacity: .62, transform: 'scale(.92)' },
      ], 310);
    }
  }

  function renderMiniMotion(still) {
    for (const view of miniViews.values()) {
      for (const { animation, duration, delay } of view.effects) {
        const time = still ? duration : Math.max(0, Math.min(duration, elapsed - view.start - delay));
        if (animation.currentTime !== time) animation.currentTime = time;
      }
    }
  }

  function renderNodeCard(card, record) {
    const working = isWorking(record?.activity);
    const entry = record?.card;
    const action = card.querySelector('.node-action');
    const subject = card.querySelector('.node-subject');
    const result = card.querySelector('.node-result');
    const evidence = card.querySelector('.node-evidence');
    const diagram = card.querySelector('.node-diagram');
    card.dataset.cardLayout = cardLayout(record);
    card.querySelector('.node-content').hidden = !record;
    renderMiniDiagram(card, record);
    diagram.setAttribute('aria-label', card.getAttribute('aria-label') + '示意图');
    card.querySelector('.node-purpose').hidden = Boolean(entry);
    action.hidden = subject.hidden = result.hidden = !entry;
    evidence.hidden = !entry || working;
    card.dataset.cardAction = entry?.actionKind ?? '';
    card.dataset.cardStatus = working ? 'running' : entry?.failed ? 'failed' : '';
    if (!entry) return;
    action.firstElementChild.textContent = entry.action;
    const byline = [entry.agent?.label, working ? '进行中' : ''].filter(Boolean);
    action.lastElementChild.textContent = byline.length ? ' · ' + byline.join(' · ') : '';
    subject.textContent = entry.subject;
    subject.title = entry.subject;
    subject.dataset.technical = String(entry.technical);
    result.textContent = working ? entry.working : entry.result;
    result.title = result.textContent;
    subject.textContent += '。';
    if (working) return;
    const label = entry.change?.diff ? '查看 diff' : entry.change ? '查看文件'
      : ['check', 'issue'].includes(entry.actionKind) ? '查看验证详情' : '查看步骤';
    evidence.querySelector('.node-evidence-label').textContent = label;
    const accessibleLabel = label + ' · ' + (entry.change?.path ?? entry.subject);
    evidence.setAttribute('aria-label', accessibleLabel);
    evidence.title = accessibleLabel;
    diagram.title = [accessibleLabel, entry.subject].join(' · ');
    diagram.setAttribute('aria-label', accessibleLabel);
  }

  const crewVisitTime = 900;
  const crewTransferTime = 1120;

  function crewJobs(cues, operations) {
    const jobs = [];
    for (const [index, operation] of operations) {
      const event = events[index];
      const agent = agents.get(event.agent);
      if (!agent) continue;
      const { start, finish } = operation;
      const begin = start ?? finish;
      if (begin === undefined) continue;
      const point = start === undefined && event.type === 'edit';
      const topology = [...(event.topology?.show ?? []), ...(event.topology?.hide ?? [])];
      const structural = new Set(topology.filter(id => nodes.has(id)));
      const assigned = new Set([
        ...(start !== undefined || point ? (event.changedNodes ?? event.targets ?? []) : []),
        ...structural,
      ].filter(id => nodes.has(id)));
      const visits = [];
      for (const id of assigned) {
        const actions = nodeWork(event, id, assigned);
        if (start !== undefined || point || actions.some(action => action === 'add' || action === 'remove')) {
          visits.push({ id, actions });
        }
      }
      if (!visits.length) continue;
      jobs.push({
        index, agent, begin, finish, visits, point, structural,
        stop: start === undefined ? begin + 1 : finish ?? cues.length,
      });
    }
    return jobs.sort((a, b) => a.begin - b.begin || a.stop - b.stop);
  }

  function planCrewTransfers(cues, jobs, end) {
    const previousJob = new Map();
    for (const job of jobs) {
      const cue = cues[job.begin];
      const plan = (from, id) => ({ from, id, duration: crewTransferTime });
      job.transfers = job.visits.slice(1).map((visit, index) => plan(job.visits[index].id, visit.id));
      job.transferTime = job.transfers.reduce((total, move) => total + move.duration, 0);
      const previous = previousJob.get(job.agent.id);
      const from = previous?.visits.at(-1).id;
      if (from && from !== job.visits[0].id) {
        job.handoff = plan(from, job.visits[0].id);
        const tail = previous.stop === previous.finish && previous.structural.has(from)
          ? assemblyDuration + routeDuration + 210 : 0;
        const gap = Math.max(0, cue.at - (cues[previous.stop]?.at ?? end) - tail);
        job.handoffTime = Math.max(0, job.handoff.duration - gap);
        job.handoffBeforeCue = previous.stop < job.begin;
      }
      previousJob.set(job.agent.id, job);
    }
  }

  function fitCrewTime(cues, jobs, end) {
    const durations = cues.map((cue, index) => (cues[index + 1]?.at ?? end) - cue.at);
    for (const job of jobs) {
      if (job.handoffBeforeCue && job.handoffTime) {
        durations[job.begin - 1] += job.handoffTime;
        job.handoffTime = 0;
      }
    }
    const batches = [];
    const lastBatch = new Map();
    for (const job of jobs) {
      let batch = lastBatch.get(job.agent.id);
      if (!batch || job.begin >= batch.stop) {
        batch = { begin: job.begin, stop: job.stop, jobs: [], budget: 0 };
        batches.push(batch);
        lastBatch.set(job.agent.id, batch);
      }
      job.budget = job.visits.length * crewVisitTime + job.transferTime + (job.handoffTime ?? 0);
      batch.jobs.push(job);
      batch.stop = Math.max(batch.stop, job.stop);
      batch.budget += job.budget;
    }
    for (const batch of batches) {
      const duration = durations.slice(batch.begin, batch.stop).reduce((sum, time) => sum + time, 0);
      durations[batch.stop - 1] += Math.max(0, batch.budget - duration);
    }
    let at = 0;
    for (const [index, cue] of cues.entries()) {
      cue.at = at;
      at += durations[index];
    }
    // Serialize overlapping intervals for the same Agent within their shared playback window.
    for (const batch of batches) {
      const from = cues[batch.begin].at;
      const to = cues[batch.stop]?.at ?? at;
      let start = from;
      let used = 0;
      for (const [index, job] of batch.jobs.entries()) {
        used += job.budget;
        const following = batch.jobs[index + 1];
        const ideal = from + (to - from) * used / batch.budget;
        const stop = following
          ? Math.min(to - (batch.budget - used), Math.max(ideal, cues[following.begin].at))
          : to;
        job.startAt = start;
        job.stopAt = stop;
        start = stop;
      }
    }
    return at;
  }

  function compileCrew(cues, jobs, end) {
    const schedules = new Map();
    for (const job of jobs) {
      const { index: jobIndex, agent, visits, transfers, transferTime, handoff, structural, finish, point } = job;
      const schedule = schedules.get(agent.id) ?? { agent, segments: [] };
      schedules.set(agent.id, schedule);
      const segments = schedule.segments;
      const stop = job.stopAt;
      let start = job.startAt;
      const previous = segments.at(-1);
      if (previous?.end > start) previous.end = start;
      if (previous && handoff) {
        const departure = Math.max(previous.end, start - handoff.duration);
        const latestArrival = stop - visits.length * crewVisitTime - transferTime;
        const arrival = Math.min(departure + handoff.duration, Math.max(start, latestArrival));
        if (arrival > departure) {
          segments.push({ ...handoff, start: departure, end: arrival, index:jobIndex });
          start = Math.max(start, arrival);
        }
      }
      const dwell = (stop - start - transferTime) / visits.length;
      for (const [index, visit] of visits.entries()) {
        if (index > 0) {
          const transfer = transfers[index - 1];
          segments.push({ ...transfer, start, end: start + transfer.duration, index:jobIndex });
          start += transfer.duration;
        }
        const finishAt = index === visits.length - 1 ? stop : start + dwell;
        segments.push({ ...visit, start, end: finishAt, follow: visits.length > 1, index:jobIndex });
        start = finishAt;
      }
      const finalVisit = segments.at(-1);
      if (stop === cues[finish]?.at && structural.has(finalVisit.id)) {
        finalVisit.end = Math.min(end, finalVisit.end + assemblyDuration + routeDuration + 210);
      } else if (job.begin === finish && !point && visits.length === 1) {
        finalVisit.end = Math.min(finalVisit.end, finalVisit.start + assemblyDuration + routeDuration + 210);
      }
    }
    return schedules;
  }

  function workerView(agent) {
    let view = crewViews.get(agent.id);
    if (view) return view;
    const shell = element('span', 'work-badge');
    shell.dataset.agent = agent.id;
    shell.dataset.sprite = agent.sprite;
    shell.style.setProperty('--agent-hue', agent.hue + 'deg');
    shell.style.setProperty('--worker-color',agent.color);
    const avatar = element('span', 'work-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const sprite = element('span', 'work-pose');
    const smoke = element('span', 'work-smoke');
    smoke.hidden = true;
    const puffs = smokePuffs.map(puff => {
      const cloud = element('span', 'smoke-puff');
      cloud.style.width = (puff.size * 100) + '%';
      smoke.append(cloud);
      return cloud;
    });
    shell.style.setProperty('--smoke-color', agent.color);
    avatar.append(sprite, smoke, element('span','work-identity',String(agent.number)));
    const label = element('span', 'work-label');
    shell.append(avatar, label);
    view = { shell, sprite, label, smoke, puffs };
    crewViews.set(agent.id, view);
    return view;
  }

  function setWorkerAction(view, agent, action) {
    if (view.action === action) return;
    const label = actionStyles[action].label;
    view.action = action;
    view.shell.dataset.action = action;
    view.label.textContent = label;
    view.shell.title = agent.label + ' · ' + label;
    view.shell.setAttribute('aria-label', view.shell.title);
  }

  function paintWorker(view, row, frame) {
    const cell = row * spritePositions.length + frame;
    if (view.cell !== cell) {
      view.cell = cell;
      view.sprite.style.backgroundPosition = spritePositions[frame] + ' ' + spritePositions[row];
    }
  }


  function renderWorkerSprite(view, agent, action, within, span, still, stow = false) {
    setWorkerAction(view, agent, action);
    if (view.shell.dataset.motion) {
      delete view.shell.dataset.motion;
      view.smoke.hidden = true;
      view.sprite.style.opacity = '';
      view.sprite.style.transform = '';
    }
    const style = actionStyles[action];
    const cycle = Math.min(span, style.duration ?? span);
    const frame = style.frame ?? (still ? 1 : Math.floor((within % cycle) / cycle * spritePositions.length));
    if (stow) paintWorker(view, 0, 3);
    else paintWorker(view, style.row, frame);
  }

  function smoothStep(fraction) {
    const t = Math.max(0, Math.min(1, fraction));
    return t * t * (3 - 2 * t);
  }

  const smokePuffs = [
    { x: -.46, y: .05, size: .53, delay: .04 },
    { x: .47, y: -.03, size: .55, delay: .09 },
    { x: -.31, y: -.33, size: .64, delay: .05 },
    { x: .22, y: -.39, size: .68, delay: .01 },
    { x: -.05, y: -.13, size: .83, delay: 0 },
    { x: .33, y: .17, size: .48, delay: .08 },
    { x: -.18, y: .21, size: .49, delay: .10 },
    { x: -.64, y: -.27, size: .21, delay: .14 },
    { x: .66, y: -.49, size: .17, delay: .18 },
  ];

  function drawCrewSmoke(view, progress) {
    view.smoke.hidden = false;
    for (const [index, puff] of smokePuffs.entries()) {
      const time = (progress - puff.delay) / (1 - puff.delay);
      const grow = smoothStep(time / .32);
      const drift = smoothStep(time);
      const spread = .42 + drift * .72;
      const x = (puff.x * spread).toFixed(3);
      const y = (puff.y * spread - drift * .17).toFixed(3);
      const scale = .38 + grow * .65 + drift * .20;
      const alpha = grow * (1 - smoothStep((time - .42) / .58));
      const style = view.puffs[index].style;
      style.opacity = alpha.toFixed(3);
      style.transform = 'translate(calc(-50% + var(--worker-size) * ' + x +
        '), calc(-50% + var(--worker-size) * ' + y + ')) scale(' + scale.toFixed(3) + ')';
    }
  }

  function placeWorker(view, id) {
    const seat = nodeCards.get(id).querySelector('.work-crews');
    if (view.shell.parentElement !== seat) seat.append(view.shell);
  }

  function renderCrewTransfer(view, agent, segment, progress) {
    const id = progress < .5 ? segment.from : segment.id;
    placeWorker(view, id);
    setWorkerAction(view, agent, 'transfer');
    paintWorker(view, 0, 3);

    let phase, opacity, scale, offset;
    if (progress < .45) {
      const time = progress / .45;
      const vanish = smoothStep((time - .16) / .48);
      phase = 'vanish';
      opacity = 1 - vanish;
      scale = 1 - vanish * .12;
      offset = -3 * vanish;
      drawCrewSmoke(view, time);
    } else if (progress >= .55) {
      const time = (progress - .55) / .45;
      const appear = smoothStep((time - .18) / .63);
      phase = 'appear';
      opacity = appear;
      scale = .89 + appear * .11;
      offset = -4 * (1 - appear);
      drawCrewSmoke(view, time);
    } else {
      phase = 'between';
      opacity = 0;
      scale = 1;
      offset = 0;
      view.smoke.hidden = true;
    }
    view.shell.dataset.motion = phase;
    view.sprite.style.opacity = opacity.toFixed(3);
    view.sprite.style.transform = 'translateY(' + offset.toFixed(2) + 'px) scale(' + scale.toFixed(3) + ')';
    return id;
  }

  function renderCrew(cue, time, still) {
    const occupied = new Set();
    const occupancy = new Map();
    function add(id,agent,view,index) {
      if (!occupancy.has(id)) occupancy.set(id,[]);
      occupancy.get(id).push({agent,view,index});
    }
    const workStops = [];
    let transferFocus;
    for (const { agent, segments } of playback.crew.values()) {
      const segmentIndex = segments.findIndex(part => time >= part.start && time < part.end);
      const segment = segments[segmentIndex];
      if (!segment) {
        crewViews.get(agent.id)?.shell.remove();
        continue;
      }
      const view = workerView(agent);
      const span = segment.end - segment.start;
      const age = time - segment.start;
      if (segment.from && !still) {
        const id = renderCrewTransfer(view, agent, segment, age / span);
        transferFocus ??= scene.boxes.get(id);
        add(id,agent,view,segment.index);
        continue;
      }
      const id = segment.from && age < span / 2 ? segment.from : segment.id;
      placeWorker(view, id);
      occupied.add(id);
      add(id,agent,view,segment.index);
      if (segment.follow) workStops.push(scene.boxes.get(id));
      if (segment.from) renderWorkerSprite(view, agent, 'transfer', 0, span, true);
      else {
        const slotLength = span / segment.actions.length;
        const slot = Math.min(segment.actions.length - 1, Math.floor(age / slotLength));
        const next = segments[segmentIndex + 1];
        const stow = !still && next?.from && span - age <= Math.min(135, span * .17);
        renderWorkerSprite(view, agent, segment.actions[slot], age - slot * slotLength, slotLength, still, stow);
      }
    }
    for (const [id, button] of nodeCards) {
      const working = occupied.has(id) && cue.working.has(id);
      if (button.dataset.building !== String(working)) button.dataset.building = String(working);
      const caption = button.querySelector('.node-state');
      const state = button.dataset.failed === 'true' ? '失败'
        : working ? '施工中' : present.has(id) ? (cue.working.has(id) ? '进行中' : '就绪') : nodeState(id);
      if (caption.textContent !== state) caption.textContent = state;
    }
    updateCrewSeats(occupancy);
    return { transferFocus, workStops };
  }

  function compilePlayback() {
    const cues = [];
    const operations = new Map();
    const completedNodes = new Set();
    const connected = new Set();
    const lastNodeActivity = new Map();
    const eventCards = events.map(eventNodeCards);
    restoreBaseline();
    let at = 0;
    for (const [index, entry] of timeline.entries()) {
      beforeStep = new Set(present);
      for (const recorded of entry.applied) {
        const event = events[recorded];
        if (event.status === 'running') continue;
        applyChanges(event);
        if (event.type === 'edit') {
          for (const id of event.changedNodes ?? event.targets ?? []) completedNodes.add(id);
        }
        for (const id of event.topology?.show ?? []) {
          if (edges.has(id)) connected.add(id);
          if (nodes.has(id)) completedNodes.add(id);
        }
        for (const id of event.topology?.hide ?? []) {
          completedNodes.delete(id);
          connected.delete(id);
        }
      }
      const focus = collectFocus(entry);
      const working = new Set();
      const starting = new Set();
      const currentNodeActivity = new Map();
      for (const activity of entry.entries) {
        for (const [id, card] of eventCards[activity.index]) {
          const cueIndex = isWorking(activity) ? operations.get(activity.index)?.start ?? index : index;
          const record = { activity, card, cueIndex };
          if (!currentNodeActivity.has(id)) currentNodeActivity.set(id, record);
          if (!isWorking(activity)) lastNodeActivity.set(id, record);
        }
        const event = events[activity.index];
        const assigned = event.changedNodes ?? event.targets ?? [];
        if (isWorking(activity)) for (const id of assigned) working.add(id);
        if (activity.phase === 'start') for (const id of assigned) starting.add(id);
        if (!operations.has(activity.index)) operations.set(activity.index, {});
        const operation = operations.get(activity.index);
        if (activity.phase === 'start') operation.start = index;
        if (!isWorking(activity)) operation.finish = index;
      }
      const directChanges = new Set([...(entry.targets?.nodes ?? []),
        ...(entry.targets?.topology ?? []).filter(id => nodes.has(id))]);
      const entering = new Set([...present].filter(id => nodes.has(id) && !beforeStep.has(id)));
      const leaving = new Set([...beforeStep].filter(id => nodes.has(id) && !present.has(id)));
      const added = graph.edges.filter(edge => activeEdge(edge) && !activeEdge(edge, beforeStep));
      const removed = graph.edges.filter(edge => !activeEdge(edge) && activeEdge(edge, beforeStep));
      cues.push({
        at, entry, focus, working, starting, directChanges, entering, leaving, added, removed,
        nodeActivity: new Map([...lastNodeActivity, ...currentNodeActivity]),
        present: new Set(present), seen: new Set(seen), before: beforeStep,
        completedNodes: new Set(completedNodes), connected: new Set(connected),
      });
      at += index === 0 ? (scopeIndex >= 0 ? 1250 : baselineDuration) : stepDuration;
    }

    const jobs = crewJobs(cues, operations);
    planCrewTransfers(cues, jobs, at);
    at = fitCrewTime(cues, jobs, at);
    const routes = [];
    for (const [id, operation] of operations) {
      const event = events[id];
      const start = cues[operation.start];
      const finish = cues[operation.finish];
      if (start && !isLocalHandoff(event, cues[operation.start - 1])) {
        const links = (event.links ?? []).filter(id => activeEdge(edges.get(id), start.present));
        if (links.length) routes.push({ links,
          start: start.at + 90, end: Math.max(start.at + 440, (finish?.at ?? at) - 110) });
      }
      if (finish) {
        const changed = new Set(event.topology?.show);
        const links = finish.added.filter(edge => changed.has(edge.id)).map(edge => edge.id);
        if (links.length) routes.push({ links,
          start: finish.at + assemblyDuration, end: finish.at + assemblyDuration + routeDuration + 210 });
      }
    }
    return { cues, routes, end: at, crew: compileCrew(cues, jobs, at) };
  }

  function isLocalHandoff(event, previous) {
    if (event.type !== 'check' || event.targets?.length !== 1 || !previous) return false;
    return previous.added.some(edge => edge.to === event.targets[0] && event.links?.includes(edge.id));
  }

  function cueIndexAt(time) {
    let left = 0, right = lastStep;
    while (left < right) {
      const mid = Math.ceil((left + right) / 2);
      if (playback.cues[mid].at <= time) left = mid;
      else right = mid - 1;
    }
    return left;
  }

  function applyCue(index) {
    const cue = playback.cues[index];
    const { targets, workers, failures } = cue.focus;
    stepButtons[position].removeAttribute('aria-current');
    position = index;
    present = cue.present;
    seen = cue.seen;
    beforeStep = cue.before;
    for (const [id, button] of nodeCards) {
      button.dataset.present = String(present.has(id));
      button.dataset.visible = String(seen.has(id) || targets.has(id));
      button.dataset.active = String(targets.has(id));
      button.dataset.scope = String(cue.directChanges.has(id));
      button.dataset.new = String(cue.entering.has(id));
      button.dataset.removed = String(cue.leaving.has(id));
      button.dataset.failed = String(failures.has(id));
      button.dataset.completed = String(cue.completedNodes.has(id) && present.has(id));
      renderNodeCard(button, cue.nodeActivity.get(id));
      const owners = [...(workers.get(id)?.values() ?? [])];
      button.style.setProperty('--agent-accent', owners[0]?.color ?? routeColor);
      const labels = button.querySelector('.node-agents');
      const ownerKey = owners.map(agent => agent.id).join('\u0001');
      if (labels.dataset.owners !== ownerKey) {
        labels.dataset.owners = ownerKey;
        labels.replaceChildren(...owners.map(agentLabel));
      }
    }
    if (selectedNode && !seen.has(selectedNode) && !targets.has(selectedNode)) selectedNode = undefined;
    updateNodeDetail();
    renderActivity(cue.entry);
    byId('overview').setAttribute('aria-pressed', String(index === 0));
    byId('scope').setAttribute('aria-pressed', String(index === scopeIndex));
    stepButtons[index].setAttribute('aria-current', 'step');
    revealStep(stepButtons[index]);
    seek.setAttribute('aria-valuetext', '第 ' + index + ' 步，' + frameTitle(cue.entry));
    byId('counter').value = [index, lastStep].map(value => String(value).padStart(2, '0')).join(' / ');
    back.disabled = index === 0;
    next.disabled = index === lastStep;
    resetNodeEffects(cue);
  }

  function resetNodeEffects(cue) {
    for (const { animation } of nodeEffects) animation.cancel();
    nodeEffects = [];
    if (reducedMotion.matches) return;
    function add(target, keyframes, duration, delay = 0) {
      const animation = new Animation(new KeyframeEffect(target, keyframes, { duration, fill: 'both', easing: easeOut }));
      nodeEffects.push({ animation, begin: cue.at + delay, duration });
    }
    for (const id of cue.starting) {
      add(nodeCards.get(id).querySelector('.hat'), [
        { transform: 'translateY(-5px) rotate(-13deg)', opacity: .3 },
        { transform: 'translateY(1px) rotate(4deg)', opacity: 1, offset: .62 },
        { transform: 'none', opacity: 1 },
      ], 220);
    }
    let delay = 0;
    for (const id of cue.entering) {
      add(nodeCards.get(id).querySelector('.brick-face'), [
        { opacity: .54 },
        { opacity: 1 },
      ], 260, delay);
      delay = Math.min(delay + 34, 68);
    }
  }

  function agentLabel(agent) {
    const label = element('span', 'agent-label', agent.label);
    label.style.setProperty('--agent-accent', agent.color);
    return label;
  }

  function openNodeEvidence(id) {
    const record = playback.cues[position].nodeActivity.get(id);
    if (!record || isWorking(record.activity)) return;
    pausePlayback();
    const current = playback.cues[position].entry;
    const active = current.entries.find(activity => activity.index === record.activity.index && !isWorking(activity));
    pinnedActivity = active?.index;
    renderActivity(current, active ? undefined : record);

    const summary = byId('step-context');
    summary.open = true;
    const path = record.card.change?.path;
    const file = path && [...byId('change-files').children].find(item => item.dataset.path === path);
    if (file) showChanges(true, path);
    const evidence = byId('evidence-block');
    revealDetails(file || (record.card.hasEvidence ? evidence : summary));
    const item = byId('step-evidence').children[record.card.evidenceIndex];
    if (item && !file) {
      item.tabIndex = -1;
      item.focus({preventScroll:true});
      item.scrollIntoView({block:'nearest'});
    }
  }

  function restoreCurrentActivity() {
    if (!byId('return-to-step').hidden) renderActivity(playback.cues[position].entry);
  }

  function renderActivity(entry, archived) {
    const area = byId('activity');
    const choices = byId('activity-steps');
    area.hidden = entry.entries.length < 2;
    byId('activity-summary').textContent = entry.parallel > 1
      ? entry.parallel + ' 位 Agent 同时施工' : '当前时刻的步骤';
    const selected = archived ? undefined : entry.entries.find(item => item.index === pinnedActivity) ?? entry.entries[0];
    byId('return-to-step').hidden = !archived;
    if (pinnedActivity !== selected?.index) pinnedActivity = undefined;
    const buttons = entry.entries.map(activity => {
      const button = element('button', 'activity-step');
      button.type = 'button';
      button.append(element('strong', '', events[activity.index].title),
        element('span', '', activityLabel(activity)));
      const agent = agents.get(events[activity.index].agent);
      button.style.setProperty('--agent-accent', agent?.color ?? routeColor);
      button.addEventListener('click', () => {
        pausePlayback();
        pinnedActivity = activity.index;
        byId('return-to-step').hidden = true;
        for (const choice of buttons) choice.setAttribute('aria-pressed', String(choice === button));
        selectActivity(entry, activity);
        const focus = collectFocus({ entries: [activity] });
        revealTargets(focus.targets);
      });
      button.setAttribute('aria-pressed', String(activity === selected));
      return button;
    });
    choices.replaceChildren(...buttons);
    if (archived) selectActivity(playback.cues[archived.cueIndex].entry, archived.activity);
    else selectActivity(entry, selected);
  }

  function selectActivity(entry, activity) {
    const key = activity ? activity.index + ':' + (isWorking(activity) ? 'work' : 'done') : entry.kind;
    if (key === detailKey) return;
    detailKey = key;
    updateEventDetail(entry, activity);
    readout.scrollTop = 0;
  }

  function updateEventDetail(entry, activity) {
    const event = activity && events[activity.index];
    const working = isWorking(activity);
    const changes = event?.changes ?? [];
    const type = byId('step-type');
    type.textContent = event ? [typeNames[event.type], working ? '施工中' : statusNames[event.status]].filter(Boolean).join(' · ')
      : entry.kind === 'scope' ? '变更范围' : '架构基线';
    type.dataset.status = working ? 'running' : event?.status ?? '';
    const agent = agents.get(event?.agent);
    byId('step-agent').hidden = !agent;
    byId('step-agent').replaceChildren(...(agent ? [agentLabel(agent)] : []));
    const timestamp = event ? (working ? event.startedAt ?? entry.time : event.time) : undefined;
    const time = byId('step-time');
    time.hidden = !timestamp;
    time.dateTime = timestamp ?? '';
    time.textContent = timestamp?.replace('T', ' ') ?? '';
    byId('step-title').textContent = event?.title ?? frameTitle(entry);
    byId('step-summary').textContent = working ? '此步骤正在施工，完成后可查看结果。'
      : event?.summary ?? (entry.kind === 'scope' ? '高亮本次任务修改或新增的节点，以及关联依赖。' : '显示任务开始时的项目架构与依赖。');
    const relations = byId('step-relations');
    relations.replaceChildren();
    const direct = new Set(event?.changedNodes);
    for (const id of new Set([...(event?.targets ?? []), ...direct])) {
      relations.append(element('span', direct.has(id) ? 'relation added' : 'relation', entityName(id)));
    }
    for (const id of event?.links ?? []) relations.append(element('span', 'relation', edgeName(id)));
    for (const id of event?.topology?.show ?? []) relations.append(element('span', 'relation added', (working ? '计划新增 · ' : '出现 · ') + entityName(id)));
    for (const id of event?.topology?.hide ?? []) relations.append(element('span', 'relation removed', (working ? '计划移除 · ' : '移除 · ') + entityName(id)));
    for (const id of new Set([...(entry.targets?.nodes ?? []), ...(entry.targets?.topology ?? [])])) {
      if (nodes.has(id)) relations.append(element('span', 'relation added', entityName(id)));
    }
    relations.hidden = !relations.childElementCount;
    byId('relation-detail').hidden = relations.hidden;
    const evidence = working ? [] : event?.evidence ?? [];
    byId('evidence-block').hidden = evidence.length === 0;
    populateList('step-evidence', evidence);
    byId('step-meta').hidden = !timestamp && !changes.length;
    renderChanges(changes, working && !!event?.time);
  }

  function renderChanges(changes, isPreview) {
    const button = byId('step-code');
    const hasDiff = changes.some(change => change.diff);
    button.hidden = !changes.length;
    button.dataset.closedLabel = hasDiff ? '查看代码' : '查看文件';
    button.dataset.openLabel = hasDiff ? '收起代码' : '收起文件';
    byId('step-code-preview').hidden = !isPreview || !hasDiff;
    showChanges(false);
    const cards = changes.map(change => {
      const file = element('details', 'file-card code-detail');
      file.dataset.path = change.path;
      const heading = element('summary');
      const icon = drawDiagramIcon('file', '#9fb3d6', 'file-glyph');
      heading.append(icon, element('code', 'change-path', change.path));
      file.append(heading, element('p', '', change.summary));
      if (!change.diff) {
        file.append(element('span', 'change-missing', '代码差异未留档'));
        return file;
      }
      const diff = element('pre', 'diff');
      diff.tabIndex = 0;
      diff.setAttribute('aria-label', change.path + ' 代码差异');
      file.append(diff);
      file.addEventListener('toggle', () => {
        if (!file.open || diff.hasChildNodes()) return;
        const contents = element('code');
        for (const line of change.diff.split(/\r?\n/)) {
          const kind = /^(\+\+\+|---|@@|diff |index )/.test(line) ? 'diff-meta'
            : line.startsWith('+') ? 'diff-added' : line.startsWith('-') ? 'diff-removed' : '';
          contents.append(element('span', kind, line + '\n'));
        }
        diff.append(contents);
      });
      return file;
    });
    byId('change-files').replaceChildren(...cards);
  }
  function showChanges(open, path) {
    const button = byId('step-code');
    open = open && !button.hidden;
    byId('step-changes').hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.querySelector('span').textContent = open ? button.dataset.openLabel : button.dataset.closedLabel;
    if (!open) return;
    const files = [...byId('change-files').children];
    const file = (path && files.find(item => item.dataset.path === path))
      || files.find(item => item.querySelector('.diff')) || files[0];
    if (file) file.open = true;
    return file;
  }

  function revealDetails(detail) {
    detail.open = true;
    const heading = detail.querySelector('summary');
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function revealStep(button) {
    if (!steps.closest('details').open) return;
    const stepBounds = button.getBoundingClientRect();
    const listBounds = steps.getBoundingClientRect();
    if (stepBounds.bottom > listBounds.bottom) steps.scrollTop += stepBounds.bottom - listBounds.bottom + 8;
    if (stepBounds.top < listBounds.top) steps.scrollTop += stepBounds.top - listBounds.top - 8;
  }

  const graphStage = byId('graph-stage');
  const zoomMinus = byId('canvas-minus');
  const zoomPlus = byId('canvas-plus');
  const zoomReset = byId('canvas-reset');
  let canvasZoom = 1;
  let canvasOffset = { x:0, y:0 };
  let manualCanvas = false;
  let canvasRatio = 0;
  const maxCanvasZoom = 4;

  function fitScale() {
    const { width, height } = canvasWorldBounds();
    return Math.min(1, Math.max(1, graphScroll.clientWidth - 32) / width,
      Math.max(1, graphScroll.clientHeight - 32) / height);
  }

  function minCanvasZoom() {
    return Math.min(.25, fitScale());
  }

  function canvasWorldBounds() {
    const size = getComputedStyle(diagram);
    return { width:parseFloat(size.width), height:parseFloat(size.height) };
  }

  function layoutCanvas() {
    const bounds = canvasWorldBounds();
    graphStage.style.setProperty('--canvas-scaled-width', (bounds.width * canvasZoom) + 'px');
    graphStage.style.setProperty('--canvas-scaled-height', (bounds.height * canvasZoom) + 'px');
    diagram.style.setProperty('--canvas-zoom', String(canvasZoom));
    const stageBounds = graphStage.getBoundingClientRect();
    const diagramBounds = diagram.getBoundingClientRect();
    canvasOffset = { x:diagramBounds.left - stageBounds.left, y:diagramBounds.top - stageBounds.top };
    const percentage = Math.round(canvasZoom * 100) + '%';
    zoomReset.textContent = percentage;
    zoomReset.setAttribute('aria-label', '当前比例 ' + percentage + '，恢复原始比例');
    zoomMinus.disabled = canvasZoom <= minCanvasZoom() + .0001;
    zoomPlus.disabled = canvasZoom >= maxCanvasZoom - .0001;
  }

  function canvasLocation(x, y) {
    return {
      x:(graphScroll.scrollLeft + x - canvasOffset.x) / canvasZoom,
      y:(graphScroll.scrollTop + y - canvasOffset.y) / canvasZoom,
    };
  }

  function localCanvasPoint(event) {
    const bounds = graphScroll.getBoundingClientRect();
    return { x:event.clientX - bounds.left - graphScroll.clientLeft, y:event.clientY - bounds.top - graphScroll.clientTop };
  }

  function scrollGraphTo(x, y) {
    graphScroll.scrollTo(x * canvasZoom + canvasOffset.x, y * canvasZoom + canvasOffset.y);
  }

  function takeCanvasControl() {
    manualCanvas = true;
    followGraph = false;
  }

  function setCanvasZoom(value, anchor = { x:graphScroll.clientWidth / 2, y:graphScroll.clientHeight / 2 }, world = canvasLocation(anchor.x, anchor.y)) {
    takeCanvasControl();
    canvasZoom = Math.min(maxCanvasZoom, Math.max(minCanvasZoom(), value));
    layoutCanvas();
    graphScroll.scrollTo(world.x * canvasZoom + canvasOffset.x - anchor.x, world.y * canvasZoom + canvasOffset.y - anchor.y);
    if (scene && resizeGraphLayers({ width:scene.width, height:scene.height })) {
      scene.baseCue = undefined;
      renderMotion();
    }
  }

  function fitCanvas() {
    const bounds = canvasWorldBounds();
    setCanvasZoom(fitScale(), { x:graphScroll.clientWidth / 2, y:graphScroll.clientHeight / 2 },
      { x:bounds.width / 2, y:bounds.height / 2 });
  }

  function bindCanvasNavigation() {
    const pointers = new Map();
    let drag;
    let pinch;
    let space = false;
    let suppressClick = false;
    const middle = ([a, b]) => ({
      x:(a.x + b.x) / 2, y:(a.y + b.y) / 2, distance:Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    });
    function startDrag(id, point) {
      drag = { id, x:point.x, y:point.y, left:graphScroll.scrollLeft, top:graphScroll.scrollTop, moving:false };
    }
    function capture(id) {
      if (!graphScroll.hasPointerCapture(id)) graphScroll.setPointerCapture(id);
    }
    function panGesture() {
      takeCanvasControl();
      suppressClick = true;
      graphScroll.dataset.dragging = '';
    }
    zoomMinus.addEventListener('click', () => setCanvasZoom(canvasZoom / 1.25));
    zoomPlus.addEventListener('click', () => setCanvasZoom(canvasZoom * 1.25));
    zoomReset.addEventListener('click', () => setCanvasZoom(1));
    byId('canvas-fit').addEventListener('click', fitCanvas);

    graphScroll.addEventListener('wheel', event => {
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? graphScroll.clientHeight : 1;
      const delta = (event.deltaY || event.deltaX) * units;
      if (delta) setCanvasZoom(canvasZoom * Math.exp(-delta * (event.ctrlKey ? .012 : .002)), localCanvasPoint(event));
    }, { passive:false });

    graphScroll.addEventListener('keydown', event => {
      if (event.target !== graphScroll || event.ctrlKey || event.metaKey || event.altKey) return;
      switch (event.key) {
        case ' ':
          space = true;
          break;
        case '+':
        case '=':
          setCanvasZoom(canvasZoom * 1.25);
          break;
        case '-':
        case '−':
          setCanvasZoom(canvasZoom / 1.25);
          break;
        case '0':
          setCanvasZoom(1);
          break;
        case 'f':
        case 'F':
          fitCanvas();
          break;
        default:
          if (event.key.startsWith('Arrow') || event.key === 'PageUp' || event.key === 'PageDown') takeCanvasControl();
          return;
      }
      event.preventDefault();
    });
    graphScroll.addEventListener('keyup', event => { if (event.key === ' ') space = false; });
    graphScroll.addEventListener('blur', () => { space = false; });

    graphScroll.addEventListener('pointerdown', event => {
      const point = localCanvasPoint(event);
      if (point.x >= graphScroll.clientWidth || point.y >= graphScroll.clientHeight) return;
      if (event.pointerType !== 'touch' && event.button !== 0 && event.button !== 1) return;
      if (!pointers.size) suppressClick = false;
      if (event.pointerType === 'touch') {
        pointers.set(event.pointerId, point);
        if (pointers.size === 1) startDrag(event.pointerId, point);
        else if (pointers.size === 2) {
          const center = middle([...pointers.values()]);
          pinch = { distance:center.distance, scale:canvasZoom, world:canvasLocation(center.x, center.y) };
          for (const id of pointers.keys()) capture(id);
          panGesture();
        }
        return;
      }
      if (!space && event.button !== 1 && event.target.closest('.brick-face,button,a,input,summary')) return;
      graphScroll.focus({ preventScroll:true });
      if (event.button === 1) event.preventDefault();
      pointers.set(event.pointerId, point);
      startDrag(event.pointerId, point);
    });
    graphScroll.addEventListener('pointermove', event => {
      if (!pointers.has(event.pointerId)) return;
      const point = localCanvasPoint(event);
      pointers.set(event.pointerId, point);
      if (pinch && pointers.size >= 2) {
        const center = middle([...pointers.values()]);
        setCanvasZoom(pinch.scale * center.distance / pinch.distance, center, pinch.world);
        return;
      }
      if (!drag || drag.id !== event.pointerId) return;
      const dx = point.x - drag.x;
      const dy = point.y - drag.y;
      if (!drag.moving && Math.hypot(dx, dy) < 4) return;
      if (!drag.moving) {
        drag.moving = true;
        capture(event.pointerId);
        panGesture();
      }
      graphScroll.scrollTo(drag.left - dx, drag.top - dy);
    });
    function endPointer(event) {
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size >= 2) {
        const center = middle([...pointers.values()]);
        pinch = { distance:center.distance, scale:canvasZoom, world:canvasLocation(center.x, center.y) };
      } else {
        pinch = null;
        if (pointers.size === 1) {
          const [[id, point]] = pointers;
          startDrag(id, point);
        } else {
          drag = null;
          delete graphScroll.dataset.dragging;
        }
      }
    }
    for (const event of ['pointerup', 'pointercancel']) graphScroll.addEventListener(event, endPointer);
    graphScroll.addEventListener('lostpointercapture', event => { if (event.target === graphScroll) endPointer(event); });
    graphScroll.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch' && !drag?.moving) endPointer(event);
    });
    graphScroll.addEventListener('click', event => {
      if (!suppressClick || !event.detail) return;
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }

  function targetScroll(targets, priority, current) {
    if (!targets.size) return current;
    const focus = scene.boxes.get(priority) ?? scene.boxes.get(targets.values().next().value);
    const group = [...targets].map(id => scene.boxes.get(id));
    const width = graphScroll.clientWidth / canvasZoom;
    const height = graphScroll.clientHeight / canvasZoom;
    const left = Math.min(...group.map(box => box.left));
    const right = Math.max(...group.map(box => box.right));
    const top = Math.min(...group.map(box => box.top));
    const bottom = Math.max(...group.map(box => box.top + box.height));
    const fitsX = right - left <= width - 24;
    const fitsY = bottom - top <= height - 24;
    return {
      x: scrollTarget(current.x, fitsX ? left : focus.left, fitsX ? right : focus.right, width, scene.width - width),
      y: scrollTarget(current.y, fitsY ? top : focus.top, fitsY ? bottom : focus.top + focus.height, height, scene.height - height),
    };
  }

  function revealTargets(targets) {
    followGraph = false;
    const point = targetScroll(targets, undefined, canvasLocation(0, 0));
    scrollGraphTo(point.x, point.y);
  }

  function scrollTarget(offset, start, end, viewport, maximum) {
    if (start - offset >= 12 && end - offset <= viewport - 12) return offset;
    return Math.min(Math.max(0, maximum), Math.max(0, (start + end - viewport) / 2));
  }

  function playbackTime(time) {
    const total = Math.floor(time / (baselinePlaybackRate * 1000));
    const minutes = Math.floor(total / 60);
    return [minutes, total % 60].map(part => String(part).padStart(2, '0')).join(':');
  }

  function buildTransport() {
    byId('transport-total').textContent = playbackTime(playback.end);
    if (!playback.end) return;
    const markers = playback.cues.slice(1).map(cue => {
      const marker = element('span');
      marker.style.left = (cue.at / playback.end * 100) + '%';
      return marker;
    });
    byId('transport-milestones').replaceChildren(...markers);
  }

  function updatePlayLabel() {
    const state = playing ? 'pause' : completed ? 'replay' : 'play';
    const previousIcon = play.querySelector('.diagram-icon');
    if (play.dataset.state !== state || !previousIcon) {
      const icon = drawDiagramIcon(state, '#ecf3ff');
      if (previousIcon) previousIcon.replaceWith(icon);
      else play.append(icon);
    }
    play.dataset.state = state;
    play.firstElementChild.textContent = playing ? '暂停' : completed ? '重播' : '播放';
  }

  function schedule() {
    cancelAnimationFrame(frame);
    if (!playing || document.hidden) return;
    sampledAt ??= performance.now();
    frame = requestAnimationFrame(tick);
  }

  function renderAt(time, force = false) {
    elapsed = Math.max(0, Math.min(playback.end, time));
    const index = cueIndexAt(elapsed);
    if (force || index !== position) applyCue(index);
    seek.value = String(Math.round(elapsed));
    progress.style.setProperty('--progress', (playback.end ? elapsed / playback.end * 100 : 0) + '%');
    const clock = playbackTime(elapsed);
    if (transportElapsed.textContent !== clock) transportElapsed.textContent = clock;
    renderMotion();
  }

  function advanceClock(now) {
    if (sampledAt === undefined) return;
    const delta = Math.max(0, now - sampledAt);
    sampledAt = now;
    renderAt(elapsed + delta * rate);
  }

  function tick(now) {
    advanceClock(now);
    if (elapsed >= playback.end) {
      playing = false;
      completed = true;
      sampledAt = undefined;
      updatePlayLabel();
    }
    schedule();
  }

  function pausePlayback() {
    if (playing) advanceClock(performance.now());
    playing = false;
    completed = elapsed >= playback.end;
    sampledAt = undefined;
    cancelAnimationFrame(frame);
    updatePlayLabel();
  }

  function togglePlay() {
    if (playing) {
      pausePlayback();
      return;
    }
    if (completed) {
      completed = false;
      pinnedActivity = undefined;
      followGraph = !manualCanvas;
      renderAt(0, true);
    }
    restoreCurrentActivity();
    playing = true;
    updatePlayLabel();
    schedule();
  }

  function seekTo(time, settleCards = false) {
    pausePlayback();
    pinnedActivity = undefined;
    followGraph = !manualCanvas;
    settledCardCue = settleCards ? cueIndexAt(time) : undefined;
    renderAt(time);
    restoreCurrentActivity();
    completed = elapsed >= playback.end;
    updatePlayLabel();
  }

  function jump(index) {
    seekTo(playback.cues[index].at, true);
  }

  function cableWaypoints(edge, boxes) {
    const origin = boxes.get(edge.from);
    const target = boxes.get(edge.to);
    const fromY = origin.top + origin.height / 2;
    const toY = target.top + target.height / 2;
    const sharedLeft = Math.max(origin.left, target.left);
    const sharedRight = Math.min(origin.right, target.right);
    if (sharedRight - sharedLeft >= 14 && Math.abs(fromY - toY) >= 24) {
      const x = (sharedLeft + sharedRight) / 2;
      const down = fromY < toY;
      const startY = down ? origin.top + origin.height + 3 : origin.top - 3;
      const endY = down ? target.top - 5 : target.top + target.height + 5;
      const blocked = [...boxes.values()].some(box => x > box.left && x < box.right
        && box.top < Math.max(startY, endY) && box.top + box.height > Math.min(startY, endY)
        && box !== origin && box !== target);
      if (!blocked) return [{ x, y: startY }, { x, y: endY }];
    }
    if (origin.left === target.left) {
      const down = fromY < toY;
      const between = [...boxes.values()].some(box => box.left === origin.left
        && box.top > Math.min(origin.top, target.top) && box.top < Math.max(origin.top, target.top));
      if (edge.from !== edge.to && !between) {
        const x = (origin.left + origin.right) / 2;
        return [{ x, y: down ? origin.top + origin.height + 2 : origin.top - 2 },
          { x, y: down ? target.top - 3 : target.top + target.height + 3 }];
      }
      const start = { x: origin.right + 2, y: fromY - (edge.from === edge.to ? 9 : 0) };
      const end = { x: target.right + 3, y: toY + (edge.from === edge.to ? 9 : 0) };
      const bend = Math.max(origin.right, target.right) + 15;
      return [start, { x: bend, y: start.y }, { x: bend, y: end.y }, end];
    }
    const forward = origin.left < target.left;
    const start = { x: forward ? origin.right + 2 : origin.left - 2, y: fromY };
    const end = { x: forward ? target.left - 3 : target.right + 3, y: toY };
    if (Math.abs(fromY - toY) < 1) return [start, end];
    const elbow = (start.x + end.x) / 2;
    return [start, { x: elbow, y: start.y }, { x: elbow, y: end.y }, end];
  }

function measureEdge(edge, boxes) {
    const points = cableWaypoints(edge, boxes);
    const start = points[0], end = points.at(-1);
    const path = new Path2D();
    path.moveTo(start.x, start.y);
    const samples = [{ ...start, distance: 0 }];
    let length = 0;
    const toward = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    function sample(point) {
      const previous = samples.at(-1);
      const step = Math.hypot(point.x - previous.x, point.y - previous.y);
      if (step <= .0001) return;
      length += step;
      samples.push({ ...point, distance: length });
    }

    // Use a continuous ribbon where the ports have a clear horizontal approach.
    const dx = end.x - start.x;
    const sweep = [];
    if (points.length === 4 && Math.abs(dx) > 19 && edge.from !== edge.to) {
      const handle = Math.sign(dx) * Math.min(Math.abs(dx) * .64, 72);
      const c1 = { x: start.x + handle, y: start.y };
      const c2 = { x: end.x - handle, y: end.y };
      const obstacles = [...boxes].filter(([id]) => id !== edge.from && id !== edge.to).map(([, box]) => box);
      for (let i = 1; i <= 48; i++) {
        const t = i / 48;
        const a = toward(start, c1, t), b = toward(c1, c2, t), c = toward(c2, end, t);
        sweep.push(toward(toward(a, b, t), toward(b, c, t), t));
      }
      const clear = !sweep.some(p => obstacles.some(box =>
        p.x > box.left - 4 && p.x < box.right + 4 && p.y > box.top - 4 && p.y < box.top + box.height + 4));
      if (clear) {
        path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, end.x, end.y);
        sweep.forEach(sample);
      } else sweep.length = 0;
    }
    if (!sweep.length) {
      for (let i = 1; i < points.length - 1; i++) {
        const corner = points[i], before = points[i - 1], after = points[i + 1];
        const legIn = Math.hypot(corner.x - before.x, corner.y - before.y);
        const legOut = Math.hypot(corner.x - after.x, corner.y - after.y);
        const radius = Math.min(25, legIn / 2, legOut / 2);
        if (!radius) continue;
        const entry = toward(corner, before, radius / legIn);
        const exit = toward(corner, after, radius / legOut);
        path.lineTo(entry.x, entry.y);
        path.quadraticCurveTo(corner.x, corner.y, exit.x, exit.y);
        sample(entry);
        for (let step = 1; step <= 10; step++) {
          const t = step / 10;
          sample(toward(toward(entry, corner, t), toward(corner, exit, t), t));
        }
      }
      path.lineTo(end.x, end.y);
      sample(end);
    }
    return { path, start, end, samples, length };
  }

  function drawEdge(layer, edge, color, { opacity = 1, ghost = false, dashed = false } = {}) {
    if (!edge || opacity <= 0) return;
    layer.save();
    layer.strokeStyle = color;
    layer.globalAlpha = opacity;
    layer.lineCap = 'round';
    layer.lineWidth = 1.1;
    if (ghost || dashed) layer.setLineDash([3, 6]);
    layer.stroke(edge.path);
    // Idle ports are small and low-contrast, including those on a connected route.
    layer.fillStyle = color;
    for (const { x, y } of [edge.start, edge.end]) {
      layer.beginPath();
      layer.arc(x, y, 1.5, 0, 2 * Math.PI);
      layer.fill();
    }
    layer.restore();
  }

  function scheduleRoute(plan, geometry) {
    const remaining = new Set(plan.links.map(id => geometry.get(id)).filter(edge => edge?.length));
    const paths = [];
    while (remaining.size) {
      const destinations = new Set([...remaining].map(edge => edge.to));
      let edge = [...remaining].find(pair => !destinations.has(pair.from)) ?? remaining.values().next().value;
      const route = [];
      while (edge) {
        route.push(edge);
        remaining.delete(edge);
        edge = [...remaining].find(candidate => candidate.from === edge.to);
      }
      paths.push(route);
    }
    return paths.map(edges => {
      const distance = edges.reduce((sum, edge) => sum + edge.length, 0);
      const available = plan.end - plan.start;
      const spacing = Math.min(17, distance / 7);
      const dwell = Math.min(55, available * .1 / edges.length);
      const travel = (available - dwell * (edges.length - 1)) / (1 + spacing * (flowDots.length - 1) / distance);
      const interval = spacing * travel / distance;
      let start = plan.start;
      const flight = edges.map(edge => {
        const end = start + travel * edge.length / distance;
        const leg = { edge, start, end };
        start = end + dwell;
        return leg;
      });
      return { ...plan, flight, interval };
    });
  }

function cablePoint(edge, distance) {
    if (distance <= 0) return edge.start;
    if (distance >= edge.length) return edge.end;
    const index = edge.samples.findIndex(mark => mark.distance >= distance);
    const a = edge.samples[index - 1], b = edge.samples[index];
    const fraction = (distance - a.distance) / (b.distance - a.distance);
    return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
  }

  function traceRange(trace, from, to) {
    const path = new Path2D();
    const a = cablePoint(trace, from), b = cablePoint(trace, to);
    path.moveTo(a.x, a.y);
    for (const mark of trace.samples) {
      if (mark.distance > from && mark.distance < to) path.lineTo(mark.x, mark.y);
    }
    path.lineTo(b.x, b.y);
    return path;
  }

  function drawCarrier(edge, energy) {
    if (energy <= 0) return;
    const ctx = motionContext;
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [width, color, alpha] of [[12, '#495be4', .10], [4.2, '#788bff', .22], [1, '#a8bbff', .58]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.globalAlpha = energy * alpha;
      ctx.stroke(edge.path);
    }
    ctx.restore();
  }

  function drawPortFlare(ctx, { x, y }, energy, warm) {
    if (energy <= 0) return;
    const tint = warm ? '#f28adf' : '#92afff';
    const radius = 13;
    const bloom = ctx.createRadialGradient(x, y, 0, x, y, radius);
    bloom.addColorStop(0, '#fff');
    bloom.addColorStop(.16, tint);
    bloom.addColorStop(.48, tint + '58');
    bloom.addColorStop(1, tint + '00');
    ctx.save();
    ctx.globalAlpha = energy * .76;
    ctx.fillStyle = bloom;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    for (const [dx, dy, width] of [[9, 0, 1], [0, 12, .8]]) {
      const flare = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
      flare.addColorStop(0, tint + '00');
      flare.addColorStop(.46, tint + 'bb');
      flare.addColorStop(.5, '#fff');
      flare.addColorStop(.54, tint + 'bb');
      flare.addColorStop(1, tint + '00');
      ctx.strokeStyle = flare;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy);
      ctx.lineTo(x + dx, y + dy);
      ctx.stroke();
    }
    ctx.globalAlpha = energy;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, 1.25, 0, 2 * Math.PI);
    ctx.fill();
    ctx.restore();
  }

  function traceFilament(edge, from, to, offset, phase) {
    const path = new Path2D();
    const steps = Math.max(1, Math.ceil((to - from) / 5));
    for (let i = 0; i <= steps; i++) {
      const distance = from + (to - from) * i / steps;
      const p = cablePoint(edge, distance);
      const a = cablePoint(edge, distance - 2);
      const b = cablePoint(edge, distance + 2);
      const tangent = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const join = Math.min(1, distance / 11, (edge.length - distance) / 11);
      const drift = join * offset * (.76 + .24 * Math.sin(distance * .069 + phase));
      const x = p.x - (b.y - a.y) * drift / tangent;
      const y = p.y + (b.x - a.x) * drift / tangent;
      if (i) path.lineTo(x, y);
      else path.moveTo(x, y);
    }
    return path;
  }

  function drawFlowDot(edge, progress, dot, duration = 900) {
    const distance = edge.length * progress;
    if (distance <= 0) return;
    const lead = dot === flowDots[0];
    const tail = Math.min(115, Math.max(27, edge.length * .86), edge.length * 760 / duration);
    if (distance > edge.length + (lead ? tail : 0)) return;
    const point = cablePoint(edge, distance);
    const birth = smoothStep(distance / 7) * dot.opacity;
    const ctx = motionContext;
    ctx.save();
    if (lead) {
      const from = Math.max(0, distance - tail), to = Math.min(edge.length, distance);
      const fade = 1 - smoothStep(Math.max(0, distance - edge.length) / tail);
      const heat = 1 - smoothStep((progress - .33) / .47);
      const color = (blue, pink) => 'rgb(' + blue.map((value, i) => Math.round(value + (pink[i] - value) * heat)).join(',') + ')';
      const shoulders = color([166, 191, 255], [234, 139, 255]);
      const halo = color([92, 121, 255], [164, 91, 252]);
      const count = Math.ceil((to - from) / 9);
      ctx.lineJoin = 'round';
      for (let i = 0; i < count; i++) {
        const start = from + (to - from) * i / count;
        const end = from + (to - from) * (i + 1) / count;
        const level = Math.max(0, 1 - (distance - (start + end) / 2) / tail) ** 1.5;
        const core = traceRange(edge, start, end);
        ctx.strokeStyle = halo;
        ctx.globalAlpha = birth * level * .23;
        ctx.lineWidth = 8;
        ctx.stroke(core);
        ctx.strokeStyle = level > .60 ? '#f0ecff' : shoulders;
        ctx.globalAlpha = birth * level;
        ctx.lineWidth = 1.34;
        ctx.stroke(core);
      }
      const a = cablePoint(edge, from), b = cablePoint(edge, to);
      const sheen = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
      sheen.addColorStop(0, '#5973ff00');
      sheen.addColorStop(.52, '#7777ff9e');
      sheen.addColorStop(1, shoulders);
      ctx.strokeStyle = sheen;
      ctx.lineWidth = .67;
      const strands = [-4.4, -1.9, 2.4, 4.9];
      for (const [index, offset] of strands.entries()) {
        ctx.globalAlpha = birth * fade * (Math.abs(offset) > 4 ? .43 : .72);
        ctx.stroke(traceFilament(edge, from, to, offset, progress * 5 + index * .9));
      }
    }
    if (distance <= edge.length) {
      ctx.globalAlpha = birth * (lead ? 1 : .44);
      ctx.shadowColor = lead && progress < .62 ? '#f095ef' : '#91abff';
      ctx.shadowBlur = lead ? 12 : 5;
      ctx.fillStyle = lead ? '#f9faff' : '#96b3ff';
      ctx.beginPath();
      ctx.arc(point.x, point.y, dot.radius * (lead ? .49 : .31), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  function measurePortTrack(box, port) {
    const left = box.left + .6, right = box.right - .6;
    const top = box.top + .6, bottom = box.top + box.height - .6;
    const r = Math.max(0, Math.min(11, (right - left) / 3, (bottom - top) / 3));
    const corners = [[right - r, top + r], [right - r, bottom - r],
      [left + r, bottom - r], [left + r, top + r]];
    const samples = [];
    let length = 0, offset = 0, nearest = Infinity;
    function add(x, y) {
      const before = samples.at(-1);
      if (before) {
        const dx = x - before.x, dy = y - before.y;
        const squared = dx * dx + dy * dy;
        if (squared < .001) return;
        const t = Math.max(0, Math.min(1, ((port.x - before.x) * dx + (port.y - before.y) * dy) / squared));
        const gap = Math.hypot(port.x - before.x - t * dx, port.y - before.y - t * dy);
        const distance = Math.sqrt(squared);
        if (gap < nearest) {
          nearest = gap;
          offset = length + t * distance;
        }
        length += distance;
      }
      samples.push({ x, y, distance: length });
    }
    for (const [index, center] of corners.entries()) {
      for (let step = 0; step <= 4; step++) {
        const angle = Math.PI / 2 * (index - 1 + step / 4);
        add(center[0] + r * Math.cos(angle), center[1] + r * Math.sin(angle));
      }
    }
    add(samples[0].x, samples[0].y);
    return { start: samples[0], end: samples.at(-1), samples, length, offset };
  }

  function drawArrival(edge, progress) {
    const rail = scene.portTracks.get(edge.id);
    const box = scene.boxes.get(edge.to);
    const strength = (1 - progress) ** 1.34;
    drawPortFlare(portContext, edge.end, strength * (1 - .48 * smoothStep(progress / .44)), progress < .2);
    if (!rail?.length) return;
    const spread = Math.min(rail.length / 2, 8 + rail.length / 2 * smoothStep(progress / .51));
    const from = rail.offset - spread, to = rail.offset + spread;
    const outline = traceRange(rail, Math.max(0, from), Math.min(rail.length, to));
    if (from < 0) outline.addPath(traceRange(rail, rail.length + from, rail.length));
    if (to > rail.length) outline.addPath(traceRange(rail, 0, to - rail.length));

    const nearLeft = edge.end.x < (box.left + box.right) / 2;
    const stroke = portContext.createLinearGradient(nearLeft ? box.left : box.right, box.top,
      nearLeft ? box.right : box.left, box.top + box.height);
    stroke.addColorStop(0, progress < .2 ? '#ffc1f2' : '#acc6ff');
    stroke.addColorStop(.56, '#8798fd');
    stroke.addColorStop(1, '#ed87e6');
    portContext.save();
    portContext.lineJoin = portContext.lineCap = 'round';
    portContext.strokeStyle = stroke;
    portContext.shadowColor = progress < .2 ? '#b67aec' : '#7b89ed';
    portContext.shadowBlur = 11;
    portContext.globalAlpha = strength * .48;
    portContext.lineWidth = 4.3;
    portContext.stroke(outline);
    portContext.shadowBlur = 2;
    portContext.globalAlpha = strength * .96;
    portContext.lineWidth = 1.16;
    portContext.stroke(outline);
    portContext.restore();
  }

  function resizeCanvas(layer, bounds, ratio) {
    const width = Math.ceil(bounds.width * ratio);
    const height = Math.ceil(bounds.height * ratio);
    const bitmap = layer.canvas;
    if (bitmap.width !== width) bitmap.width = width;
    if (bitmap.height !== height) bitmap.height = height;
    layer.setTransform(ratio, 0, 0, ratio, 0, 0);
    layer.clearRect(0, 0, bounds.width, bounds.height);
  }

  function reverseCable(edge) {
    const samples = edge.samples.map(point => ({ ...point, distance: edge.length - point.distance })).reverse();
    return { ...edge, start: edge.end, end: edge.start, samples };
  }

  function drawRecordedResponse(cue, local) {
    const duration = 270;
    const progress = (local - 120) / duration;
    if (progress <= 0 || progress > 1.65) return;
    for (const record of cue.nodeActivity.values()) {
      const id = record.card.visual?.returnLink;
      if (!id || record.cueIndex !== position || isWorking(record.activity)) continue;
      const edge = scene.responses.get(id);
      if (!edge?.length || !activeEdge(edge, cue.present)) continue;
      const energy = smoothStep(progress * 3) * (1 - smoothStep((progress - .85) / .71));
      drawCarrier(edge, energy * .85);
      drawFlowDot(edge, progress, flowDots[0], duration);
      if (progress >= 1) drawPortFlare(motionContext, edge.end, energy, false);
    }
  }

  const compactCardHeight = 48;
  const summaryCardHeight = 108;
  const cardExpandDuration = 440;

  function cardLayout(record) {
    if (!record) return 'compact';
    const visual = record.card.visual;
    if (!visual || visual.kind === 'table') return 'summary';
    const rows = isWorking(record.activity) && visual.workingRows ? visual.workingRows : visual.rows;
    if (visual.kind === 'flow' && rows.length === 1 && rows[0].length === 1) return 'summary';
    return 'diagram';
  }

  function cardHeight(layout, slotHeight) {
    if (layout === 'compact') return compactCardHeight;
    if (layout === 'summary') return Math.min(slotHeight, summaryCardHeight);
    return slotHeight;
  }

  function updateCardGeometry(cue, still) {
    const previous = playback.cues[position - 1];
    const progress = still || position === settledCardCue ? 1 : easeFraction((elapsed - cue.at) / cardExpandDuration);
    const boxes = new Map();
    let changed = !scene.geometry;
    for (const [id, slot] of scene.slots) {
      const from = cardHeight(cardLayout(previous?.nodeActivity.get(id)), slot.height);
      const to = cardHeight(cardLayout(cue.nodeActivity.get(id)), slot.height);
      const height = Math.round((from + (to - from) * progress) * 8) / 8;
      const top = slot.top + (slot.height - height) / 2;
      const box = { ...slot, top, height };
      boxes.set(id, box);
      if (height === scene.boxes.get(id)?.height && scene.geometry) continue;
      const card = nodeCards.get(id);
      card.style.setProperty('--card-height', height + 'px');
      card.style.setProperty('--card-content-opacity', String(smoothStep((height - 61) / 31)));
      changed = true;
    }
    if (!changed) return;
    const geometry = new Map(graph.edges.map(edge => [edge.id, { ...edge, ...measureEdge(edge, boxes) }]));
    scene.boxes = boxes;
    scene.geometry = geometry;
    scene.portTracks = new Map([...geometry].map(([id, edge]) => [id, measurePortTrack(boxes.get(edge.to), edge.end)]));
    scene.responses = new Map([...geometry].map(([id, edge]) => [id, reverseCable(edge)]));
    scene.baseCue = undefined;
  }

  function resizeGraphLayers(bounds) {
    const ratio = Math.min((window.devicePixelRatio || 1) * Math.max(1, canvasZoom), 4,
      8192 / Math.max(1, bounds.width, bounds.height),
      Math.sqrt(4_000_000 / Math.max(1, bounds.width * bounds.height)));
    const width = Math.ceil(bounds.width * ratio);
    const height = Math.ceil(bounds.height * ratio);
    if (Math.abs(ratio - canvasRatio) < .0001 && context.canvas.width === width && context.canvas.height === height) return false;
    canvasRatio = ratio;
    resizeCanvas(context, bounds, ratio);
    resizeCanvas(motionContext, bounds, ratio);
    resizeCanvas(portContext, bounds, ratio);
    return true;
  }

  function refreshDiagram() {
    if (!context || !motionContext || !portContext) return;
    // Use the fixed container as the centering reference, even if a scrollbar is painted.
    graphStage.style.setProperty('--canvas-view-width', graphScroll.clientWidth + 'px');
    graphStage.style.setProperty('--canvas-view-height', graphScroll.getBoundingClientRect().height + 'px');
    // Leave room for a fractional CSS pixel when the graph fills the viewport at 100%.
    diagram.style.setProperty('--canvas-base-width', Math.max(0, graphScroll.clientWidth - 1) + 'px');
    layoutCanvas();
    const origin = diagram.getBoundingClientRect();
    const bounds = canvasWorldBounds();
    resizeGraphLayers(bounds);
    const slots = new Map();
    for (const [id, card] of nodeCards) {
      const box = card.getBoundingClientRect();
      slots.set(id, {
        left: (box.left - origin.left) / canvasZoom, right: (box.right - origin.left) / canvasZoom,
        top: (box.top - origin.top) / canvasZoom, height: box.height / canvasZoom,
      });
    }
    const nominal = new Map(graph.edges.map(edge => [edge.id, { ...edge, ...measureEdge(edge, slots) }]));
    scene = {
      width: bounds.width, height: bounds.height, slots, boxes: slots,
      flights: playback.routes.flatMap(plan => scheduleRoute(plan, nominal)),
    };
    let previous = { x: 0, y: 0 };
    scene.views = playback.cues.map(cue => {
      const fresh = cue.entering.values().next().value ?? cue.starting.values().next().value;
      const firstEdge = cue.focus.links.keys().next().value;
      const point = cue.entry.kind === 'scope' ? previous : targetScroll(cue.focus.targets,
        fresh ?? edges.get(firstEdge)?.to, previous);
      const view = { from: previous, to: point };
      previous = point;
      return view;
    });
    renderMotion();
  }

  function easeFraction(fraction) {
    if (fraction <= 0) return 0;
    if (fraction >= 1) return 1;
    easing.currentTime = fraction;
    return easing.effect.getComputedTiming().progress;
  }

  function nodeEmphasis(cue, id) {
    if (!cue?.present.has(id)) return 0;
    if (cue.focus.targets.has(id)) return 1;
    return cue.completedNodes.has(id) ? .38 : 0;
  }

  function blendNodeFocus(cue, previous, mix) {
    if (scene.tintCue === cue && scene.tintMix === mix) return;
    scene.tintCue = cue;
    scene.tintMix = mix;
    for (const [id, button] of nodeCards) {
      const from = nodeEmphasis(previous, id);
      const to = nodeEmphasis(cue, id);
      const weight = from + (to - from) * mix;
      const color = Math.round(weight * 100) + '%';
      if (button.style.getPropertyValue('--focus-tint') !== color) button.style.setProperty('--focus-tint', color);
    }
  }

  function renderMotion() {
    if (!scene) return;
    const cue = playback.cues[position];
    const local = elapsed - cue.at;
    const still = reducedMotion.matches;
    updateCardGeometry(cue, still);
    renderMiniMotion(still);
    const phase = byId('assembly-phase');
    phase.hidden = !cue.added.length;
    const label = still ? '模块已接入' : local < assemblyDuration ? '模块落位'
      : local < assemblyDuration + routeDuration + 210 ? '连接依赖' : '接线完成';
    if (!phase.hidden && phase.textContent !== label) phase.textContent = label;

    for (const { animation, begin, duration } of nodeEffects) {
      const time = Math.max(0, Math.min(duration, elapsed - begin));
      if (animation.currentTime !== time) animation.currentTime = time;
    }
    const { transferFocus, workStops } = renderCrew(cue, elapsed, still);
    if (followGraph && !still) {
      const { from, to } = scene.views[position];
      const progress = easeFraction(local / cameraDuration);
      let x = from.x + (to.x - from.x) * progress;
      const stop = transferFocus ?? workStops[0];
      const focus = stop ? (stop.left + stop.right) / 2 : undefined;
      const viewportWidth = graphScroll.clientWidth / canvasZoom;
      if (focus !== undefined && scene.width > viewportWidth) x = focus - viewportWidth / 2;
      scrollGraphTo(x, from.y + (to.y - from.y) * progress);
    }
    if (scene.baseCue !== cue) {
      context.clearRect(0, 0, scene.width, scene.height);
      for (const edge of scene.geometry.values()) {
        if (activeEdge(edge, cue.present) && !cue.added.some(next => next.id === edge.id)) {
          const committed = cue.connected.has(edge.id);
          drawEdge(context, edge, committed ? doneCable : idleCable, { dashed: !committed });
        }
      }
      scene.baseCue = cue;
    }
    motionContext.clearRect(0, 0, scene.width, scene.height);
    portContext.clearRect(0, 0, scene.width, scene.height);
    const previous = playback.cues[position - 1];
    const mix = still ? 1 : easeFraction(local / 420);
    blendNodeFocus(cue, previous, mix);
    const tracks = still ? [] : scene.flights.filter(track => elapsed >= track.start - 90 && elapsed <= track.end + arrivalDuration);
    const flowing = new Set(tracks.flatMap(route => route.flight.map(leg => leg.edge.id)));
    const focusLinks = new Set([...(previous?.focus.links.keys() ?? []), ...cue.focus.links.keys()]);
    for (const id of focusLinks) {
      const edge = scene.geometry.get(id);
      if (flowing.has(id) || !activeEdge(edge, cue.present)) continue;
      const owner = cue.focus.links.get(id);
      const before = previous?.focus.links.get(id);
      const color = cue.connected.has(id) ? routeColor : (owner ?? before)?.agent?.color ?? routeColor;
      const continuing = owner && before?.activity?.index === owner.activity?.index;
      const opacity = owner ? continuing ? 1 : mix : 1 - mix;
      if (cue.added.some(link => link.id === id) && !still && local < assemblyDuration) continue;
      drawEdge(motionContext, edge, color, { opacity: opacity * .25, dashed: !cue.connected.has(id) });
    }
    for (const removed of cue.removed) {
      drawEdge(motionContext, scene.geometry.get(removed.id), failureColor, { opacity: 1 - mix, ghost: true });
    }
    for (const track of tracks) {
      for (const { edge: route, start, end } of track.flight) {
        const edge = scene.geometry.get(route.id);
        if (!activeEdge(edge, cue.present)) continue;
        const duration = end - start;
        const progress = (elapsed - start) / duration;
        const arrival = (elapsed - end) / arrivalDuration;
        const energy = smoothStep((elapsed - start) / 70) * (1 - smoothStep(arrival));
        drawCarrier(edge, energy);
        drawPortFlare(motionContext, edge.start, energy * (.35 + .65 * (1 - smoothStep(progress))), progress < .45);
        for (let index = flowDots.length - 1; index >= 0; index--) {
          const progress = (elapsed - start - index * track.interval) / duration;
          drawFlowDot(edge, progress, flowDots[index], duration);
        }
        if (arrival >= 0 && arrival < 1) drawArrival(edge, arrival);
      }
    }
    if (!still) drawRecordedResponse(cue, local);
  }

  document.title = graph.title + ' · 项目施工回放';
  byId('project').textContent = graph.project;
  byId('title').firstElementChild.textContent = graph.title;
  byId('coverage').textContent = coverage[graph.coverage];
  byId('gaps').hidden = !graph.gaps?.length;
  populateList('gap-list', graph.gaps ?? []);
  seek.disabled = play.disabled = speed.disabled = lastStep === 0;
  byId('scope').hidden = scopeIndex < 0;
  diagram.style.setProperty('--layer-count', String(graph.groups.length));
  byId('overview').addEventListener('click', () => jump(0));
  byId('scope').addEventListener('click', () => jump(scopeIndex));
  readout.addEventListener('click', input => {
    if (input.target.closest('summary')) pausePlayback();
  });
  byId('step-code').addEventListener('click', () => {
    pausePlayback();
    const file = showChanges(byId('step-changes').hidden);
    if (file) revealDetails(file);
  });
  play.addEventListener('click', togglePlay);
  back.addEventListener('click', () => jump(position - 1));
  next.addEventListener('click', () => jump(position + 1));
  seek.addEventListener('input', () => {
    seekTo(Number(seek.value));
  });
  speed.addEventListener('change', () => {
    advanceClock(performance.now());
    rate = baselinePlaybackRate * Number(speed.value);
    schedule();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      advanceClock(performance.now());
      sampledAt = undefined;
    }
    schedule();
  });
  reducedMotion.addEventListener('change', () => {
    resetNodeEffects(playback.cues[position]);
    renderMotion();
    schedule();
  });
  for (const button of [back, play, next]) {
    button.addEventListener('pointerdown', () => { button.dataset.pressed = ''; });
    for (const event of ['pointerup', 'pointercancel', 'pointerleave']) {
      button.addEventListener(event, () => { delete button.dataset.pressed; });
    }
  }
  bindCanvasNavigation();
  byId('clear-node').addEventListener('click', () => setSelectedNode(undefined));
  byId('return-to-step').addEventListener('click', () => {
    restoreCurrentActivity();
    byId('step-context').querySelector('summary').focus();
  });
  steps.closest('details').addEventListener('toggle', () => revealStep(stepButtons[position]));
  buildGraph();
  buildTimeline();
  back.append(drawDiagramIcon('previous', '#bdcce6'));
  next.append(drawDiagramIcon('previous', '#bdcce6'));
  byId('step-code').prepend(drawDiagramIcon('code', '#a9c1f5'));
  updatePlayLabel();
  playback = compilePlayback();
  buildTransport();
  seek.max = String(playback.end);
  seek.step = '1';
  renderAt(0, true);
  refreshDiagram();
  // Scrollbar changes are internal to the scrollport and must not resize the world.
  new ResizeObserver(refreshDiagram).observe(graphScroll, { box:'border-box' });
})();
