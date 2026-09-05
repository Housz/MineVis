import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const UrbanMicroclimateSimulationContract = defineSemanticContract({
  id: 'UrbanMicroclimateSimulationContract',
  class: 'UrbanMicroclimateSimulation',
  taxonomyClass: 'Urban Climate',
  label: 'Urban Microclimate Simulation',
  description: 'Model-generated surface and three-dimensional urban microclimate fields indexed by simulation timestep.',
  requiredTemplates: ['Geometry', 'Field', 'State'],
  roles: [
    role('cellId', 'Cell ID', 'Stable surface or air-cell identity.', true, 'string', 'cell_id'),
    role('timestep', 'Simulation Timestep', 'Simulation hour or state index.', true, 'number', 'timestep'),
    role('support', 'Spatial Support', 'Surface triangle or air tetrahedral support.', true, 'string', 'support'),
    role('variableId', 'Variable', 'Canonical scalar or vector field identity.', true, 'string', 'variable_id'),
    role('value', 'Field Value', 'Scalar or vector field value.', true, 'number', 'value'),
    role('unit', 'Unit', 'Canonical or source-declared unit.', true, 'string', 'unit')
  ],
  constraints: [{
    id: 'microclimate-topology-stability',
    severity: 'error',
    description: 'Every timestep must use the fixed declared topology for its support.',
    validate(dataset) {
      const counts = dataset?.manifest?.counts || {};
      return dataset?.fieldDescriptors?.every((field) => (
        field.count === (field.support === 'surface' ? counts.surfaceCellCount : counts.airCellCount)
      )) || { message: 'Microclimate field support does not match its fixed topology.', path: 'templates.field' };
    }
  }]
});
