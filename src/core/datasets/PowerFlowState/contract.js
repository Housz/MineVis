import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const PowerFlowStateContract = defineSemanticContract({
  id: 'PowerFlowStateContract',
  class: 'PowerFlowState',
  taxonomyClass: 'Power Systems',
  label: 'Power Flow State',
  description: 'Paired baseline and active MATPOWER AC power-flow results with solver provenance.',
  requiredTemplates: ['State'],
  roles: [
    role('scenarioKey', 'Scenario Key', 'Baseline or active scenario.', true, 'string', 'scenarioKey'),
    role('subjectId', 'Subject ID', 'Bus, generator, or branch identity.', true, 'string', 'subjectId'),
    role('subjectType', 'Subject Type', 'Bus, generator, or branch.', true, 'string', 'subjectType'),
    role('vm', 'Voltage Magnitude', 'Bus voltage magnitude in p.u.', false, 'number', 'vm'),
    role('va', 'Voltage Angle', 'Bus voltage angle in degrees.', false, 'number', 'va'),
    role('pf', 'From Active Flow', 'From-end active flow in MW.', false, 'number', 'pf'),
    role('qf', 'From Reactive Flow', 'From-end reactive flow in Mvar.', false, 'number', 'qf'),
    role('loadingRatio', 'Loading Ratio', 'Maximum terminal apparent-power loading divided by rateA.', false, 'number', 'loadingRatio'),
    role('success', 'Solver Success', 'MATPOWER convergence status.', true, 'boolean', 'success')
  ],
  constraints: [{
    id: 'power-flow-converged-pair',
    severity: 'error',
    description: 'Published Power Flow State requires successful baseline and active results.',
    validate(dataset) {
      return Boolean(dataset?.getScenario?.('baseline')?.success && dataset?.getScenario?.('active')?.success)
        || { message: 'Power Flow State cannot contain a failed solver result.', path: 'templates.state' };
    }
  }]
});
