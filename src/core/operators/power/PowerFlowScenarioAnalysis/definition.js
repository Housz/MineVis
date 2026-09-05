import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { PowerFlowScenarioAnalysisRuntime } from './runtime.js';

export const PowerFlowScenarioAnalysisDefinition = defineOperator({
  RuntimeClass: PowerFlowScenarioAnalysisRuntime,
  typeId: 'PowerFlowScenarioAnalysisOperator',
  label: 'Power Flow Scenario Analysis',
  libraryCategory: 'Simulation',
  taxonomy: {
    primaryClass: 'Simulation',
    taskFamilies: ['PGRID'],
    keywords: ['power-flow', 'matpower', 'simulation', 'scenario', 'load-scale', 'branch-outage', 'dataset-closure']
  },
  inputRequirements: {
    network: { class: 'PowerNetwork', requiredTemplates: ['Graph', 'Registry'] },
    operatingState: { class: 'PowerOperatingState', requiredTemplates: ['State'] }
  },
  ports: [
    { id: 'network', name: 'Power Network', direction: 'in', type: 'PowerNetworkDataset' },
    { id: 'operatingState', name: 'Power Operating State', direction: 'in', type: 'PowerOperatingStateDataset' },
    { id: 'powerFlowState', name: 'Power Flow State', direction: 'out', type: 'PowerFlowStateDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    loadScale: 1,
    outageBranchId: null
  },
  paramSchema: [
    { key: 'loadScale', label: 'Load scale', type: 'number' },
    { key: 'outageBranchId', label: 'Branch outage', type: 'text' }
  ]
});
