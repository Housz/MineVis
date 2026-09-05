let graph = null;
const MODE_BITS = { walking: 1, cycling: 2, vehicle: 4 };

class MinHeap {
  constructor() { this.items = []; }
  push(node, cost) {
    const item = { node, cost };
    this.items.push(item);
    let index = this.items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.items[parent].cost <= cost) break;
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.items[index] = item;
  }
  pop() {
    if (!this.items.length) return null;
    const root = this.items[0];
    const tail = this.items.pop();
    if (this.items.length && tail) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= this.items.length) break;
        let child = left;
        if (right < this.items.length && this.items[right].cost < this.items[left].cost) child = right;
        if (this.items[child].cost >= tail.cost) break;
        this.items[index] = this.items[child];
        index = child;
      }
      this.items[index] = tail;
    }
    return root;
  }
}

function adjacency(mode) {
  const bit = MODE_BITS[mode] || 1;
  const result = Array.from({ length: graph.nodeCount }, () => []);
  for (let index = 0; index < graph.edgeCount; index += 1) {
    if (!(graph.eligibility[index] & bit)) continue;
    const source = graph.sources[index];
    const target = graph.targets[index];
    const direction = graph.directions[index];
    if (direction !== 2) result[source].push({ to: target, edge: index });
    if (direction !== 1) result[target].push({ to: source, edge: index });
  }
  return result;
}

function solve(list, start, target, budget, conditionScores, conditionWeight) {
  const distances = new Float64Array(graph.nodeCount);
  const previousNode = new Int32Array(graph.nodeCount);
  const previousEdge = new Int32Array(graph.nodeCount);
  distances.fill(Infinity);
  previousNode.fill(-1);
  previousEdge.fill(-1);
  distances[start] = 0;
  const heap = new MinHeap();
  heap.push(start, 0);
  while (heap.items.length) {
    const current = heap.pop();
    if (!current || current.cost !== distances[current.node]) continue;
    if (target >= 0 && current.node === target) break;
    if (current.cost > budget) continue;
    for (const link of list[current.node]) {
      const score = conditionScores && Number.isFinite(conditionScores[link.edge])
        ? conditionScores[link.edge]
        : 0;
      const cost = graph.lengths[link.edge] * (1 + conditionWeight * score);
      const next = current.cost + cost;
      if (next >= distances[link.to]) continue;
      distances[link.to] = next;
      previousNode[link.to] = current.node;
      previousEdge[link.to] = link.edge;
      heap.push(link.to, next);
    }
  }
  const route = [];
  if (target >= 0 && Number.isFinite(distances[target])) {
    let current = target;
    while (current !== start && current >= 0) {
      const edge = previousEdge[current];
      if (edge < 0) break;
      route.push(edge);
      current = previousNode[current];
    }
    route.reverse();
  }
  const reachableEdges = [];
  if (Number.isFinite(budget)) {
    for (let edge = 0; edge < graph.edgeCount; edge += 1) {
      if (distances[graph.sources[edge]] <= budget || distances[graph.targets[edge]] <= budget) {
        reachableEdges.push(edge);
      }
    }
  }
  return {
    route: Uint32Array.from(route),
    reachableEdges: Uint32Array.from(reachableEdges),
    cost: target >= 0 && Number.isFinite(distances[target]) ? distances[target] : null
  };
}

self.onmessage = (event) => {
  const data = event.data;
  if (data.type === 'init') {
    graph = {
      nodeCount: data.nodeCount,
      edgeCount: data.edgeCount,
      sources: new Uint32Array(data.sources),
      targets: new Uint32Array(data.targets),
      lengths: new Float32Array(data.lengths),
      directions: new Uint8Array(data.directions),
      eligibility: new Uint8Array(data.eligibility)
    };
    self.postMessage({ id: data.id, initialized: true });
    return;
  }
  if (!graph) throw new Error('Urban routing worker is not initialized.');
  const list = adjacency(data.mode);
  const conditionScores = data.conditionScores ? new Float32Array(data.conditionScores) : null;
  const baseline = solve(list, data.start, data.target, data.budget, null, 0);
  const climate = conditionScores
    ? solve(list, data.start, data.target, data.budget, conditionScores, data.conditionWeight || 0)
    : {
        route: baseline.route.slice(),
        reachableEdges: baseline.reachableEdges.slice(),
        cost: baseline.cost
      };
  self.postMessage({
    id: data.id,
    baselineRoute: baseline.route.buffer,
    climateRoute: climate.route.buffer,
    reachableEdges: climate.reachableEdges.buffer,
    baselineCost: baseline.cost,
    climateCost: climate.cost
  }, [baseline.route.buffer, climate.route.buffer, climate.reachableEdges.buffer]);
};
