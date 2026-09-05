import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { BuildingConsumptionTrendAnalysisRuntime } from './runtime.js';

export const BuildingConsumptionTrendAnalysisDefinition = defineOperator({
  RuntimeClass: BuildingConsumptionTrendAnalysisRuntime,
  typeId: 'BuildingConsumptionTrendAnalysisOperator',
  label: 'Building Consumption Trend Analysis',
  libraryCategory: 'Temporal',
  taxonomy: {
    primaryClass: 'Temporal',
    taskFamilies: ['UBE'],
    keywords: ['urban', 'building', 'consumption', 'trend', 'heka', 'heating', 'electricity', 'water']
  },
  inputRequirements: {
    building: { class: 'UrbanBuilding', requiredTemplates: ['Registry', 'Geometry'] },
    consumption: { class: 'MeasuredBuildingConsumption', requiredTemplates: ['Registry', 'State', 'Relation'] }
  },
  ports: [
    { id: 'building', name: 'Urban Building', direction: 'in', type: 'UrbanBuildingDataset' },
    { id: 'consumption', name: 'Measured Building Consumption', direction: 'in', type: 'MeasuredBuildingConsumptionDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    activeMetric: 'districtHeating',
    normalization: 'absolute',
    year: 2018,
    comparisonLayout: 'auto',
    maxComparedItems: 8,
    opacity: 0.92
  },
  paramSchema: [
    { key: 'activeMetric', label: 'Metric', type: 'select', options: ['districtHeating', 'electricity', 'coldWater'] },
    { key: 'normalization', label: 'Normalization', type: 'select', options: ['absolute', 'per-area'] },
    { key: 'year', label: 'Map year', type: 'number' },
    { key: 'comparisonLayout', label: 'Comparison layout', type: 'select', options: ['auto', 'superimposed', 'small-multiples'] },
    { key: 'opacity', label: 'Opacity', type: 'number' }
  ],
  inlineControls: [
    { type: 'select', key: 'activeMetric', label: 'Metric', options: ['districtHeating', 'electricity', 'coldWater'] },
    { type: 'number', key: 'year', label: 'Year' }
  ]
});
