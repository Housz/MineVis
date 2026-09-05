export const PowerFlowStateDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'power-flow-state-paired',
    severity: 'error',
    description: 'Power Flow State must contain baseline and active successful scenarios.',
    validate(dataset) {
      return Boolean(dataset?.getScenario?.('baseline')?.success && dataset?.getScenario?.('active')?.success)
        || { message: 'Power Flow State scenario pair is incomplete.', path: 'templates.state' };
    }
  }),
  Object.freeze({
    id: 'power-flow-state-loading',
    severity: 'error',
    description: 'Unbounded branches must keep null loading.',
    validate(dataset) {
      return dataset?.listScenarios?.().every((key) => (
        (dataset.getScenario(key)?.branchResults || []).every((row) => row.ratingStatus !== 'unbounded' || row.loadingRatio == null)
      )) || { message: 'An unbounded branch has a fabricated loading ratio.', path: 'templates.state' };
    }
  })
]);
