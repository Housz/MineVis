import { RegistryTemplate, RelationTemplate, StateTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { makeValidationReport, normalizedBuildingId, rowsFrom } from '../shared/UrbanDatasetUtils.js';
import { MeasuredBuildingConsumptionDataset } from './runtime.js';

export function materializeMeasuredBuildingConsumption({ contract, adaptorResults, roleMapping, sources }) {
  const consumptionSource = adaptorResults.consumption || {};
  const qualitySource = adaptorResults.quality || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const rows = rowsFrom(consumptionSource).map((row) => ({
    ...row,
    buildingId: normalizedBuildingId(row),
    year: Number(row.year)
  }));
  const quality = qualitySource.raw || qualitySource.data || {};
  const buildingIds = [...new Set(rows.map((row) => row.buildingId).filter(Boolean))];
  const relations = buildingIds.map((buildingId) => ({
    sourceId: buildingId,
    targetId: buildingId,
    relationType: 'consumption-of-building'
  }));
  const templates = {
    registry: new RegistryTemplate({
      id: 'registry',
      label: 'Measured-consumption building registry',
      role: 'measuredConsumptionIdentity',
      data: { entities: buildingIds.map((buildingId) => ({ buildingId })) },
      roleMapping: fieldRoleMapping(mapping, ['buildingId']),
      metadata: { keyRole: 'buildingId' }
    }),
    state: new StateTemplate({
      id: 'state',
      label: 'Annual measured building consumption',
      role: 'buildingConsumptionState',
      data: { rows },
      roleMapping: fieldRoleMapping(mapping, [
        'buildingId', 'year', 'districtHeating', 'electricity', 'coldWater', 'qualityStatus'
      ]),
      metadata: { subjectRole: 'buildingId', timeRole: 'year', valueRole: 'consumption' }
    }),
    relation: new RelationTemplate({
      id: 'relation',
      label: 'Measured consumption to building relation',
      role: 'buildingConsumptionRelation',
      data: { rows: relations, source: 'MeasuredBuildingConsumption', target: 'UrbanBuilding' },
      roleMapping: fieldRoleMapping(mapping, ['buildingId']),
      metadata: { relation: 'consumption-of-building' }
    })
  };
  const errors = [];
  if (!rows.length) errors.push('Measured Building Consumption is empty.');
  if (rows.some((row) => !row.buildingId || !Number.isFinite(row.year))) {
    errors.push('Measured Building Consumption has an invalid building ID or year.');
  }
  return new MeasuredBuildingConsumptionDataset({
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
        years: [...new Set(rows.map((row) => row.year))].sort()
      }
    }),
    source: { consumptionPath: sources.consumption?.path, qualityPath: sources.quality?.path },
    adaptorResults
  });
}
