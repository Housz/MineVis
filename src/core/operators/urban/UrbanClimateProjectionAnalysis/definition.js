import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { UrbanClimateProjectionAnalysisRuntime } from './runtime.js';

export const UrbanClimateProjectionAnalysisDefinition = defineOperator({
  RuntimeClass: UrbanClimateProjectionAnalysisRuntime,
  typeId: 'UrbanClimateProjectionAnalysisOperator',
  label: 'Urban Climate Projection Analysis',
  libraryCategory: 'Simulation',
  taxonomy: {
    primaryClass: 'Simulation',
    taskFamilies: ['UCLIM'],
    keywords: ['urban', 'climate', 'projection', 'urclim', 'temperature', 'utci', 'winter', 'difference']
  },
  inputRequirements: {
    projection: { class: 'UrbanClimateProjection', requiredTemplates: ['Geometry', 'Field', 'State'] }
  },
  ports: [
    { id: 'projection', name: 'Urban Climate Projection', direction: 'in', type: 'UrbanClimateProjectionDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    modelCaseA: 'H107',
    modelCaseB: 'H327',
    activeVariable: 'summerAirTemperatureC',
    comparisonMode: 'single',
    colormap: 'heat',
    opacity: 0.76
  },
  paramSchema: [
    { key: 'comparisonMode', label: 'View mode', type: 'select', options: ['single', 'difference', 'comparison'] },
    { key: 'modelCaseA', label: 'Case A', type: 'text' },
    { key: 'modelCaseB', label: 'Case B', type: 'text' },
    { key: 'activeVariable', label: 'Variable', type: 'text' }
  ]
});
