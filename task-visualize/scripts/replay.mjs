import { appendFileSync, closeSync, fstatSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildTimeline } from './timeline.mjs';
import { buildLayout } from './layout.mjs';
import { compileVisuals, validateVisuals } from './visuals.mjs';

const types = new Set(['inspect', 'design', 'edit', 'check', 'issue', 'decision', 'deliver']);
const statuses = new Set(['ok', 'failed', 'running', 'skipped', 'unknown']);
const coverages = new Set(['live', 'retrospective', 'demo']);
const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;
const timePattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/;

function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}

function object(value, where) {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), `${where} 必须是对象`);
  return value;
}

function array(value, where) {
  requireValue(Array.isArray(value), `${where} 必须是数组`);
  return value;
}

function string(value, where) {
  requireValue(typeof value === 'string' && value.trim(), `${where} 必须是非空文本`);
  return value;
}

function optionalStrings(value, where) {
  return value === undefined ? [] : array(value, where).map((entry, index) => string(entry, `${where}[${index}]`));
}

function uniqueId(id, registry, where) {
  requireValue(typeof id === 'string' && idPattern.test(id), `${where}.id 格式无效`);
  requireValue(!registry.has(id), `${where}.id 重复：${id}`);
  registry.add(id);
}

function references(value, registry, where) {
  const ids = optionalStrings(value, where);
  const seen = new Set();
  for (const id of ids) {
    uniqueId(id, seen, where);
    requireValue(!registry || registry.has(id), `${where} 引用不存在：${id}`);
  }
  return seen;
}

function validateGraph(graph) {
  object(graph, 'graph');
  string(graph.title, 'graph.title');
  string(graph.project, 'graph.project');
  requireValue(coverages.has(graph.coverage), 'graph.coverage 必须是 live、retrospective 或 demo');
  optionalStrings(graph.gaps, 'graph.gaps');
  const agents = new Set();
  for (const [index, agent] of array(graph.agents ?? [], 'graph.agents').entries()) {
    const where = `graph.agents[${index}]`;
    object(agent, where);
    uniqueId(agent.id, agents, where);
    string(agent.label, `${where}.label`);
  }
  const groups = new Set();
  const nodes = new Set();
  const edges = new Set();

  for (const [index, group] of array(graph.groups, 'graph.groups').entries()) {
    const where = `graph.groups[${index}]`;
    object(group, where);
    uniqueId(group.id, groups, where);
    string(group.label, `${where}.label`);
  }
  for (const [index, node] of array(graph.nodes, 'graph.nodes').entries()) {
    const where = `graph.nodes[${index}]`;
    object(node, where);
    uniqueId(node.id, nodes, where);
    requireValue(groups.has(node.group), `${where}.group 引用不存在：${node.group}`);
    string(node.label, `${where}.label`);
    if (node.path !== undefined) string(node.path, `${where}.path`);
    if (node.description !== undefined) string(node.description, `${where}.description`);
    requireValue(node.initial === undefined || typeof node.initial === 'boolean', `${where}.initial 必须是布尔值`);
  }
  for (const [index, edge] of array(graph.edges, 'graph.edges').entries()) {
    const where = `graph.edges[${index}]`;
    object(edge, where);
    uniqueId(edge.id, edges, where);
    requireValue(!nodes.has(edge.id), `${where}.id 已被节点使用：${edge.id}`);
    requireValue(nodes.has(edge.from) && nodes.has(edge.to), `${where} 的起点或终点不存在`);
    if (edge.label !== undefined) string(edge.label, `${where}.label`);
    requireValue(edge.initial === undefined || typeof edge.initial === 'boolean', `${where}.initial 必须是布尔值`);
  }
  return { nodes, edges, agents, entities: new Set([...nodes, ...edges]) };
}

function timestamp(value, where) {
  requireValue(typeof value === 'string' && timePattern.test(value) && Number.isFinite(Date.parse(value)),
    `${where} 必须是带时区的 ISO 8601 时间`);
  return Date.parse(value);
}

