import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';

const MODE_BITS = Object.freeze({ walking: 1, cycling: 2, vehicle: 4 });

function normalizedMode(mode) {
  const key = String(mode || 'walking').toLowerCase();
  return MODE_BITS[key] ? key : 'walking';
}

export class UrbanMobilityNetworkDataset extends BaseSemanticDataset {
  constructor({
    nodes = [],
    edges = [],
    registry = [],
    bundle = {},
    quality = {},
    contract = null,
    templates = {},
    roleMapping = {},
    validation = null,
    source = null,
    adaptorResults = null
  } = {}) {
    super({
      type: 'UrbanMobilityNetworkDataset',
      semanticClass: contract?.class || 'UrbanMobilityNetwork',
      taxonomyId: 'urban-mobility',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults,
      metadata: { crs: quality.crs || bundle.manifest?.crs, origin: bundle.manifest?.origin }
    });
    this.nodes = nodes;
    this.edges = edges;
    this.registry = registry;
    this.bundle = bundle;
    this.quality = quality;
    this.nodeMap = new Map(nodes.map((node) => [node.id, node]));
    this.edgeMap = new Map(edges.map((edge) => [edge.id, edge]));
    this.edgeIndex = new Map(edges.map((edge, index) => [edge.id, index]));
    this.adjacencyCache = new Map();
    this.componentCache = new Map();
    this.spatialBuckets = null;
  }

  listNodes() { return this.nodes; }
  listEdges() { return this.edges; }
  getNode(id) { return this.nodeMap.get(String(id)) || null; }
  getEdge(id) { return this.edgeMap.get(String(id)) || null; }
  getEdgeIndex(id) { return this.edgeIndex.get(String(id)) ?? -1; }
  getRegistryEntity(index) { return this.registry[Number(index)] || null; }

  getPath(edgeId) {
    const edge = typeof edgeId === 'object' ? edgeId : this.getEdge(edgeId);
    if (!edge) return [];
    const values = this.bundle.paths || new Float32Array();
    const result = [];
    for (let index = edge.pathStart; index < edge.pathStart + edge.pathCount; index += 1) {
      result.push({ x: values[index * 2], y: 0, z: values[index * 2 + 1] });
    }
    return result;
  }

  isEligible(edge, mode) {
    return Boolean((edge.eligibilityMask ?? 7) & MODE_BITS[normalizedMode(mode)]);
  }

  getAdjacency(mode = 'walking') {
    const key = normalizedMode(mode);
    if (this.adjacencyCache.has(key)) return this.adjacencyCache.get(key);
    const adjacency = new Map(this.nodes.map((node) => [node.id, []]));
    this.edges.forEach((edge, edgeIndex) => {
      if (!this.isEligible(edge, key)) return;
      const forward = { edgeId: edge.id, edgeIndex, to: edge.target, length: edge.length, reversed: false };
      const reverse = { edgeId: edge.id, edgeIndex, to: edge.source, length: edge.length, reversed: true };
      if (edge.direction !== 'reverse') adjacency.get(edge.source)?.push(forward);
      if (edge.direction !== 'forward') adjacency.get(edge.target)?.push(reverse);
    });
    this.adjacencyCache.set(key, adjacency);
    return adjacency;
  }

  getConnectedComponents(mode = 'walking') {
    const key = normalizedMode(mode);
    if (this.componentCache.has(key)) return this.componentCache.get(key);
    const adjacency = new Map(this.nodes.map((node) => [node.id, []]));
    this.edges.forEach((edge) => {
      if (!this.isEligible(edge, key)) return;
      adjacency.get(edge.source)?.push(edge.target);
      adjacency.get(edge.target)?.push(edge.source);
    });
    const visited = new Set();
    const components = [];
    this.nodes.forEach((node) => {
      if (visited.has(node.id)) return;
      const queue = [node.id];
      const nodeIds = [];
      visited.add(node.id);
      while (queue.length) {
        const current = queue.pop();
        nodeIds.push(current);
        for (const target of adjacency.get(current) || []) {
          if (!visited.has(target)) {
            visited.add(target);
            queue.push(target);
          }
        }
      }
      components.push({ id: `component-${components.length}`, nodeIds, nodeCount: nodeIds.length });
    });
    components.sort((a, b) => b.nodeCount - a.nodeCount);
    components.forEach((component, index) => { component.rank = index + 1; });
    this.componentCache.set(key, components);
    return components;
  }

  nearestNode(position, mode = 'walking') {
    if (!position) return null;
    const eligible = new Set();
    this.edges.forEach((edge) => {
      if (!this.isEligible(edge, mode)) return;
      eligible.add(edge.source);
      eligible.add(edge.target);
    });
    let best = null;
    let bestDistance = Infinity;
    this.nodes.forEach((node) => {
      if (!eligible.has(node.id)) return;
      const dx = node.x - Number(position.x || 0);
      const dz = node.z - Number(position.z || 0);
      const distance = dx * dx + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = node;
      }
    });
    return best;
  }

  getClimateAssociations(edgeId) {
    const edge = typeof edgeId === 'object' ? edgeId : this.getEdge(edgeId);
    const values = this.bundle.associations;
    if (!edge || !values || !edge.associationCount) return [];
    const rows = [];
    for (let index = edge.associationStart; index < edge.associationStart + edge.associationCount; index += 1) {
      rows.push({ cellIndex: values[index * 2], weight: values[index * 2 + 1] / 1000 });
    }
    return rows;
  }

  getRenderSupport() {
    return {
      nodes: this.bundle.nodes,
      edges: this.bundle.edges,
      paths: this.bundle.paths,
      edgeStride: this.bundle.manifest?.layout?.edgeStride || 8,
      origin: this.bundle.manifest?.origin,
      bounds: this.bundle.manifest?.bounds
    };
  }
}
