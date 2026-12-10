export function buildTimeline(events, modern) {
  const frames = [{ kind: 'baseline', entries: [], applied: [] }];
  const scope = { nodes: new Set(), edges: new Set(), topology: new Set() };
  if (modern) {
    for (const event of events) {
      if (event.type === 'edit' || event.changes?.length || event.changedNodes?.length) {
        for (const id of event.changedNodes ?? event.targets ?? []) scope.nodes.add(id);
        for (const id of event.links ?? []) scope.edges.add(id);
      }
      for (const id of event.topology?.show ?? []) scope.topology.add(id);
      for (const id of event.topology?.hide ?? []) scope.topology.add(id);
    }
    if (Object.values(scope).some(set => set.size)) {
      const targets = Object.fromEntries(Object.entries(scope).map(([key, set]) => [key, [...set]]));
      frames.push({ kind: 'scope', targets, entries: [], applied: [] });
    }
  }

  function point(index) {
    return { time: events[index].time, entries: [{ index, phase: 'point' }], applied: [index] };
  }

  if (!modern) return [...frames, ...events.map((_, index) => point(index))];

  function datedFrames() {
    const moments = new Map();
    function moment(time) {
      const key = Date.parse(time);
      if (!moments.has(key)) moments.set(key, { time, starts: [], finishes: [] });
      return moments.get(key);
    }
    for (const [index, event] of events.entries()) {
      if (event.startedAt) moment(event.startedAt).starts.push(index);
      if (event.time) moment(event.time).finishes.push(index);
    }
    const active = new Set();
    const dated = [];
    for (const [, { time, starts, finishes }] of [...moments].sort(([a], [b]) => a - b)) {
      for (const index of finishes) active.delete(index);
      const entries = [
        ...finishes.map(index => ({ index, phase: events[index].startedAt ? 'finish' : 'point' })),
        ...starts.map(index => ({ index, phase: 'start' })),
        ...[...active].map(index => ({ index, phase: 'active' })),
      ];
      for (const index of starts) active.add(index);
      const agents = new Set([...active].map(index => events[index].agent).filter(Boolean));
      dated.push({ time, entries, applied: finishes, parallel: agents.size });
    }
    return dated;
  }

  const dated = datedFrames();
  const finishAt = new Map();
  dated.forEach((entry, index) => {
    for (const event of entry.applied) finishAt.set(event, index);
    for (const item of entry.entries) if (item.phase === 'start' && !events[item.index].time) finishAt.set(item.index, index);
  });
  const undated = new Map();
  let anchor = -1;
  for (const [index, event] of events.entries()) {
    if (event.time || event.startedAt) {
      anchor = Math.max(anchor, finishAt.get(index));
    } else {
      if (!undated.has(anchor)) undated.set(anchor, []);
      undated.get(anchor).push(point(index));
    }
  }
  frames.push(...(undated.get(-1) ?? []));
  dated.forEach((entry, index) => frames.push(entry, ...(undated.get(index) ?? [])));
  return frames;
}
