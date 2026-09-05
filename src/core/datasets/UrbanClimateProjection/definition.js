import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { UrbanClimateProjectionContract } from './contract.js';
import { materializeUrbanClimateProjection } from './materializer.js';
import { UrbanClimateProjectionDataset } from './runtime.js';
import { UrbanClimateProjectionDatasetValidators } from './validators.js';

export const UrbanClimateProjectionDatasetDefinition = defineBuiltInDataset({
  id: 'urban-climate-projection',
  datasetType: 'UrbanClimateProjectionDataset',
  semanticClass: 'UrbanClimateProjection',
  taxonomyId: 'urban-climate',
  DatasetClass: UrbanClimateProjectionDataset,
  materializerId: 'UrbanClimateProjection',
  materialize: materializeUrbanClimateProjection,
  contract: UrbanClimateProjectionContract,
  templateBindings: {
    geometry: { kind: 'Geometry', semanticRole: 'urbanClimateSpatialSupport' },
    field: { kind: 'Field', semanticRole: 'urbanClimateField' },
    state: { kind: 'State', semanticRole: 'urbanClimateModelState' }
  },
  validators: UrbanClimateProjectionDatasetValidators
});
