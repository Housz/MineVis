import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { BuildingHeatingDemandProjectionContract } from './contract.js';
import { materializeBuildingHeatingDemandProjection } from './materializer.js';
import { BuildingHeatingDemandProjectionDataset } from './runtime.js';
import { BuildingHeatingDemandProjectionDatasetValidators } from './validators.js';

export const BuildingHeatingDemandProjectionDatasetDefinition = defineBuiltInDataset({
  id: 'building-heating-demand-projection',
  datasetType: 'BuildingHeatingDemandProjectionDataset',
  semanticClass: 'BuildingHeatingDemandProjection',
  taxonomyId: 'urban-energy',
  DatasetClass: BuildingHeatingDemandProjectionDataset,
  materializerId: 'BuildingHeatingDemandProjection',
  materialize: materializeBuildingHeatingDemandProjection,
  contract: BuildingHeatingDemandProjectionContract,
  templateBindings: {
    registry: { kind: 'Registry', semanticRole: 'buildingHeatingProjectionIdentity' },
    state: { kind: 'State', semanticRole: 'buildingHeatingProjectionState' },
    relation: { kind: 'Relation', semanticRole: 'buildingHeatingProjectionRelation' }
  },
  validators: BuildingHeatingDemandProjectionDatasetValidators
});
