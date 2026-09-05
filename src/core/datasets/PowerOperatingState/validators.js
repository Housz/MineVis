export const PowerOperatingStateDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'power-operating-state-non-empty',
    severity: 'error',
    description: 'Power Operating State must contain bus, generator, and branch states.',
    validate(dataset) {
      return (dataset?.listBusStates?.().length > 0
        && dataset?.listGeneratorStates?.().length > 0
        && dataset?.listBranchStates?.().length > 0)
        || { message: 'Power Operating State is incomplete.', path: 'templates.state' };
    }
  })
]);
