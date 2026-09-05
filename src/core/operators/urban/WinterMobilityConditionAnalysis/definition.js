import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { WinterMobilityConditionAnalysisRuntime } from './runtime.js';

export const WinterMobilityConditionAnalysisDefinition = defineOperator({
  RuntimeClass: WinterMobilityConditionAnalysisRuntime,
  typeId: 'WinterMobilityConditionAnalysisOperator',
  label: 'Winter Mobility Condition Analysis',
  libraryCategory: 'Simulation',
  taxonomy: {
    primaryClass: 'Simulation',
    taskFamilies: ['UMOB', 'UCLIM'],
    keywords: ['winter', 'mobility', 'condition', 'climate-association', 'road', 'dataset-closure']
  },
  inputRequirements: {
    network: { class: 'UrbanMobilityNetwork', requiredTemplates: ['Graph', 'Geometry', 'Registry', 'Relation'] },
    projection: { class: 'UrbanClimateProjection', requiredTemplates: ['Geometry', 'Field', 'State'] }
  },
  ports: [
    { id: 'network', name: 'Urban Mobility Network', direction: 'in', type: 'UrbanMobilityNetworkDataset' },
    { id: 'projection', name: 'Urban Climate Projection', direction: 'in', type: 'UrbanClimateProjectionDataset' },
    { id: 'conditionState', name: 'Network Condition State', direction: 'out', type: 'NetworkConditionStateDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    modelCase: 'H107',
    conditionMetric: 'difficultPedestrianConditionsHours',
    aggregation: 'mean',
    opacity: 0.95
  },
  paramSchema: [
    { key: 'modelCase', label: 'Model case', type: 'text' },
    { key: 'conditionMetric', label: 'Condition metric', type: 'select', options: ['difficultPedestrianConditionsHours', 'difficultVehicleTrafficHours'] },
    { key: 'aggregation', label: 'Aggregation', type: 'select', options: ['mean', 'maximum'] }
  ]
});
