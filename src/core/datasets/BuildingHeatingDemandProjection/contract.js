import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const BuildingHeatingDemandProjectionContract = defineSemanticContract({
  id: 'BuildingHeatingDemandProjectionContract',
  class: 'BuildingHeatingDemandProjection',
  taxonomyClass: 'Urban Energy',
  label: 'Building Heating Demand Projection',
  description: 'Published model-generated building heating-demand states indexed by future year.',
  requiredTemplates: ['Registry', 'State', 'Relation'],
  roles: [
    role('buildingId', 'Building ID', 'Related canonical urban building identity.', true, 'string', 'building_id'),
    role('scenarioId', 'Projection ID', 'Published estimate trajectory identity.', true, 'string', 'scenario_id'),
    role('year', 'Year', 'Projection year.', true, 'number', 'year'),
    role('annualHeatDhwDemand', 'Annual Heat + DHW Demand', 'Annual heat and domestic hot water demand.', false, 'number', 'annual_heat_dhw_demand'),
    role('monthlySpaceHeatingDemand', 'Monthly Space Heating Demand', 'Monthly space-heating demand fields.', false, 'number', 'january_space_heating_demand')
  ],
  constraints: [{
    id: 'heating-projection-year',
    severity: 'error',
    description: 'Every projection state requires a valid year.',
    validate(dataset) {
      return dataset?.rows?.every((row) => Number.isFinite(Number(row.year)))
        || { message: 'Every heating projection row requires a year.', path: 'state.year' };
    }
  }]
});
