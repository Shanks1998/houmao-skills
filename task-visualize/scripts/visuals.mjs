const tones = new Set(['ok', 'failed', 'remove', 'added']);
const icons = new Set(['window','bell','branch','shield','account','plane','queue','code','stack','database',
  'file','play','pause','replay','previous','toggle','button','parser','lock']);
const has = (map, key) => Object.hasOwn(map, key);
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const text = value => typeof value === 'string' && value.trim() && value.length <= 160;
const sensitive = /(?:secret|password|credential|token|api[_-]?key)/i;

function availableNodes(event, graph) {
  const selected = new Set([...event.targets ?? [], ...event.changedNodes ?? [], ...event.failureNodes ?? [],
    ...event.topology?.show ?? [], ...event.topology?.hide ?? []]);
  const edges = new Set([...event.links ?? [], ...event.topology?.show ?? [], ...event.topology?.hide ?? []]);
  for (const edge of graph?.edges ?? []) if (edges.has(edge.id)) {
    selected.add(edge.from);
    selected.add(edge.to);
  }
  return selected;
}

function validToken(token) {
  return plain(token) && (text(token.label) || icons.has(token.icon))
    && (token.label === undefined || text(token.label))
    && (token.pending === undefined || text(token.pending))
    && (token.icon === undefined || icons.has(token.icon))
    && (token.tone === undefined || tones.has(token.tone))
    && (token.mono === undefined || typeof token.mono === 'boolean')
    && (token.change === undefined || typeof token.change === 'boolean');
}

function validRows(rows) {
  return Array.isArray(rows) && rows.length >= 1 && rows.length <= 3
    && rows.every(row => Array.isArray(row) && row.length >= 1 && row.length <= 6 && row.every(validToken));
}

function validVisual(value) {
  if (!plain(value)) return false;
  if (value.retired !== undefined && !validToken(value.retired)) return false;
  if (value.workingRows !== undefined && !validRows(value.workingRows)) return false;
  if (value.delay !== undefined && !(Number.isFinite(value.delay) && value.delay >= 0 && value.delay <= 1800)) return false;
  if (value.kind === 'flow' || value.kind === 'rows') return validRows(value.rows);
  if (value.kind === 'merge') return Array.isArray(value.inputs) && value.inputs.length === 2
    && value.inputs.every(validToken) && validToken(value.output);
  if (value.kind === 'table') return text(value.table) && text(value.field) && text(value.tag)
    && (value.pending === undefined || text(value.pending))
    && (value.tone === undefined || tones.has(value.tone))
    && (value.change === undefined || typeof value.change === 'boolean');
  return false;
}

function sourceExists(event, source, id) {
  if (!plain(source)) return false;
  const file = typeof source.path === 'string' && event.changes?.some(change =>
    change.path === source.path && change.diff?.trim() && (!change.nodes || change.nodes.includes(id)));
  const check = Number.isInteger(source.evidenceIndex) && source.evidenceIndex >= 0
    && source.evidenceIndex < (event.evidence?.length ?? 0);
  return source.path !== undefined ? file && source.evidenceIndex === undefined : check;
}

export function validateVisuals(event, where, graph) {
  if (event.nodeVisuals === undefined) return;
  if (!plain(event.nodeVisuals)) throw Error(where + '.nodeVisuals 必须是以节点 ID 为键的对象');
  const nodes = graph && new Set(graph.nodes.map(node => node.id));
  const attached = availableNodes(event, graph);
  for (const [id, visual] of Object.entries(event.nodeVisuals)) {
    const field = where + '.nodeVisuals.' + id;
    const canDefer = !graph && (event.links?.length || event.topology?.show?.length || event.topology?.hide?.length);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/.test(id) || (nodes && !nodes.has(id))
      || (!attached.has(id) && !canDefer)) throw Error(field + ' 没有关联到此步骤的节点');
    if (!validVisual(visual)) throw Error(field + ' 的图形组件无效');
    if (!sourceExists(event, visual.source, id)) throw Error(field + ' 须引用有 diff 的文件或已记录的过程证据');
    if (visual.returnLink !== undefined && !event.links?.includes(visual.returnLink))
      throw Error(field + '.returnLink 必须引用此步骤的链路');
  }
}

