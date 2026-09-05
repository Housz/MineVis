import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { NetworkConditionStateContract } from './contract.js';
import { NetworkConditionStateDataset } from './runtime.js';
import { NetworkConditionStateDatasetValidators } from './validators.js';

export const NetworkConditionStateDatasetDefinition = defineBuiltInDataset({
  id: 'network-condition-state',
  datasetType: 'NetworkConditionStateDataset',
  semanticClass: 'NetworkConditionState',
  taxonomyId: 'urban-mobility',
  DatasetClass: NetworkConditionStateDataset,
  materializerId: 'NetworkConditionState',
  materialize: null,
  contract: NetworkConditionStateContract,
  templateBindings: {
    state: { kind: 'State', semanticRole: 'networkConditionState' },
    field: { kind: 'Field', semanticRole: 'networkConditionField' },
    relation: { kind: 'Relation', semanticRole: 'networkConditionRelation' }
  },
  validators: NetworkConditionStateDatasetValidators
});
