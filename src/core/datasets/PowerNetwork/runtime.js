import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';

export class PowerNetworkDataset extends BaseSemanticDataset {
  constructor({ network = {}, layout = {}, manifest = {}, quality = {}, contract = null, templates = {}, roleMapping = {}, validation = null, source = null, adaptorResults = null } = {}) {
    super({
      type: 'PowerNetworkDataset',
      semanticClass: contract?.class || 'PowerNetwork',
      taxonomyId: 'power-systems',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults,
      metadata: {
        caseId: network.caseId,
        caseHash: network.caseHash,
        baseMVA: network.baseMVA,
        matpowerVersion: manifest.matpowerVersion
      }
    });
    this.baseMVA = network.baseMVA;
    this.caseId = network.caseId;
    this.caseHash = network.caseHash;
    this.buses = Object.freeze((network.buses || []).map((item) => Object.freeze({ ...item })));
    this.branches = Object.freeze((network.branches || []).map((item) => Object.freeze({ ...item })));
    this.generators = Object.freeze((network.generators || []).map((item) => Object.freeze({ ...item })));
    this.layout = Object.freeze({ ...layout, positions: Object.freeze({ ...(layout.positions || {}) }) });
    this.manifest = manifest;
    this.quality = quality;
    this.busMap = new Map(this.buses.map((item) => [item.id, item]));
    this.branchMap = new Map(this.branches.map((item) => [item.id, item]));
    this.generatorMap = new Map(this.generators.map((item) => [item.id, item]));
    this.adjacencyCache = new Map();
  }

  listBuses() { return this.buses; }
  listBranches() { return this.branches; }
  listGenerators() { return this.generators; }
  getBus(id) { return this.busMap.get(String(id)) || null; }
  getBranch(id) { return this.branchMap.get(String(id)) || null; }
  getGenerator(id) { return this.generatorMap.get(String(id)) || null; }

  getAdjacency({ activeOnly = true } = {}) {
    const key = activeOnly ? 'active' : 'all';
    if (this.adjacencyCache.has(key)) return this.adjacencyCache.get(key);
    const adjacency = new Map(this.buses.map((bus) => [bus.id, []]));
    this.branches.forEach((branch) => {
      if (activeOnly && Number(branch.status) !== 1) return;
      adjacency.get(branch.fromBusId)?.push({ busId: branch.toBusId, branchId: branch.id });
      adjacency.get(branch.toBusId)?.push({ busId: branch.fromBusId, branchId: branch.id });
    });
    this.adjacencyCache.set(key, adjacency);
    return adjacency;
  }

  getNeighbors(busId, options = {}) {
    return (this.getAdjacency(options).get(String(busId)) || []).map((item) => ({
      ...item,
      bus: this.getBus(item.busId),
      branch: this.getBranch(item.branchId)
    }));
  }

  getConnectedComponents({ activeOnly = true } = {}) {
    const adjacency = this.getAdjacency({ activeOnly });
    const visited = new Set();
    const components = [];
    this.buses.forEach((bus) => {
      if (visited.has(bus.id)) return;
      const pending = [bus.id];
      const busIds = [];
      visited.add(bus.id);
      while (pending.length) {
        const current = pending.pop();
        busIds.push(current);
        (adjacency.get(current) || []).forEach(({ busId: neighbor }) => {
          if (!visited.has(neighbor)) {
            visited.add(neighbor);
            pending.push(neighbor);
          }
        });
      }
      components.push({ id: 'component-' + (components.length + 1), busIds, busCount: busIds.length });
    });
    return components.sort((a, b) => b.busCount - a.busCount);
  }

  getSourceCaseInfo() {
    return {
      caseId: this.caseId,
      caseHash: this.caseHash,
      baseMVA: this.baseMVA,
      matpowerVersion: this.manifest?.matpowerVersion
    };
  }

  getVisualizationLayout() {
    return this.layout;
  }
}
