import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const PowerNetworkContract = defineSemanticContract({
  id: 'PowerNetworkContract',
  class: 'PowerNetwork',
  taxonomyClass: 'Power Systems',
  label: 'Power Network',
  description: 'Stable electrical topology, limits, and identifiable bus, branch, and generator entities.',
  requiredTemplates: ['Graph', 'Registry'],
  roles: [
    role('busId', 'Bus ID', 'Canonical electrical bus identity.', true, 'string', 'id'),
    role('branchId', 'Branch ID', 'Canonical branch identity.', true, 'string', 'id'),
    role('generatorId', 'Generator ID', 'Canonical generator identity.', false, 'string', 'id'),
    role('fromBusId', 'From Bus', 'Branch origin bus.', true, 'string', 'fromBusId'),
    role('toBusId', 'To Bus', 'Branch destination bus.', true, 'string', 'toBusId'),
    role('busType', 'Bus Type', 'REF, PV, PQ, or isolated bus type.', true, 'string', 'busType'),
    role('status', 'Status', 'Source equipment status.', true, 'number', 'status'),
    role('rateA', 'Rate A', 'Long-term branch rating preserved from MATPOWER.', false, 'number', 'rateA')
  ],
  constraints: [{
    id: 'power-network-incidence',
    severity: 'error',
    description: 'Every branch and generator must reference a known bus.',
    validate(dataset) {
      const buses = new Set(dataset?.listBuses?.().map((bus) => bus.id) || []);
      const branchesValid = dataset?.listBranches?.().every((branch) => buses.has(branch.fromBusId) && buses.has(branch.toBusId));
      const generatorsValid = dataset?.listGenerators?.().every((generator) => buses.has(generator.busId));
      return (branchesValid && generatorsValid)
        || { message: 'Power Network contains an invalid bus reference.', path: 'templates.graph' };
    }
  }]
});
