import { FieldTemplate, RelationTemplate, StateTemplate } from '../../semantics/DataTemplates.js';
import { NetworkConditionStateContract } from './contract.js';
import { NetworkConditionStateDataset } from './runtime.js';

function nullableNumber(value) {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function createNetworkConditionStateDataset(rows, {
  revision = 0,
  provenance = {},
  networkEdgeIds = null
} = {}) {
  const known = networkEdgeIds ? new Set(networkEdgeIds.map(String)) : null;
  const errors = [];
  const warnings = [];
  let unmatchedCount = 0;
  const normalized = (rows || []).map((row) => ({
    ...row,
    edgeId: String(row.edgeId || ''),
    modelCaseId: String(row.modelCaseId || ''),
    difficultHours: nullableNumber(row.difficultHours),
    conditionScore: nullableNumber(row.conditionScore),
    coverageFraction: Number.isFinite(Number(row.coverageFraction)) ? Number(row.coverageFraction) : 0,
    sampleCount: Number(row.sampleCount || 0)
  }));
  if (!normalized.length) errors.push('Network Condition State has no rows.');
  normalized.forEach((row, index) => {
    if (!row.edgeId) errors.push(`Network condition row ${index + 1} has no edge ID.`);
    if (known && !known.has(row.edgeId)) errors.push(`Network condition row ${index + 1} references unknown edge ${row.edgeId}.`);
    if (row.coverageFraction < 0 || row.coverageFraction > 1) {
      errors.push(`Network condition row ${index + 1} has invalid coverage.`);
    }
    if (row.difficultHours == null) unmatchedCount += 1;
  });
  if (unmatchedCount) {
    warnings.push(`${unmatchedCount} network edges have no climate support; values remain missing.`);
  }
  const templates = {
    state: new StateTemplate({
      id: 'state', label: 'Network condition states', role: 'networkConditionState',
      data: { rows: normalized },
      roleMapping: {
        subject: 'edgeId', time: 'modelCaseId', value: 'conditionScore'
      },
      metadata: { subjectRole: 'edgeId', timeRole: 'modelCaseId', valueRole: 'conditionScore' }
    }),
    field: new FieldTemplate({
      id: 'field', label: 'Network-supported condition field', role: 'networkConditionField',
      data: { form: 'ScalarField', support: 'UrbanMobilityNetwork.graph.edgeId', values: normalized },
      roleMapping: { support: 'edgeId', value: 'conditionScore' },
      metadata: { support: 'network-edge', fieldType: 'ScalarField', valueRole: 'conditionScore' }
    }),
    relation: new RelationTemplate({
      id: 'relation', label: 'Condition to network relation', role: 'networkConditionRelation',
      data: {
        source: 'NetworkConditionState.row',
        target: 'UrbanMobilityNetwork.edgeId',
        rows: normalized.map((row) => ({
          sourceId: `${row.modelCaseId}:${row.conditionMetric}:${row.edgeId}`,
          targetId: row.edgeId,
          relationType: 'condition-of-network-edge'
        }))
      },
      roleMapping: { source: 'sourceId', target: 'targetId' },
      metadata: { relation: 'condition-of-network-edge' }
    })
  };
  return new NetworkConditionStateDataset({
    rows: normalized,
    revision,
    provenance,
    contract: NetworkConditionStateContract,
    templates,
    roleMapping: {
      edgeId: 'edgeId',
      modelCaseId: 'modelCaseId',
      periodStart: 'periodStart',
      periodEnd: 'periodEnd',
      conditionMetric: 'conditionMetric',
      difficultHours: 'difficultHours',
      conditionScore: 'conditionScore',
      conditionClass: 'conditionClass',
      coverageFraction: 'coverageFraction',
      provenance: 'provenance'
    },
    validation: {
      valid: errors.length === 0,
      errors: [...new Set(errors)],
      warnings: [...new Set(warnings)].slice(0, 100),
      diagnostics: [
        ...errors.map((message) => ({ severity: 'error', code: 'network-condition-invalid', message })),
        ...warnings.slice(0, 100).map((message) => ({ severity: 'warning', code: 'network-condition-unmatched', message }))
      ],
      summary: {
        rowCount: normalized.length,
        matchedCount: normalized.filter((row) => row.difficultHours != null).length,
        modelCases: [...new Set(normalized.map((row) => row.modelCaseId))],
        metrics: [...new Set(normalized.map((row) => row.conditionMetric))]
      }
    }
  });
}
