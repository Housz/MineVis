export const MeasuredBuildingConsumptionDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'measured-building-consumption-non-empty',
    severity: 'error',
    description: 'Measured Building Consumption must contain time-indexed rows.',
    validate(dataset) {
      return dataset?.rows?.length > 0
        || { message: 'Measured Building Consumption must contain rows.', path: 'templates.state' };
    }
  })
]);
