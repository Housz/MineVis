import { defineOperator } from '../../shared/OperatorDefinitionFactory.js';
import { UrbanMobilityNetworkOverviewRuntime } from './runtime.js';

export const UrbanMobilityNetworkOverviewDefinition = defineOperator({
  RuntimeClass: UrbanMobilityNetworkOverviewRuntime,
  typeId: 'UrbanMobilityNetworkOverviewOperator',
  label: 'Urban Mobility Network Overview',
  libraryCategory: 'Topological',
  taxonomy: {
    primaryClass: 'Topological',
    taskFamilies: ['UMOB'],
    keywords: ['urban', 'mobility', 'road-network', 'connectivity', 'component', 'topology']
  },
  inputRequirements: {
    network: { class: 'UrbanMobilityNetwork', requiredTemplates: ['Graph', 'Geometry', 'Registry', 'Relation'] }
  },
  ports: [
    { id: 'network', name: 'Urban Mobility Network', direction: 'in', type: 'UrbanMobilityNetworkDataset' },
    { id: 'operator', name: 'Function', direction: 'out', type: 'OperatorRef' }
  ],
  defaultParams: {
    mobilityMode: 'walking',
    colorBy: 'roadType',
    componentRank: 0,
    opacity: 0.9
  },
  paramSchema: [
    { key: 'mobilityMode', label: 'Mobility mode', type: 'select', options: ['walking', 'cycling', 'vehicle'] },
    { key: 'colorBy', label: 'Color by', type: 'select', options: ['roadType', 'hierarchy', 'gradeClass', 'component'] },
    { key: 'opacity', label: 'Opacity', type: 'number' }
  ]
});
