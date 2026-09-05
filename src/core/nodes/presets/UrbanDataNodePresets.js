import { defaultRoleMapping, semanticizeDataNode } from '../DataNodeRuntime.js';
import { registerDataNodeDefinitions } from '../DataNodePresetRegistry.js';

const BASE = '/data/urban/';
const outputPort = (name, type) => [{ id: 'dataset', name, direction: 'out', type }];

function definition({ typeId, label, datasetType, contractId, datasetId, sources, keywords }) {
  return {
    typeId,
    label,
    kind: 'data',
    category: 'Data',
    libraryCategory: datasetId === 'urban-building' ? 'Urban Built Environment' : 'Urban Energy',
    color: '#1f7ad6',
    discovery: { taskFamilies: ['UBE'], keywords },
    ports: outputPort(label, datasetType),
    defaultParams: {
      datasetType: contractId.replace(/Contract$/, ''),
      contractId,
      metadata: { domain: 'urban-building-energy', scope: 'Kalasatama, Helsinki' },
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
    typeId: 'UrbanBuildingDataNode',
    label: 'Urban Building',
    datasetType: 'UrbanBuildingDataset',
    datasetId: 'urban-building',
    contractId: 'UrbanBuildingContract',
    keywords: ['urban', 'building', 'citygml', 'geometry', 'registry', 'kalasatama'],
    sources: {
      registry: {
        label: 'Building Registry',
        template: 'Registry',
        path: `${BASE}urban_buildings_registry.csv`,
        adaptor: 'CSVTableAdaptor',
        acceptedFormats: ['csv'],
        required: true
      },
      geometry: {
        label: 'Building Geometry',
        template: 'Geometry',
        path: `${BASE}urban_buildings.glb`,
        adaptor: 'GLTFGeometryAdaptor',
        acceptedFormats: ['glb', 'gltf'],
        required: true
      },
      quality: {
        label: 'Data Quality Metadata',
        template: 'Metadata',
        path: `${BASE}urban_data_quality.json`,
        adaptor: 'JSONGraphAdaptor',
        acceptedFormats: ['json'],
        required: false
      }
    }
  }),
  definition({
    typeId: 'BuildingEnergyProfileDataNode',
    label: 'Building Energy Profile',
    datasetType: 'BuildingEnergyProfileDataset',
    datasetId: 'building-energy-profile',
    contractId: 'BuildingEnergyProfileContract',
    keywords: ['urban', 'building', 'energy', 'profile', 'heating-method', 'energy-source', 'efficiency'],
    sources: {
      profiles: {
        label: 'Building Energy Profiles',
        template: 'Field / Relation',
        path: `${BASE}building_energy_profiles.csv`,
        adaptor: 'CSVTableAdaptor',
        acceptedFormats: ['csv'],
        required: true
      },
      quality: {
        label: 'Data Quality Metadata',
        template: 'Metadata',
        path: `${BASE}urban_data_quality.json`,
        adaptor: 'JSONGraphAdaptor',
        acceptedFormats: ['json'],
        required: false
      }
    }
  }),
  definition({
    typeId: 'MeasuredBuildingConsumptionDataNode',
    label: 'Measured Building Consumption',
    datasetType: 'MeasuredBuildingConsumptionDataset',
    datasetId: 'measured-building-consumption',
    contractId: 'MeasuredBuildingConsumptionContract',
    keywords: ['urban', 'building', 'consumption', 'heka', 'heating', 'electricity', 'water', 'time-series'],
    sources: {
      consumption: {
        label: 'Measured Consumption',
        template: 'State / Relation',
        path: `${BASE}measured_building_consumption.csv`,
        adaptor: 'CSVTableAdaptor',
        acceptedFormats: ['csv'],
        required: true
      },
      quality: {
        label: 'Data Quality Metadata',
        template: 'Metadata',
        path: `${BASE}urban_data_quality.json`,
        adaptor: 'JSONGraphAdaptor',
        acceptedFormats: ['json'],
        required: false
      }
    }
  }),
  definition({
    typeId: 'BuildingHeatingDemandProjectionDataNode',
    label: 'Building Heating Demand Projection',
    datasetType: 'BuildingHeatingDemandProjectionDataset',
    datasetId: 'building-heating-demand-projection',
    contractId: 'BuildingHeatingDemandProjectionContract',
    keywords: ['urban', 'building', 'heating', 'demand', 'projection', 'future', 'temporal'],
    sources: {
      projection: {
        label: 'Heating Demand Projection',
        template: 'State / Relation',
        path: `${BASE}building_heating_projection.csv`,
        adaptor: 'CSVTableAdaptor',
        acceptedFormats: ['csv'],
        required: true
      },
      quality: {
        label: 'Data Quality Metadata',
        template: 'Metadata',
        path: `${BASE}urban_data_quality.json`,
        adaptor: 'JSONGraphAdaptor',
        acceptedFormats: ['json'],
        required: false
      }
    }
  })
];

export const UrbanDataNodeDefinitions = registerDataNodeDefinitions(definitions);
