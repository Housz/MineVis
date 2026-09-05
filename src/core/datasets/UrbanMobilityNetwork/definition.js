import { defineBuiltInDataset } from '../shared/DatasetDefinitionFactory.js';
import { UrbanMobilityNetworkContract } from './contract.js';
import { materializeUrbanMobilityNetwork } from './materializer.js';
import { UrbanMobilityNetworkDataset } from './runtime.js';
import { UrbanMobilityNetworkDatasetValidators } from './validators.js';

export const UrbanMobilityNetworkDatasetDefinition = defineBuiltInDataset({
  id: 'urban-mobility-network',
  datasetType: 'UrbanMobilityNetworkDataset',
  semanticClass: 'UrbanMobilityNetwork',
  taxonomyId: 'urban-mobility',
  DatasetClass: UrbanMobilityNetworkDataset,
  materializerId: 'UrbanMobilityNetwork',
  materialize: materializeUrbanMobilityNetwork,
  contract: UrbanMobilityNetworkContract,
  templateBindings: {
    graph: { kind: 'Graph', semanticRole: 'urbanMobilityTopology' },
    geometry: { kind: 'Geometry', semanticRole: 'urbanMobilitySpatialSupport' },
    registry: { kind: 'Registry', semanticRole: 'urbanMobilityIdentity' },
    relation: { kind: 'Relation', semanticRole: 'urbanMobilitySourceRelation' }
  },
  validators: UrbanMobilityNetworkDatasetValidators
});
