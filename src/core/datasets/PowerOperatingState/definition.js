import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { PowerOperatingStateContract } from './contract.js';
import { materializePowerOperatingState } from './materializer.js';
import { PowerOperatingStateDataset } from './runtime.js';
import { PowerOperatingStateDatasetValidators } from './validators.js';

export const PowerOperatingStateDatasetDefinition = defineBuiltInDataset({
  id: 'power-operating-state',
  datasetType: 'PowerOperatingStateDataset',
  semanticClass: 'PowerOperatingState',
  taxonomyId: 'power-systems',
  DatasetClass: PowerOperatingStateDataset,
  materializerId: 'PowerOperatingState',
  materialize: materializePowerOperatingState,
  contract: PowerOperatingStateContract,
  templateBindings: {
    state: { kind: 'State', semanticRole: 'powerOperatingState' }
  },
  validators: PowerOperatingStateDatasetValidators
});
