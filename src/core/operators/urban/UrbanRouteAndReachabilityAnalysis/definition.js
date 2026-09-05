import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { UrbanRouteAndReachabilityAnalysisRuntime } from './runtime.js';

export const UrbanRouteAndReachabilityAnalysisDefinition = defineOperator({
  RuntimeClass: UrbanRouteAndReachabilityAnalysisRuntime,
  typeId: 'UrbanRouteAndReachabilityAnalysisOperator',
  label: 'Urban Route and Reachability Analysis',
  libraryCategory: 'Topological',
  taxonomy: {
    primaryClass: 'Topological',
    taskFamilies: ['UMOB', 'UCLIM'],
    keywords: ['urban', 'route', 'reachability', 'network', 'walking', 'cycling', 'vehicle', 'climate-aware']
  },
  inputRequirements: {
    network: { class: 'UrbanMobilityNetwork', requiredTemplates: ['Graph', 'Geometry', 'Registry', 'Relation'] },
    conditionState: { class: 'NetworkConditionState', requiredTemplates: ['State', 'Field', 'Relation'], optional: true }
  },
  ports: [
    { id: 'network', name: 'Urban Mobility Network', direction: 'in', type: 'UrbanMobilityNetworkDataset' },
    { id: 'conditionState', name: 'Network Condition State', direction: 'in', type: 'NetworkConditionStateDataset', optional: true },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    mobilityMode: 'walking',
    reachabilityBudget: 1500,
    conditionWeight: 2,
    pickMode: 'start',
    opacity: 0.88
  },
  paramSchema: [
    { key: 'mobilityMode', label: 'Mobility mode', type: 'select', options: ['walking', 'cycling', 'vehicle'] },
    { key: 'reachabilityBudget', label: 'Reachability budget', type: 'number' },
    { key: 'conditionWeight', label: 'Condition weight', type: 'number' }
  ]
});
