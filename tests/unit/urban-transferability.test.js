import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UrbanBuildingDataset } from '../../src/core/datasets/UrbanBuilding/runtime.js';
import { BuildingEnergyProfileDataset } from '../../src/core/datasets/BuildingEnergyProfile/runtime.js';
import { MeasuredBuildingConsumptionDataset } from '../../src/core/datasets/MeasuredBuildingConsumption/runtime.js';
import { BuildingHeatingDemandProjectionDataset } from '../../src/core/datasets/BuildingHeatingDemandProjection/runtime.js';

const quality = JSON.parse(readFileSync('public/data/urban/urban_data_quality.json', 'utf8'));

describe('Urban transferability data baseline', () => {
  it('preserves the validated Kalasatama source counts and compact runtime geometry', () => {
    expect(quality.expectedCountValidation).toEqual({ valid: true, mismatches: [] });
    expect(quality.gml.uniqueBuildingCount).toBe(2919);
    expect(quality.gml.duplicateBuildingIdCount).toBe(61);
    expect(quality.energyAtlas.matchedBuildingCount).toBe(2605);
    expect(quality.measuredConsumption.matchedBuildingCount).toBe(46);
    expect(quality.heatingProjection.matchedBuildingCount).toBe(1713);
    expect(quality.heatingProjection.positiveDemandBuildingCount).toBe(1452);
    expect(quality.heatingProjection.recordedZeroBuildingCount).toBe(261);
    expect(statSync('public/data/urban/urban_buildings.glb').size).toBeLessThan(20_000_000);
  });

  it('keeps canonical identity and external lookup in the Urban Building Dataset', () => {
    const dataset = new UrbanBuildingDataset({
      buildings: [{
        building_id: 'BID_A', feature_index: 0, city_object_uuid: 'A',
        persistent_building_id: 'VTJ-1', anchor_x: 1, anchor_y: 2, anchor_z: 3
      }],
      contract: { class: 'UrbanBuilding' }
    });
    expect(dataset.getBuilding('BID_A').featureIndex).toBe(0);
    expect(dataset.resolveExternalId('vtj-1')).toBe('BID_A');
    expect(dataset.getWorldAnchor('BID_A')).toEqual({ x: 1, y: 2, z: 3 });
  });

  it('distinguishes missing, recorded-zero, and positive projection values', () => {
    const projection = new BuildingHeatingDemandProjectionDataset({
      rows: [
        { building_id: 'BID_A', year: 2020, annual_heat_dhw_demand: 0, january_space_heating_demand: 0 },
        { building_id: 'BID_A', year: 2050, annual_heat_dhw_demand: 900, january_space_heating_demand: 120 }
      ],
      contract: { class: 'BuildingHeatingDemandProjection' }
    });
    expect(projection.getValueState('BID_A', 2020)).toEqual({ status: 'recorded-zero', value: 0 });
    expect(projection.getValueState('BID_A', 2050)).toEqual({ status: 'valid', value: 900 });
    expect(projection.getValueState('BID_UNKNOWN', 2050)).toEqual({ status: 'missing', value: null });
    expect(projection.listScenarioIds()).toEqual(['published-estimate']);
  });

  it('exposes profile coverage and measured time series without zero-filling missing data', () => {
    const profiles = new BuildingEnergyProfileDataset({
      profiles: [{ building_id: 'BID_A', energy_source: 'District heating' }],
      totalBuildingCount: 2,
      contract: { class: 'BuildingEnergyProfile' }
    });
    const consumption = new MeasuredBuildingConsumptionDataset({
      rows: [{ building_id: 'BID_A', year: 2018, district_heating_mwh: 12 }],
      contract: { class: 'MeasuredBuildingConsumption' }
    });
    expect(profiles.getCoverage('energySource')).toEqual({ available: 1, total: 2, fraction: 0.5 });
    expect(consumption.getSeries('BID_A', 'districtHeating')[0].value).toBe(12);
    expect(consumption.getValue('BID_A', 2017, 'districtHeating')).toBeNull();
    expect(consumption.getValue('BID_UNKNOWN', 2018, 'districtHeating')).toBeNull();
  });
});
