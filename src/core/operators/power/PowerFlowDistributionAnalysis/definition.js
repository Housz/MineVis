import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { PowerFlowDistributionAnalysisRuntime } from './runtime.js';

export const PowerFlowDistributionAnalysisDefinition = defineOperator({
  RuntimeClass: PowerFlowDistributionAnalysisRuntime,
  typeId: 'PowerFlowDistributionAnalysisOperator',
  label: 'Power Flow Distribution Analysis',
  libraryCategory: 'Topological',
  taxonomy: {
    primaryClass: 'Topological',
    taskFamilies: ['PGRID'],
    keywords: ['power-flow', 'voltage', 'angle', 'active-power', 'reactive-power', 'branch-loading', 'violation', 'comparison']
  },
  inputRequirements: {
    network: { class: 'PowerNetwork', requiredTemplates: ['Graph', 'Registry'] },
    flowState: { class: 'PowerFlowState', requiredTemplates: ['State'] }
  },
  ports: [
    { id: 'network', name: 'Power Network', direction: 'in', type: 'PowerNetworkDataset' },
    { id: 'flowState', name: 'Power Flow State', direction: 'in', type: 'PowerFlowStateDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    metric: 'loadingRatio',
    comparisonMode: 'active',
    showLabels: true
  },
  paramSchema: [
    { key: 'metric', label: 'Metric', type: 'select', options: ['topology', 'vm', 'va', 'pf', 'qf', 'loadingRatio'] },
    { key: 'comparisonMode', label: 'Comparison', type: 'select', options: ['active', 'baseline', 'difference', 'side-by-side'] },
    { key: 'showLabels', label: 'Show bus labels', type: 'boolean' }
  ]
});
