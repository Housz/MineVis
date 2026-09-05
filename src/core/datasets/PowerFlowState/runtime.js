import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';

function scenarioIndex(envelope = {}) {
  return {
    buses: new Map((envelope.busResults || []).map((row) => [row.busId, row])),
    generators: new Map((envelope.generatorResults || []).map((row) => [row.generatorId, row])),
    branches: new Map((envelope.branchResults || []).map((row) => [row.branchId, row]))
  };
}

function metricValues(envelope, metric) {
  if (!envelope) return [];
  if (['vm', 'va'].includes(metric)) return (envelope.busResults || []).map((row) => row[metric]);
  if (['pg', 'qg'].includes(metric)) return (envelope.generatorResults || []).map((row) => row[metric]);
  return (envelope.branchResults || []).map((row) => row[metric]);
}

export class PowerFlowStateDataset extends BaseSemanticDataset {
  constructor({ baseline, active, revision = 0, provenance = {}, contract = null, templates = {}, roleMapping = {}, validation = null } = {}) {
    super({
      type: 'PowerFlowStateDataset',
      semanticClass: contract?.class || 'PowerFlowState',
      taxonomyId: 'power-systems',
      contract,
      templates,
      roleMapping,
      validation,
      metadata: { revision, provenance }
    });
    this.baseline = Object.freeze(baseline);
    this.active = Object.freeze(active);
    this.revision = revision;
    this.provenance = Object.freeze({ ...provenance });
    this.indices = {
      baseline: scenarioIndex(baseline),
      active: scenarioIndex(active)
    };
  }

  listScenarios() { return ['baseline', 'active']; }
  getScenario(key = 'active') { return key === 'baseline' ? this.baseline : this.active; }
  getBusState(id, key = 'active') { return this.indices[key]?.buses.get(String(id)) || null; }
  getGeneratorState(id, key = 'active') { return this.indices[key]?.generators.get(String(id)) || null; }
  getBranchState(id, key = 'active') { return this.indices[key]?.branches.get(String(id)) || null; }

  getMetricSummary(metric, key = 'active') {
    const values = metricValues(this.getScenario(key), metric).map(Number).filter(Number.isFinite);
    if (!values.length) return { count: 0, min: null, max: null, mean: null };
    return {
      count: values.length,
      min: Math.min(...values),
      max: Math.max(...values),
      mean: values.reduce((sum, value) => sum + value, 0) / values.length
    };
  }

  getComparison(metric) {
    const baseline = this.getScenario('baseline');
    const active = this.getScenario('active');
    const result = new Map();
    const entityRows = ['vm', 'va'].includes(metric)
      ? active.busResults
      : ['pg', 'qg'].includes(metric)
        ? active.generatorResults
        : active.branchResults;
    const idKey = ['vm', 'va'].includes(metric) ? 'busId' : ['pg', 'qg'].includes(metric) ? 'generatorId' : 'branchId';
    const baselineRows = new Map((['vm', 'va'].includes(metric) ? baseline.busResults : ['pg', 'qg'].includes(metric) ? baseline.generatorResults : baseline.branchResults).map((row) => [row[idKey], row]));
    (entityRows || []).forEach((row) => {
      const base = baselineRows.get(row[idKey]);
      const a = Number(row[metric]);
      const b = Number(base?.[metric]);
      result.set(row[idKey], Number.isFinite(a) && Number.isFinite(b) ? a - b : null);
    });
    return result;
  }

  getViolations(key = 'active') {
    const scenario = this.getScenario(key);
    return {
      voltage: (scenario.busResults || []).filter((row) => row.violation === true),
      loading: (scenario.branchResults || []).filter((row) => Number(row.loadingRatio) > 1)
    };
  }
}
