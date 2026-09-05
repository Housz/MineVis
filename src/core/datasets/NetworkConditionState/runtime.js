import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';

export class NetworkConditionStateDataset extends BaseSemanticDataset {
  constructor({
    rows = [],
    revision = 0,
    provenance = {},
    contract = null,
    templates = {},
    roleMapping = {},
    validation = null,
    source = null
  } = {}) {
    super({
      type: 'NetworkConditionStateDataset',
      semanticClass: contract?.class || 'NetworkConditionState',
      taxonomyId: 'urban-mobility',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      metadata: { revision, provenance }
    });
    this.rows = Object.freeze(rows.map((row) => Object.freeze({ ...row })));
    this.revision = revision;
    this.provenance = Object.freeze({ ...provenance });
    this.byEdge = new Map(this.rows.map((row) => [row.edgeId, row]));
  }

  listRows() { return this.rows; }
  getEdgeState(edgeId) { return this.byEdge.get(String(edgeId)) || null; }
  listModelCases() { return [...new Set(this.rows.map((row) => row.modelCaseId))]; }
  listMetrics() { return [...new Set(this.rows.map((row) => row.conditionMetric))]; }
  getCoverageSummary() {
    const matched = this.rows.filter((row) => Number.isFinite(row.difficultHours));
    const coveredLength = this.rows.reduce((sum, row) => sum + (row.coverageFraction || 0), 0);
    return {
      edgeCount: this.rows.length,
      matchedEdgeCount: matched.length,
      unmatchedEdgeCount: this.rows.length - matched.length,
      meanCoverage: this.rows.length ? coveredLength / this.rows.length : 0
    };
  }
}
