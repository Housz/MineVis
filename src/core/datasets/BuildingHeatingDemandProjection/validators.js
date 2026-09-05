export const BuildingHeatingDemandProjectionDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'building-heating-projection-non-empty',
    severity: 'error',
    description: 'Building Heating Demand Projection must contain model states.',
    validate(dataset) {
      return dataset?.rows?.length > 0
        || { message: 'Building Heating Demand Projection must contain rows.', path: 'templates.state' };
    }
  })
]);
