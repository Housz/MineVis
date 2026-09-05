import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { UrbanMicroclimateSimulationContract } from './contract.js';
import { materializeUrbanMicroclimateSimulation } from './materializer.js';
import { UrbanMicroclimateSimulationDataset } from './runtime.js';
import { UrbanMicroclimateSimulationDatasetValidators } from './validators.js';

export const UrbanMicroclimateSimulationDatasetDefinition = defineBuiltInDataset({
  id: 'urban-microclimate-simulation',
  datasetType: 'UrbanMicroclimateSimulationDataset',
  semanticClass: 'UrbanMicroclimateSimulation',
  taxonomyId: 'urban-climate',
  DatasetClass: UrbanMicroclimateSimulationDataset,
  materializerId: 'UrbanMicroclimateSimulation',
  materialize: materializeUrbanMicroclimateSimulation,
  contract: UrbanMicroclimateSimulationContract,
  templateBindings: {
    geometry: { kind: 'Geometry', semanticRole: 'urbanMicroclimateSpatialSupport' },
    field: { kind: 'Field', semanticRole: 'urbanMicroclimateField' },
    state: { kind: 'State', semanticRole: 'urbanMicroclimateSimulationState' }
  },
  validators: UrbanMicroclimateSimulationDatasetValidators
});
