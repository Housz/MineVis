import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { MeasuredBuildingConsumptionContract } from './contract.js';
import { materializeMeasuredBuildingConsumption } from './materializer.js';
import { MeasuredBuildingConsumptionDataset } from './runtime.js';
import { MeasuredBuildingConsumptionDatasetValidators } from './validators.js';

export const MeasuredBuildingConsumptionDatasetDefinition = defineBuiltInDataset({
  id: 'measured-building-consumption',
  datasetType: 'MeasuredBuildingConsumptionDataset',
  semanticClass: 'MeasuredBuildingConsumption',
  taxonomyId: 'urban-energy',
  DatasetClass: MeasuredBuildingConsumptionDataset,
  materializerId: 'MeasuredBuildingConsumption',
  materialize: materializeMeasuredBuildingConsumption,
  contract: MeasuredBuildingConsumptionContract,
  templateBindings: {
    registry: { kind: 'Registry', semanticRole: 'measuredConsumptionIdentity' },
    state: { kind: 'State', semanticRole: 'buildingConsumptionState' },
    relation: { kind: 'Relation', semanticRole: 'buildingConsumptionRelation' }
  },
  validators: MeasuredBuildingConsumptionDatasetValidators
});
