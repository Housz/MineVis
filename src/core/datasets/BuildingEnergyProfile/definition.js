import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { BuildingEnergyProfileContract } from './contract.js';
import { materializeBuildingEnergyProfile } from './materializer.js';
import { BuildingEnergyProfileDataset } from './runtime.js';
import { BuildingEnergyProfileDatasetValidators } from './validators.js';

export const BuildingEnergyProfileDatasetDefinition = defineBuiltInDataset({
  id: 'building-energy-profile',
  datasetType: 'BuildingEnergyProfileDataset',
  semanticClass: 'BuildingEnergyProfile',
  taxonomyId: 'urban-energy',
  DatasetClass: BuildingEnergyProfileDataset,
  materializerId: 'BuildingEnergyProfile',
  materialize: materializeBuildingEnergyProfile,
  contract: BuildingEnergyProfileContract,
  templateBindings: {
    registry: { kind: 'Registry', semanticRole: 'buildingEnergyProfileIdentity' },
    field: { kind: 'Field', semanticRole: 'buildingEnergyField' },
    relation: { kind: 'Relation', semanticRole: 'buildingEnergyRelation' }
  },
  validators: BuildingEnergyProfileDatasetValidators
});
