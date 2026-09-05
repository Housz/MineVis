export const UrbanMicroclimateSimulationDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'urban-microclimate-timesteps',
    severity: 'error',
    description: 'Urban Microclimate Simulation must contain simulation timesteps.',
    validate(dataset) {
      return dataset?.listTimesteps?.().length > 0
        || { message: 'Urban Microclimate Simulation has no timesteps.', path: 'templates.state' };
    }
  }),
  Object.freeze({
    id: 'urban-microclimate-vector-field',
    severity: 'error',
    description: 'Wind must remain a three-component vector field.',
    validate(dataset) {
      const wind = dataset?.getVariable?.('windVector');
      return (!wind || wind.components === 3)
        || { message: 'Microclimate wind is not a three-component vector field.', path: 'templates.field' };
    }
  })
]);
