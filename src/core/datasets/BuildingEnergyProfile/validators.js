export const BuildingEnergyProfileDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'building-energy-profile-non-empty',
    severity: 'error',
    description: 'Building Energy Profile must contain profiles.',
    validate(dataset) {
      return dataset?.profiles?.length > 0
        || { message: 'Building Energy Profile must contain profiles.', path: 'templates.field' };
    }
  })
]);
