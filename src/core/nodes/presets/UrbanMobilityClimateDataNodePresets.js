import { defaultRoleMapping, semanticizeDataNode } from '../DataNodeRuntime.js';
import { registerDataNodeDefinitions } from '../DataNodePresetRegistry.js';

const BASE = '/data/urban/';
const outputPort = (name, type) => [{ id: 'dataset', name, direction: 'out', type }];

function definition({
  typeId,
  label,
  datasetType,
  contractId,
  datasetId,
  taskFamilies,
  libraryCategory,
  metadata,
  keywords,
  sources
}) {
  return {
    typeId,
    label,
    kind: 'data',
    category: 'Data',
    libraryCategory,
    color: '#1f7ad6',
    discovery: { taskFamilies, keywords },
    ports: outputPort(label, datasetType),
    defaultParams: {
      datasetType: contractId.replace(/Contract$/, ''),
      contractId,
      metadata,
      sources,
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
    typeId: 'UrbanMobilityNetworkDataNode',
    label: 'Urban Mobility Network',
    datasetType: 'UrbanMobilityNetworkDataset',
    datasetId: 'urban-mobility-network',
    contractId: 'UrbanMobilityNetworkContract',
    taskFamilies: ['UMOB'],
    libraryCategory: 'Urban Mobility',
    metadata: { domain: 'urban-mobility', scope: 'Helsinki, Finland' },
    keywords: ['urban', 'mobility', 'road-network', 'walking', 'cycling', 'vehicle', 'topology', 'routing'],
    sources: {
      network: {
        label: 'Mobility Runtime Bundle',
        template: 'Graph / Geometry',
        path: `${BASE}mobility/urban_mobility_manifest.json`,
        adaptor: 'UrbanMobilityBundleAdaptor',
        bundleType: 'urban-mobility-network',
        acceptedFormats: ['json'],
        required: true
      },
      registry: {
        label: 'Road Entity Registry',
        template: 'Registry / Relation',
        path: `${BASE}mobility/urban_mobility_registry.csv`,
        adaptor: 'CSVTableAdaptor',
        acceptedFormats: ['csv'],
        required: true
      },
      quality: {
        label: 'Mobility Data Quality',
        template: 'Metadata',
        path: `${BASE}mobility/urban_mobility_quality.json`,
        adaptor: 'JSONGraphAdaptor',
        acceptedFormats: ['json'],
        required: false
      }
    }
  }),
  definition({
    typeId: 'UrbanClimateProjectionDataNode',
    label: 'Urban Climate Projection',
    datasetType: 'UrbanClimateProjectionDataset',
    datasetId: 'urban-climate-projection',
    contractId: 'UrbanClimateProjectionContract',
    taskFamilies: ['UCLIM', 'UMOB'],
    libraryCategory: 'Urban Climate',
    metadata: { domain: 'urban-climate', scope: 'Helsinki metropolitan region' },
    keywords: ['urban', 'climate', 'urclim', 'projection', 'temperature', 'utci', 'winter-condition', 'simulation'],
    sources: {
      projection: {
        label: 'URCLIM Runtime Bundle',
        template: 'Geometry / Field / State',
        path: `${BASE}climate/urban_climate_projection_manifest.json`,
        adaptor: 'UrbanClimateProjectionBundleAdaptor',
        bundleType: 'urban-climate-projection',
        acceptedFormats: ['json'],
        required: true
      },
      quality: {
        label: 'Climate Data Quality',
        template: 'Metadata',
        path: `${BASE}climate/urban_climate_quality.json`,
        adaptor: 'JSONGraphAdaptor',
        acceptedFormats: ['json'],
        required: false
      }
    }
  }),
  definition({
    typeId: 'UrbanMicroclimateSimulationDataNode',
    label: 'Urban Microclimate Simulation',
    datasetType: 'UrbanMicroclimateSimulationDataset',
    datasetId: 'urban-microclimate-simulation',
    contractId: 'UrbanMicroclimateSimulationContract',
    taskFamilies: ['UCLIM'],
    libraryCategory: 'Urban Climate',
    metadata: { domain: 'urban-climate', scope: 'Punavuori, Helsinki' },
    keywords: ['urban', 'microclimate', 'simulation', 'surface', 'tetrahedral', 'wind', 'utci', 'humidity'],
    sources: {
      simulation: {
        label: 'Microclimate Runtime Bundle',
        template: 'Geometry / Field / State',
        path: `${BASE}microclimate/urban_microclimate_manifest.json`,
        adaptor: 'UrbanMicroclimateBundleAdaptor',
        bundleType: 'urban-microclimate-simulation',
        acceptedFormats: ['json'],
        required: true
      },
      quality: {
        label: 'Microclimate Data Quality',
        template: 'Metadata',
        path: `${BASE}microclimate/urban_microclimate_quality.json`,
        adaptor: 'JSONGraphAdaptor',
        acceptedFormats: ['json'],
        required: false
      }
    }
  })
];

export const UrbanMobilityClimateDataNodeDefinitions = registerDataNodeDefinitions(definitions);
