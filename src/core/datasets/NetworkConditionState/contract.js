import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const NetworkConditionStateContract = defineSemanticContract({
  id: 'NetworkConditionStateContract',
  class: 'NetworkConditionState',
  taxonomyClass: 'Urban Mobility',
  label: 'Network Condition State',
  description: 'An immutable model-generated condition state associated with urban mobility network segments.',
  requiredTemplates: ['State', 'Field', 'Relation'],
  roles: [
    role('edgeId', 'Network Segment ID', 'Urban Mobility Network segment identity.', true, 'string', 'edgeId'),
    role('modelCaseId', 'Model Case', 'Source climate model case.', true, 'string', 'modelCaseId'),
    role('periodStart', 'Period Start', 'Beginning of the model period.', true, 'number', 'periodStart'),
    role('periodEnd', 'Period End', 'End of the model period.', true, 'number', 'periodEnd'),
    role('conditionMetric', 'Condition Metric', 'Canonical winter mobility condition metric.', true, 'string', 'conditionMetric'),
    role('difficultHours', 'Difficult-condition Hours', 'Associated modeled difficult-condition duration.', false, 'number', 'difficultHours'),
    role('conditionScore', 'Condition Score', 'Globally normalized condition score.', false, 'number', 'conditionScore'),
    role('conditionClass', 'Condition Class', 'Comparable global condition class.', false, 'string', 'conditionClass'),
    role('coverageFraction', 'Coverage', 'Fraction of sampled segment length supported by the climate field.', true, 'number', 'coverageFraction'),
    role('provenance', 'Provenance', 'Source projection and association provenance.', true, 'object', 'provenance')
  ],
  constraints: [{
    id: 'network-condition-relation',
    severity: 'error',
    description: 'Every state row must reference an Urban Mobility Network edge.',
    validate(dataset) {
      return dataset?.rows?.every((row) => Boolean(row.edgeId))
        || { message: 'Network condition rows require edge IDs.', path: 'templates.relation' };
    }
  }]
});
