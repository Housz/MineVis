import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { UrbanBuildingContract } from './contract.js';
import { materializeUrbanBuilding } from './materializer.js';
import { UrbanBuildingDataset } from './runtime.js';
import { UrbanBuildingDatasetValidators } from './validators.js';

export const UrbanBuildingDatasetDefinition = defineBuiltInDataset({
  id: 'urban-building',
  datasetType: 'UrbanBuildingDataset',
  semanticClass: 'UrbanBuilding',
  taxonomyId: 'urban-built-environment',
  DatasetClass: UrbanBuildingDataset,
  materializerId: 'UrbanBuilding',
  materialize: materializeUrbanBuilding,
  contract: UrbanBuildingContract,
  templateBindings: {
    registry: { kind: 'Registry', semanticRole: 'urbanBuildingIdentity' },
    geometry: { kind: 'Geometry', semanticRole: 'urbanBuildingSpatialSupport' }
  },
  validators: UrbanBuildingDatasetValidators
});
