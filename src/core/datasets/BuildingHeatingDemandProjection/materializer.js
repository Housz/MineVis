import { RegistryTemplate, RelationTemplate, StateTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { makeValidationReport, normalizedBuildingId, rowsFrom } from '../shared/UrbanDatasetUtils.js';
import { BuildingHeatingDemandProjectionDataset } from './runtime.js';

export function materializeBuildingHeatingDemandProjection({ contract, adaptorResults, roleMapping, sources }) {
  const projectionSource = adaptorResults.projection || {};
  const qualitySource = adaptorResults.quality || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const rows = rowsFrom(projectionSource).map((row) => ({
    ...row,
    buildingId: normalizedBuildingId(row),
    scenarioId: String(row.scenario_id ?? row.scenarioId ?? 'published-estimate'),
    year: Number(row.year)
  }));
  const quality = qualitySource.raw || qualitySource.data || {};
  const buildingIds = [...new Set(rows.map((row) => row.buildingId).filter(Boolean))];
  const relations = buildingIds.map((buildingId) => ({
    sourceId: buildingId,
    targetId: buildingId,
    relationType: 'heating-projection-of-building'
  }));
  const templates = {
    registry: new RegistryTemplate({
      id: 'registry',
      label: 'Heating projection building registry',
      role: 'buildingHeatingProjectionIdentity',
      data: { entities: buildingIds.map((buildingId) => ({ buildingId })) },
      roleMapping: fieldRoleMapping(mapping, ['buildingId', 'scenarioId']),
      metadata: { keyRole: 'buildingId' }
    }),
    state: new StateTemplate({
      id: 'state',
      label: 'Building heating-demand projection',
      role: 'buildingHeatingProjectionState',
      data: { rows },
      roleMapping: fieldRoleMapping(mapping, [
        'buildingId', 'scenarioId', 'year', 'annualHeatDhwDemand', 'monthlySpaceHeatingDemand'
      ]),
      metadata: {
        subjectRole: 'buildingId',
        timeRole: 'year',
        valueRole: 'heatingDemand',
        annualMetric: 'Heat and domestic hot water demand',
        monthlyMetric: 'Space-heating demand'
      }
    }),
    relation: new RelationTemplate({
      id: 'relation',
      label: 'Heating projection to building relation',
      role: 'buildingHeatingProjectionRelation',
      data: { rows: relations, source: 'BuildingHeatingDemandProjection', target: 'UrbanBuilding' },
      roleMapping: fieldRoleMapping(mapping, ['buildingId']),
      metadata: { relation: 'heating-projection-of-building' }
    })
  };
  const errors = [];
  if (!rows.length) errors.push('Building Heating Demand Projection is empty.');
  if (rows.some((row) => !row.buildingId || !Number.isFinite(row.year))) {
    errors.push('Building Heating Demand Projection has an invalid building ID or year.');
  }
  return new BuildingHeatingDemandProjectionDataset({
    rows,
    quality,
    contract,
    templates,
    roleMapping: mapping,
    validation: makeValidationReport({
      errors,
      summary: {
        buildingCount: buildingIds.length,
        rowCount: rows.length,
        years: [...new Set(rows.map((row) => row.year))].sort(),
        scenarioIds: [...new Set(rows.map((row) => row.scenarioId))]
      }
    }),
    source: { projectionPath: sources.projection?.path, qualityPath: sources.quality?.path },
    adaptorResults
  });
}
