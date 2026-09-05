export const NetworkConditionStateDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'network-condition-non-empty',
    severity: 'error',
    description: 'Network Condition State must contain edge states.',
    validate(dataset) {
      return dataset?.rows?.length > 0
        || { message: 'Network Condition State has no rows.', path: 'templates.state' };
    }
  }),
  Object.freeze({
    id: 'network-condition-coverage',
    severity: 'error',
    description: 'Coverage fractions must remain between zero and one.',
    validate(dataset) {
      return dataset?.rows?.every((row) => row.coverageFraction >= 0 && row.coverageFraction <= 1)
        || { message: 'Network Condition State has invalid coverage fractions.', path: 'templates.field' };
    }
  })
]);
