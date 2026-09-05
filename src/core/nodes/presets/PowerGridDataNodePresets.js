import { defaultRoleMapping, semanticizeDataNode } from '../DataNodeRuntime.js';
import { registerDataNodeDefinitions } from '../DataNodePresetRegistry.js';

const MANIFEST = '/data/powergrid/case30/manifest.json';

function definition({ typeId, label, datasetType, contractId, datasetId, keywords }) {
  return {
    typeId,
    label,
    kind: 'data',
    category: 'Data',
    libraryCategory: 'Power Systems',
    color: '#22a06b',
    discovery: { taskFamilies: ['PGRID'], keywords },
    ports: [{ id: 'dataset', name: label, direction: 'out', type: datasetType }],
    defaultParams: {
      datasetType: contractId.replace(/Contract$/, ''),
      contractId,
      metadata: {
        domain: 'power-systems',
        sourceCase: 'MATPOWER case30',
        datasetId
      },
      sources: {
        case: {
          label: 'MATPOWER Case Bundle',
          template: datasetType === 'PowerNetworkDataset' ? 'Graph / Registry' : 'State',
          path: MANIFEST,
          adaptor: 'MATPOWERCaseBundleAdaptor',
          bundleType: 'matpower-case',
          acceptedFormats: ['json'],
          required: true
        }
      },
      roleMapping: defaultRoleMapping(contractId)
    },
    inlineControls: [{ type: 'sources', label: 'Sources' }],
    createRuntime() {
      return {
        async execute(registry, nodeModel) {
          const result = await semanticizeDataNode(nodeModel);
          return { dataset: result.dataset };
        }
      };
    }
  };
}

const definitions = [
  definition({
    typeId: 'PowerNetworkDataNode',
    label: 'Power Network',
    datasetType: 'PowerNetworkDataset',
    datasetId: 'power-network',
    contractId: 'PowerNetworkContract',
    keywords: ['power', 'grid', 'network', 'bus', 'branch', 'generator', 'topology', 'matpower']
  }),
  definition({
    typeId: 'PowerOperatingStateDataNode',
    label: 'Power Operating State',
    datasetType: 'PowerOperatingStateDataset',
    datasetId: 'power-operating-state',
    contractId: 'PowerOperatingStateContract',
    keywords: ['power', 'operating-state', 'load', 'demand', 'dispatch', 'generator', 'branch-status', 'matpower']
  })
];

export const PowerGridDataNodeDefinitions = registerDataNodeDefinitions(definitions);
