import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { PowerNetworkContract } from './contract.js';
import { materializePowerNetwork } from './materializer.js';
import { PowerNetworkDataset } from './runtime.js';
import { PowerNetworkDatasetValidators } from './validators.js';

export const PowerNetworkDatasetDefinition = defineBuiltInDataset({
  id: 'power-network',
  datasetType: 'PowerNetworkDataset',
  semanticClass: 'PowerNetwork',
  taxonomyId: 'power-systems',
  DatasetClass: PowerNetworkDataset,
  materializerId: 'PowerNetwork',
  materialize: materializePowerNetwork,
  contract: PowerNetworkContract,
  templateBindings: {
    graph: { kind: 'Graph', semanticRole: 'powerNetworkTopology' },
    registry: { kind: 'Registry', semanticRole: 'powerNetworkIdentity' }
  },
  validators: PowerNetworkDatasetValidators
});
