export const UrbanBuildingDatasetValidators = Object.freeze([
  Object.freeze({
    id: 'urban-building-non-empty',
    severity: 'error',
    description: 'Urban Building must contain buildings and renderable geometry.',
    validate(dataset) {
      if (dataset?.listBuildings?.().length && dataset?.getGeometrySupport?.()?.scene) return true;
      return { message: 'Urban Building requires registry records and renderable geometry.', path: 'templates' };
    }
  })
]);