function validateEvent(event, where, graphIds, graph) {
  object(event, where);
  requireValue(types.has(event.type), `${where}.type 无效`);
  requireValue(event.status === undefined || statuses.has(event.status), `${where}.status 无效`);
  string(event.title, `${where}.title`);
  string(event.summary, `${where}.summary`);
  const end = event.time === undefined ? undefined : timestamp(event.time, `${where}.time`);
  if (event.startedAt !== undefined) {
    const start = timestamp(event.startedAt, `${where}.startedAt`);
    requireValue((end === undefined && event.status === 'running') || (end !== undefined && start < end), `${where}.startedAt 必须早于实际结束时间 time`);
  }
  if (event.agent !== undefined) {
    uniqueId(event.agent, new Set(), `${where}.agent`);
    requireValue(!graphIds || graphIds.agents.has(event.agent), `${where}.agent 引用不存在：${event.agent}`);
  }
  for (const [index, change] of array(event.changes ?? [], `${where}.changes`).entries()) {
    const field = `${where}.changes[${index}]`;
    object(change, field);
    string(change.path, `${field}.path`);
    string(change.summary, `${field}.summary`);
    if (change.diff !== undefined) string(change.diff, `${field}.diff`);
    references(change.nodes, graphIds?.nodes, field + '.nodes');
  }
  references(event.targets, graphIds?.nodes, `${where}.targets`);
  references(event.changedNodes, graphIds?.nodes, `${where}.changedNodes`);
  references(event.links, graphIds?.edges, `${where}.links`);
  references(event.failureNodes, graphIds?.nodes, where + '.failureNodes');
  optionalStrings(event.evidence, `${where}.evidence`);
  if (event.topology !== undefined) {
    object(event.topology, `${where}.topology`);
    const shown = references(event.topology.show, graphIds?.entities, `${where}.topology.show`);
    const hidden = references(event.topology.hide, graphIds?.entities, `${where}.topology.hide`);
    for (const id of shown) requireValue(!hidden.has(id), `${where} 同时显示和隐藏了 ${id}`);
  }
  validateVisuals(event, where, graph);
}

function parseJson(content, where) {
  try {
    return JSON.parse(content);
  } catch (error) {
    throw new Error(`${where} 的 JSON 无效：${error.message}`);
  }
}

function readText(path) {
  return readFileSync(path === '-' ? 0 : path, 'utf8').replace(/^\uFEFF/, '');
}

function append(logPath, inputPath) {
  requireValue(inputPath === '-' || resolve(inputPath) !== resolve(logPath), '事件输入和日志必须是不同文件');
  const input = parseJson(readText(inputPath), inputPath);
  const events = Array.isArray(input) ? input : [input];
  requireValue(events.length > 0, '事件输入为空');
  events.forEach((event, index) => validateEvent(event, `事件 ${index + 1}`));
  const file = openSync(logPath, 'a+');
  try {
    const size = fstatSync(file).size;
    const lastByte = Buffer.alloc(1);
    if (size > 0) readSync(file, lastByte, 0, 1, size - 1);
    const prefix = size > 0 && lastByte[0] !== 10 ? '\n' : '';
    appendFileSync(file, prefix + events.map(event => JSON.stringify(event)).join('\n') + '\n', 'utf8');
  } finally {
    closeSync(file);
  }
  console.log(`已追加 ${events.length} 步。`);
}

function render(graphPath, logPath, outputPath) {
  requireValue(![graphPath, logPath].some(path => resolve(path) === resolve(outputPath)),
    'HTML 输出不能覆盖输入文件');
  const graph = parseJson(readText(graphPath), graphPath);
  const graphIds = validateGraph(graph);
  const events = [];
  for (const [index, line] of readText(logPath).split('\n').entries()) {
    if (!line.trim()) continue;
    const where = `日志第 ${index + 1} 行`;
    const event = parseJson(line, where);
    validateEvent(event, where, graphIds, graph);
    events.push(event);
  }
  const modern = graph.agents !== undefined || events.some(event => event.startedAt || event.changedNodes || event.changes);
  const timeline = buildTimeline(events, modern);
  if (modern && events.some(event => !event.time) && events.some(event => event.time)) {
    graph.gaps = [...new Set([
      ...graph.gaps ?? [], '部分步骤没有时间戳，按日志放在此前已记录的步骤之后。并行关系依据已知施工区间呈现。',
    ])];
  }
  const assets = new URL('../assets/', import.meta.url);
  const template = readFileSync(new URL('player.html', assets), 'utf8');
  const components = {
    STYLE: readFileSync(new URL('player.css', assets), 'utf8'),
    SCRIPT: readFileSync(new URL('player.js', assets), 'utf8'),
    DATA: JSON.stringify({ graph, events, timeline, layout: buildLayout(graph, events), visuals: compileVisuals(graph, events) }).replace(/</g, '\\u003c'),
  };
  const html = template.replace(/<!--REPLAY_(STYLE|SCRIPT|DATA)-->/g, (_, key) => components[key]);
  writeFileSync(outputPath, html, 'utf8');
  console.log(`已生成 ${events.length} 条事件、${timeline.length - 1} 个播放步骤：${outputPath}`);
}

try {
  const [action, ...args] = process.argv.slice(2);
  if (action === 'append' && args.length === 2) append(...args);
  else if (action === 'render' && args.length === 3) render(...args);
  else throw new Error('用法：replay.mjs append <events.jsonl> <event.json|-> 或 replay.mjs render <graph.json> <events.jsonl> <replay.html>');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
