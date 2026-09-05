import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { HeatingDemandProjectionAnalysisRuntime } from './runtime.js';

export const HeatingDemandProjectionAnalysisDefinition = defineOperator({
  RuntimeClass: HeatingDemandProjectionAnalysisRuntime,
  typeId: 'HeatingDemandProjectionAnalysisOperator',
  label: 'Heating Demand Projection Analysis',
  libraryCategory: 'Temporal',
  taxonomy: {
    primaryClass: 'Temporal',
    taskFamilies: ['UBE'],
    keywords: ['urban', 'building', 'heating', 'demand', 'projection', 'future', 'annual', 'monthly']
  },
  inputRequirements: {
    building: { class: 'UrbanBuilding', requiredTemplates: ['Registry', 'Geometry'] },
    projection: { class: 'BuildingHeatingDemandProjection', requiredTemplates: ['Registry', 'State', 'Relation'] }
  },
  ports: [
    { id: 'building', name: 'Urban Building', direction: 'in', type: 'UrbanBuildingDataset' },
    { id: 'projection', name: 'Building Heating Demand Projection', direction: 'in', type: 'BuildingHeatingDemandProjectionDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    year: 2050,
    displayMode: 'annual',
    month: 'january',
    demandMetric: 'absolute',
    colormap: 'heat',
    comparisonLayout: 'auto',
    maxComparedItems: 8,
    opacity: 0.92
  },
  paramSchema: [
    { key: 'year', label: 'Year', type: 'number' },
    { key: 'displayMode', label: 'Map mode', type: 'select', options: ['annual', 'monthly'] },
    { key: 'month', label: 'Month', type: 'text' },
    { key: 'demandMetric', label: 'Metric', type: 'select', options: ['absolute', 'per-area', 'change-from-2020'] },
    { key: 'colormap', label: 'Color map', type: 'select', options: ['heat', 'viridis', 'rainbow'] },
    { key: 'opacity', label: 'Opacity', type: 'number' }
  ],
  inlineControls: [
    { type: 'number', key: 'year', label: 'Year' },
    { type: 'select', key: 'displayMode', label: 'Mode', options: ['annual', 'monthly'] }
  ]
});
