export const UrbanClimateProjectionDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'urban-climate-model-cases',
    severity: 'error',
    description: 'Urban Climate Projection must contain model cases and variables.',
    validate(dataset) {
      return (dataset?.listModelCases?.().length > 0 && dataset?.listVariables?.().length > 0)
        || { message: 'Urban Climate Projection has no model cases or variables.', path: 'templates.state' };
    }
  }),
  Object.freeze({
    id: 'urban-climate-units',
    severity: 'error',
    description: 'Every climate variable requires a canonical unit.',
    validate(dataset) {
      return dataset?.listVariables?.().every((variable) => variable.unit)
        || { message: 'An Urban Climate Projection variable has no canonical unit.', path: 'templates.field' };
    }
  })
]);
