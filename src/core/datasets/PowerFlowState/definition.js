import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { PowerFlowStateContract } from './contract.js';
import { PowerFlowStateDataset } from './runtime.js';
import { PowerFlowStateDatasetValidators } from './validators.js';

export const PowerFlowStateDatasetDefinition = defineBuiltInDataset({
  id: 'power-flow-state',
  datasetType: 'PowerFlowStateDataset',
  semanticClass: 'PowerFlowState',
  taxonomyId: 'power-systems',
  DatasetClass: PowerFlowStateDataset,
  materializerId: 'PowerFlowState',
  materialize: null,
  contract: PowerFlowStateContract,
  templateBindings: {
    state: { kind: 'State', semanticRole: 'powerFlowState' }
  },
  validators: PowerFlowStateDatasetValidators
});
