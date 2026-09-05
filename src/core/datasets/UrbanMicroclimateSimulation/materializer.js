import { FieldTemplate, GeometryTemplate, StateTemplate } from '../../semantics/DataTemplates.js';
import { completeRoleMapping, fieldRoleMapping } from '../shared/MaterializerUtils.js';
import { makeValidationReport } from '../shared/UrbanDatasetUtils.js';
import { UrbanMicroclimateSimulationDataset } from './runtime.js';

export function materializeUrbanMicroclimateSimulation({ contract, adaptorResults, roleMapping, sources }) {
  const bundle = adaptorResults.simulation?.raw || {};
  const manifest = bundle.manifest || {};
  const quality = adaptorResults.quality?.raw || {};
  const mapping = completeRoleMapping(contract, adaptorResults, roleMapping);
  const timesteps = manifest.timesteps || [];
  const fields = manifest.fields || [];
  const templates = {
    geometry: new GeometryTemplate({
      id: 'geometry', label: 'Punavuori simulation meshes', role: 'urbanMicroclimateSpatialSupport',
      data: {
        form: 'Volume',
        modelPath: sources.simulation?.path,
        surfaces: [{ id: 'surface', cellCount: manifest.counts?.surfaceCellCount }],
        volume: { id: 'air', cellCount: manifest.counts?.airCellCount, cellType: 'tetrahedron' }
      },
      roleMapping: fieldRoleMapping(mapping, ['cellId', 'support']),
      metadata: { form: 'Volume', crs: manifest.crs, origin: manifest.origin }
    }),
    field: new FieldTemplate({
      id: 'field', label: 'Microclimate scalar and vector fields', role: 'urbanMicroclimateField',
      data: { support: 'surface triangles and air tetrahedra', values: fields, descriptors: fields },
      roleMapping: fieldRoleMapping(mapping, ['cellId', 'support', 'variableId', 'value', 'unit']),
      metadata: { support: 'surface / air', fieldType: 'ScalarField / VectorField', valueRole: 'value' }
    }),
    state: new StateTemplate({
      id: 'state', label: 'Microclimate simulation timesteps', role: 'urbanMicroclimateSimulationState',
      data: { rows: timesteps.map((timestep) => ({ timestep, simulationDate: manifest.simulationDate })) },
      roleMapping: fieldRoleMapping(mapping, ['timestep']),
      metadata: { subjectRole: 'simulation', timeRole: 'timestep', valueRole: 'field-state' }
    })
  };
  const errors = [];
  const warnings = [...(manifest.warnings || [])];
  if (timesteps.length !== 23) warnings.push(`Expected 23 microclimate timesteps, received ${timesteps.length}.`);
  if (!manifest.counts?.surfaceCellCount || !manifest.counts?.airCellCount) {
    errors.push('Urban Microclimate Simulation geometry is incomplete.');
  }
  if (!fields.length) errors.push('Urban Microclimate Simulation fields are missing.');
  return new UrbanMicroclimateSimulationDataset({
    manifest, manifestPath: bundle.manifestPath || sources.simulation?.path,
    quality, contract, templates, roleMapping: mapping,
    validation: makeValidationReport({
      errors, warnings,
      summary: {
        timestepCount: timesteps.length,
        variableCount: (manifest.variables || []).length,
        surfaceCellCount: manifest.counts?.surfaceCellCount,
        airCellCount: manifest.counts?.airCellCount,
        simulationDate: manifest.simulationDate
      }
    }),
    source: { simulationPath: sources.simulation?.path, qualityPath: sources.quality?.path },
    adaptorResults
  });
}
