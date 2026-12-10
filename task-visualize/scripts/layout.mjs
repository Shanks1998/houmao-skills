function attachedNodes(event, byId) {
  return (event.changedNodes ?? (event.type === 'edit' ? event.targets : undefined) ?? [])
    .concat(event.targets ?? [], event.topology?.show ?? [], event.topology?.hide ?? [])
    .filter(id => byId.has(id));
}

export function buildLayout(graph, events) {
  const byId = new Map(graph.nodes.map(node => [node.id, node]));
  const level = new Map(graph.groups.map((group, index) => [group.id, index]));
  const work = new Set(events.filter(event => ['edit', 'check', 'issue'].includes(event.type))
    .flatMap(event => attachedNodes(event, byId)));
  const changedEdges = new Set(events.flatMap(event => [...event.links ?? [], ...event.topology?.show ?? []]));
  const addedEdges = new Set(events.flatMap(event => event.topology?.show ?? []));
  const routes = new Map(graph.nodes.map(node => [node.id, { score: 0, nodes: [node.id] }]));
  const outgoing = new Map(graph.nodes.map(node => [node.id, []]));
  for (const edge of graph.edges) outgoing.get(edge.from).push(edge);
  for (const node of [...graph.nodes].sort((a, b) => level.get(a.group) - level.get(b.group))) {
    for (const edge of outgoing.get(node.id)) {
      if (level.get(node.group) >= level.get(byId.get(edge.to).group)) continue;
      const prior = routes.get(node.id);
      const points = addedEdges.has(edge.id) ? 10 : changedEdges.has(edge.id) ? 4
        : work.has(edge.from) && work.has(edge.to) ? 2 : 1;
      if (prior.score + points <= routes.get(edge.to).score) continue;
      routes.set(edge.to, { score: prior.score + points, nodes: [...prior.nodes, edge.to] });
    }
  }
  const route = [...routes.values()].reduce((best, path) => path.score > best.score ? path : best,
    { score: 0, nodes: [] }).nodes;
  const onRoute = new Set(route);
  const predecessors = new Map(graph.nodes.map(node => [node.id, []]));
  for (const edge of graph.edges) predecessors.get(edge.to).push(edge.from);
  const upstream = new Set(route);
  const frontier = [...route];
  for (let i = 0; i < frontier.length; i++) {
    const id = frontier[i];
    for (const before of predecessors.get(id)) {
      if (upstream.has(before)) continue;
      if (!onRoute.has(id) && byId.get(before).group !== byId.get(id).group) continue;
      upstream.add(before);
      frontier.push(before);
    }
  }
  const lanes = new Map(graph.groups.map(group => [group.id, { above: [], anchor: null, below: [] }]));
  const firstRouteLevel = route.length ? level.get(byId.get(route[0]).group) : -1;
  for (const node of graph.nodes) {
    const lane = lanes.get(node.group);
    if (onRoute.has(node.id)) {
      lane.anchor = node.id;
      continue;
    }
    const before = route.length && (level.get(node.group) < firstRouteLevel
      || upstream.has(node.id));
    (before ? lane.above : lane.below).push(node.id);
  }
  const aboveCount = Math.max(0, ...[...lanes.values()].map(lane => lane.above.length));
  const rows = [];
  const positions = Object.create(null);
  function place(id, index) {
    const working = work.has(id);
    positions[id] = { row: index + 2, working, primary: working };
    rows[index] = Math.max(rows[index] ?? 0, working ? 183 : 73);
  }
  for (const lane of lanes.values()) {
    lane.above.forEach((id, index) => place(id, aboveCount - lane.above.length + index));
    if (lane.anchor) place(lane.anchor, aboveCount);
    lane.below.forEach((id, index) => place(id, aboveCount + (route.length ? 1 : 0) + index));
  }
  for (const placement of Object.values(positions)) placement.nudge = rows[placement.row-2] >= 183 ? 24 : 0;
  return { rows: Array.from(rows, height => height || 73), positions };
}
