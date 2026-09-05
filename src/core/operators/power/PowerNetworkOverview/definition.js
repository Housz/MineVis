import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { PowerNetworkOverviewRuntime } from './runtime.js';

export const PowerNetworkOverviewDefinition = defineOperator({
  RuntimeClass: PowerNetworkOverviewRuntime,
  typeId: 'PowerNetworkOverviewOperator',
  label: 'Power Network Overview',
  libraryCategory: 'Topological',
  taxonomy: {
    primaryClass: 'Topological',
    taskFamilies: ['PGRID'],
    keywords: ['power-grid', 'network', 'bus', 'branch', 'generator', 'connectivity', 'one-line']
  },
  inputRequirements: {
    network: { class: 'PowerNetwork', requiredTemplates: ['Graph', 'Registry'] },
    operatingState: { class: 'PowerOperatingState', requiredTemplates: ['State'], optional: true }
  },
  ports: [
    { id: 'network', name: 'Power Network', direction: 'in', type: 'PowerNetworkDataset' },
    { id: 'operatingState', name: 'Power Operating State', direction: 'in', type: 'PowerOperatingStateDataset', optional: true },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    colorBy: 'busType',
    showLabels: true,
    activeBranchesOnly: true,
    componentRank: 0
  },
  paramSchema: [
    { key: 'colorBy', label: 'Color by', type: 'select', options: ['busType', 'area', 'zone'] },
    { key: 'showLabels', label: 'Show bus labels', type: 'boolean' },
    { key: 'activeBranchesOnly', label: 'Active branches only', type: 'boolean' }
  ]
});
