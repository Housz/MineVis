import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const PowerOperatingStateContract = defineSemanticContract({
  id: 'PowerOperatingStateContract',
  class: 'PowerOperatingState',
  taxonomyClass: 'Power Systems',
  label: 'Power Operating State',
  description: 'Current bus demand, generator dispatch, voltage setpoint, and branch status before scenario analysis.',
  requiredTemplates: ['State'],
  roles: [
    role('subjectId', 'Subject ID', 'Bus, generator, or branch identity.', true, 'string', 'subjectId'),
    role('subjectType', 'Subject Type', 'Bus, generator, or branch.', true, 'string', 'subjectType'),
    role('pd', 'Active Demand', 'Bus active demand in MW.', false, 'number', 'pd'),
    role('qd', 'Reactive Demand', 'Bus reactive demand in Mvar.', false, 'number', 'qd'),
    role('pg', 'Active Generation', 'Generator active output in MW.', false, 'number', 'pg'),
    role('qg', 'Reactive Generation', 'Generator reactive output in Mvar.', false, 'number', 'qg'),
    role('vg', 'Voltage Setpoint', 'Generator voltage setpoint in p.u.', false, 'number', 'vg'),
    role('status', 'Status', 'Source operating status.', false, 'number', 'status')
  ],
  constraints: [{
    id: 'power-operating-state-identities',
    severity: 'error',
    description: 'Every operating-state row must have a stable subject identity.',
    validate(dataset) {
      return dataset?.listStates?.().every((row) => Boolean(row.subjectId))
        || { message: 'Power Operating State contains an unidentified subject.', path: 'templates.state' };
    }
  }]
});
