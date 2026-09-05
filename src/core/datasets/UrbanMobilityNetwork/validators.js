export const UrbanMobilityNetworkDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'urban-mobility-non-empty',
    severity: 'error',
    description: 'Urban Mobility Network must contain graph nodes and edges.',
    validate(dataset) {
      return (dataset?.listNodes?.().length > 0 && dataset?.listEdges?.().length > 0)
        || { message: 'Urban Mobility Network is empty.', path: 'templates.graph' };
    }
  }),
  Object.freeze({
    id: 'urban-mobility-edge-identity',
    severity: 'error',
    description: 'Urban mobility segment IDs must be unique.',
    validate(dataset) {
      const ids = dataset?.listEdges?.().map((edge) => edge.id) || [];
      return new Set(ids).size === ids.length
        || { message: 'Urban mobility segment IDs are not unique.', path: 'templates.graph.edges' };
    }
  })
]);
