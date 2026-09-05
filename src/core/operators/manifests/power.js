import { contribution, interaction, operatorManifest } from './manifestUtils.js';

const powerContext = {
  consumes: ['selectedPowerBus', 'selectedPowerBranch', 'activePowerScenario', 'activePowerMetric', 'selection'],
  publishes: ['selectedPowerBus', 'selectedPowerBranch', 'activePowerScenario', 'activePowerMetric', 'selection']
};

export const PowerOperatorManifests = new Map([
  ['PowerNetworkOverviewOperator', operatorManifest({
    context: powerContext,
    processing: {
      processorId: 'PowerNetworkOverviewOperator.network-inspection',
      inputs: ['network', 'operatingState'],
      result: 'powerNetworkOverview'
    },
    contributions: [
      contribution('power-network-topology', 'workspace', 'topology-view', 'detail', 'powerNetwork'),
      contribution('power-network-controls', 'right-panel', 'control', 'control', 'powerNetwork'),
      contribution('power-network-detail', 'right-panel', 'panel', 'detail', 'powerNetwork'),
      contribution('power-network-summary', 'right-panel', 'panel', 'detail', 'powerNetwork'),
      contribution('power-network-legend', 'legend', 'legend', 'legend', 'powerNetwork')
    ],
    interactions: [
      interaction('inspect-power-network', 'Inspect buses, branches, neighbors, and connected subnetworks.', [], ['selectedPowerBus', 'selectedPowerBranch', 'selection'])
    ]
  })],
  ['PowerFlowScenarioAnalysisOperator', operatorManifest({
    context: powerContext,
    processing: {
      kind: 'external-specialist-engine',
      processorId: 'PowerFlowScenarioAnalysisOperator.matpower-ac-runpf',
      deterministic: true,
      engine: 'MATPOWER 8.1',
      inputs: ['network', 'operatingState'],
      result: 'PowerFlowStateDataset',
      output: 'powerFlowState'
    },
    contributions: [
      contribution('power-scenario-network', 'workspace', 'topology-view', 'detail', 'powerFlowScenario'),
      contribution('power-scenario-controls', 'right-panel', 'control', 'control', 'powerFlowScenario'),
      contribution('power-solver-status', 'right-panel', 'panel', 'detail', 'powerFlowScenario'),
      contribution('power-scenario-summary', 'bottom-panel', 'panel', 'detail', 'powerFlowScenario'),
      contribution('power-scenario-diagnostics', 'right-panel', 'panel', 'detail', 'powerFlowScenario'),
      contribution('power-scenario-legend', 'legend', 'legend', 'legend', 'powerFlowScenario')
    ],
    interactions: [
      interaction('run-power-flow-scenario', 'Configure load scaling and one branch outage, then run MATPOWER AC power flow.', ['selectedPowerBranch'], ['activePowerScenario', 'selectedPowerBranch', 'selection'])
    ],
    dependencyExposure: { exposeWhenRootActive: false }
  })],
  ['PowerFlowDistributionAnalysisOperator', operatorManifest({
    context: powerContext,
    processing: {
      processorId: 'PowerFlowDistributionAnalysisOperator.semantic-state-analysis',
      inputs: ['network', 'flowState'],
      result: 'powerFlowDistributionView'
    },
    contributions: [
      contribution('power-flow-network', 'workspace', 'topology-view', 'detail', 'powerFlowState'),
      contribution('power-flow-controls', 'right-panel', 'control', 'control', 'powerFlowState'),
      contribution('power-flow-chart', 'bottom-panel', 'chart', 'detail', 'powerFlowState'),
      contribution('power-flow-violations', 'bottom-panel', 'panel', 'detail', 'powerFlowState'),
      contribution('power-flow-detail', 'right-panel', 'panel', 'detail', 'powerFlowState'),
      contribution('power-flow-legend', 'legend', 'legend', 'legend', 'powerFlowState'),
      contribution('power-flow-summary', 'right-panel', 'panel', 'detail', 'powerFlowState')
    ],
    interactions: [
      interaction('inspect-power-flow', 'Inspect voltage, power flow, branch loading, violations, and scenario differences.', ['activePowerScenario', 'activePowerMetric'], ['selectedPowerBus', 'selectedPowerBranch', 'activePowerMetric', 'selection'])
    ]
  })]
]);