function changesFor(event, node, assigned) {
  const normalized = (node.path ?? '').replace(/\\/g, '/').replace(/\/$/, '');
  return (event.changes ?? []).filter(change => {
    if (change.nodes) return change.nodes.includes(node.id);
    if (assigned.size === 1) return true;
    const path = change.path.replace(/\\/g, '/');
    return normalized && (path === normalized || path.startsWith(normalized + '/'));
  });
}

function patchLines(diff) {
  const added = [], removed = [];
  let hunk = false;
  for (const line of diff.split(/\r?\n/)) {
    if (/^@@ /.test(line)) hunk = true;
    else if (line.startsWith('diff --git ')) hunk = false;
    else if (hunk && line.startsWith('+')) added.push(line.slice(1));
    else if (hunk && line.startsWith('-')) removed.push(line.slice(1));
  }
  return { added, removed };
}

const flow = (...items) => ({kind:'flow', rows:[items]});
const token = (label, data = {}) => ({label, ...data});

function fromPatch(change) {
  const { added, removed } = patchLines(change.diff ?? '');
  const addText = added.join('\n');
  const column = addText.match(/\bALTER\s+TABLE\s+([\w.]+)\s+ADD\s+(?:COLUMN\s+)?(\w+)\s+([^;\n]+)/i);
  if (column && !sensitive.test(column[2])) {
    const value = column[3].match(/\bDEFAULT\s+(true|false|null|-?\d+(?:\.\d+)?)\b/i)?.[1];
    return {kind:'table', table:column[1], field:column[2], tag:value ?? '新增', pending:'待新增', change:true};
  }
  const route = addText.match(/\b(?:router|app)\.(get|post|put|patch|delete|head)\s*\(\s*['"]([/][\w/.:{}-]{1,100})['"]/i);
  if (route) return flow(token(route[1].toUpperCase(), {mono:true}), token(route[2], {mono:true, change:true}));
  if (added.length !== 1 || removed.length !== 1) return;
  const assignment = /^\s*(?:(?:const|let|var|export\s+const)\s+)?["']?([\w.-]+)["']?\s*[:=]\s*(-?\d+(?:\.\d+)?|true|false|null)\s*[,;]?\s*$/i;
  const before = removed[0].match(assignment), after = added[0].match(assignment);
  if (before && after && before[1] === after[1] && before[2] !== after[2] && !sensitive.test(after[1])) {
    return flow(token(before[2], {mono:true}), token(after[2], {mono:true, change:true, pending:'待更新'}));
  }
}

export function compileVisuals(graph, events) {
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  return events.map(event => {
    const result = Object.create(null);
    const changed = new Set(event.changedNodes ?? event.targets ?? []);
    for (const id of event.topology?.show ?? []) if (nodes.has(id)) changed.add(id);
    for (const id of event.topology?.hide ?? []) if (nodes.has(id)) changed.add(id);
    for (const [id, visual] of Object.entries(event.nodeVisuals ?? {})) result[id] = visual;
    const attached = availableNodes(event, graph);
    for (const [id, note] of Object.entries(event.nodeNotes ?? {})) {
      if (has(result, id) || !nodes.has(id) || !attached.has(id) || !validVisual(note?.visual)) continue;
      const file = changesFor(event, nodes.get(id), changed).find(change => change.diff);
      const source = file ? {path:file.path} : event.evidence?.length === 1 ? {evidenceIndex:0} : undefined;
      if (!source && !event.evidence?.length) continue;
      const {returnLink, ...visual} = note.visual;
      result[id] = {...visual, source, ...(event.links?.includes(returnLink) ? {returnLink} : {})};
    }
    if (event.type === 'edit') {
      for (const id of changed) {
        if (!nodes.has(id) || has(result,id)) continue;
        for (const change of changesFor(event,nodes.get(id),changed)) {
          const visual = fromPatch(change);
          if (visual) {
            result[id] = {...visual, source:{path:change.path}};
            break;
          }
        }
      }
    }
    if (event.type === 'check' && event.status === 'ok' && event.targets?.length === 1) {
      const [id] = event.targets;
      if (!has(result,id)) {
        for (const [evidenceIndex, line] of (event.evidence ?? []).entries()) {
          const match = line.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD)\s+([/][\w/.:{}-]{1,100})\s*(?:→|=>|->)\s*(\d{3})\b/);
          if (!match) continue;
          result[id] = {...flow(token(match[1],{mono:true}),token(match[3],{mono:true,tone:'ok',pending:'待验证'})),source:{evidenceIndex}};
          break;
        }
      }
    }
    return result;
  });
}
