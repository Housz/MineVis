export const PowerNetworkDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'power-network-no-geometry',
    severity: 'error',
    description: 'Power Network must not contain domain Geometry.',
    validate(dataset) {
      return !dataset?.hasTemplate?.('Geometry')
        || { message: 'Power Network contains a forbidden Geometry template.', path: 'templates' };
    }
  }),
  Object.freeze({
    id: 'power-network-topology',
    severity: 'error',
    description: 'Power Network topology must be constructible.',
    validate(dataset) {
      return (dataset?.listBuses?.().length > 0 && dataset?.listBranches?.().length > 0)
        || { message: 'Power Network topology is empty.', path: 'templates.graph' };
    }
  })
]);
