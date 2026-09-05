import { defineSemanticContract, role } from '../../semantics/SemanticContractDefinition.js';

export const MeasuredBuildingConsumptionContract = defineSemanticContract({
  id: 'MeasuredBuildingConsumptionContract',
  class: 'MeasuredBuildingConsumption',
  taxonomyClass: 'Urban Energy',
  label: 'Measured Building Consumption',
  description: 'Time-indexed measured or allocated energy and water consumption related to buildings.',
  requiredTemplates: ['Registry', 'State', 'Relation'],
  roles: [
    role('buildingId', 'Building ID', 'Related canonical urban building identity.', true, 'string', 'building_id'),
    role('year', 'Year', 'Observation year.', true, 'number', 'year'),
    role('districtHeating', 'District Heating', 'District heating consumption in MWh.', false, 'number', 'district_heating_mwh'),
    role('electricity', 'Electricity', 'Electricity consumption in kWh.', false, 'number', 'electricity_kwh'),
    role('coldWater', 'Cold Water', 'Cold water consumption in cubic metres.', false, 'number', 'cold_water_m3'),
    role('qualityStatus', 'Quality Status', 'Measurement/allocation provenance status.', false, 'string', 'quality_status')
  ],
  constraints: [{
    id: 'measured-consumption-time',
    severity: 'error',
    description: 'Every consumption state requires a valid year.',
    validate(dataset) {
      return dataset?.rows?.every((row) => Number.isFinite(Number(row.year)))
        || { message: 'Every measured consumption row requires a year.', path: 'state.year' };
    }
  }]
});
