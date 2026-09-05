import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { BuildingEnergyMappingRuntime } from './runtime.js';

export const BuildingEnergyMappingDefinition = defineOperator({
  RuntimeClass: BuildingEnergyMappingRuntime,
  typeId: 'BuildingEnergyMappingOperator',
  label: 'Building Energy Mapping',
  libraryCategory: 'Spatial',
  taxonomy: {
    primaryClass: 'Spatial',
    taskFamilies: ['UBE'],
    keywords: ['urban', 'building', 'energy', 'mapping', 'spatial-distribution', 'coverage']
  },
  inputRequirements: {
    building: { class: 'UrbanBuilding', requiredTemplates: ['Registry', 'Geometry'] },
    energyProfile: { class: 'BuildingEnergyProfile', requiredTemplates: ['Registry', 'Field', 'Relation'] }
  },
  ports: [
    { id: 'building', name: 'Urban Building', direction: 'in', type: 'UrbanBuildingDataset' },
    { id: 'energyProfile', name: 'Building Energy Profile', direction: 'in', type: 'BuildingEnergyProfileDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    activeAttribute: 'energySource',
    colormap: 'viridis',
    categoryFilter: null,
    rangeFilter: null,
    showUnmatched: true,
    opacity: 0.92
  },
  paramSchema: [
    { key: 'activeAttribute', label: 'Active attribute', type: 'text' },
    { key: 'colormap', label: 'Color map', type: 'select', options: ['viridis', 'heat', 'rainbow'] },
    { key: 'showUnmatched', label: 'Show unmatched buildings', type: 'boolean' },
    { key: 'opacity', label: 'Opacity', type: 'number' }
  ],
  inlineControls: [
    { type: 'text', key: 'activeAttribute', label: 'Attribute' },
    { type: 'checkbox', key: 'showUnmatched', label: 'Unmatched' }
  ]
});
