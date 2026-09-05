import { FieldTemplate, GeometryTemplate, StateTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { makeValidationReport } from '../shared/UrbanDatasetUtils.js';
import { UrbanClimateProjectionDataset } from './runtime.js';

export function materializeUrbanClimateProjection({ contract, adaptorResults, roleMapping, sources }) {
  const bundle = adaptorResults.projection?.raw || {};
  const manifest = bundle.manifest || {};
  const quality = adaptorResults.quality?.raw || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const modelCases = manifest.modelCases || [];
  const fields = manifest.fields || [];
  const geometry = {
    form: 'RegularGrid',
    grid: manifest.grid,
    modelPath: sources.projection?.path
  };
  const templates = {
    geometry: new GeometryTemplate({
      id: 'geometry', label: 'URCLIM regular grid', role: 'urbanClimateSpatialSupport',
      data: geometry,
      roleMapping: fieldRoleMapping(mapping, ['cellId']),
      metadata: { form: 'RegularGrid', crs: manifest.crs, origin: manifest.origin }
    }),
    field: new FieldTemplate({
      id: 'field', label: 'Urban climate projection fields', role: 'urbanClimateField',
      data: {
        form: 'ScalarField',
        support: 'URCLIM regular grid cells',
        values: bundle.values,
        descriptors: fields
      },
      roleMapping: fieldRoleMapping(mapping, ['cellId', 'variableId', 'value', 'unit']),
      metadata: { support: 'grid-cell', fieldType: 'ScalarField', valueRole: 'value' }
    }),
    state: new StateTemplate({
      id: 'state', label: 'URCLIM model cases', role: 'urbanClimateModelState',
      data: { rows: modelCases },
      roleMapping: fieldRoleMapping(mapping, ['modelCaseId', 'periodStart', 'periodEnd', 'urbanForm']),
      metadata: { subjectRole: 'modelCaseId', timeRole: 'climatePeriod', valueRole: 'modelCase' }
    })
  };
  const cellCount = Number(manifest.grid?.cellCount || manifest.grid?.cells?.length)
    || Number(manifest.grid?.width || 0) * Number(manifest.grid?.height || 0);
  const errors = [];
  if (!modelCases.length || !fields.length || !cellCount) errors.push('Urban Climate Projection bundle is incomplete.');
  if (fields.some((field) => field.count !== cellCount)) errors.push('Urban Climate Projection field count does not match the grid.');
  return new UrbanClimateProjectionDataset({
    manifest, values: bundle.values || new Float32Array(), quality, contract, templates,
    roleMapping: mapping,
    validation: makeValidationReport({
      errors,
      summary: {
        modelCaseCount: modelCases.length,
        variableCount: (manifest.variables || []).length,
        fieldCount: fields.length,
        cellCount,
        crs: manifest.crs
      }
    }),
    source: { projectionPath: sources.projection?.path, qualityPath: sources.quality?.path },
    adaptorResults
  });
}
