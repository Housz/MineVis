import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';
import { finiteNumber, numericSummary } from '../shared/UrbanDatasetUtils.js';

const MONTHS = Object.freeze([
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december'
]);

export class BuildingHeatingDemandProjectionDataset extends BaseSemanticDataset {
  constructor({
    rows = [],
    quality = {},
    contract = null,
    templates = {},
    roleMapping = {},
    validation = null,
    source = null,
    adaptorResults = null
  } = {}) {
    super({
      type: 'BuildingHeatingDemandProjectionDataset',
      semanticClass: contract?.class || 'BuildingHeatingDemandProjection',
      taxonomyId: 'urban-energy',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults
    });
    this.rows = rows.map((row) => ({
      ...row,
      buildingId: String(row.buildingId ?? row.building_id),
      scenarioId: String(row.scenarioId ?? row.scenario_id ?? 'published-estimate'),
      year: Number(row.year)
    }));
    this.quality = quality;
    this.byBuilding = new Map();
    this.rows.forEach((row) => {
      if (!this.byBuilding.has(row.buildingId)) this.byBuilding.set(row.buildingId, []);
      this.byBuilding.get(row.buildingId).push(row);
    });
    this.byBuilding.forEach((series) => series.sort((a, b) => a.year - b.year));
  }

  listYears() { return [...new Set(this.rows.map((row) => row.year))].sort((a, b) => a - b); }
  listMonths() { return MONTHS; }
  listScenarioIds() { return [...new Set(this.rows.map((row) => row.scenarioId))]; }
  listBuildingIds() { return [...this.byBuilding.keys()]; }
  hasBuilding(buildingId) { return this.byBuilding.has(String(buildingId)); }
  getAnnualSeries(buildingId) {
    return (this.byBuilding.get(String(buildingId)) || []).map((row) => ({
      year: row.year,
      value: finiteNumber(row.annual_heat_dhw_demand),
      scenarioId: row.scenarioId
    }));
  }
  getAnnualValue(buildingId, year) {
    return this.getAnnualSeries(buildingId).find((item) => item.year === Number(year))?.value ?? null;
  }
  getMonthlyProfile(buildingId, year) {
    const row = (this.byBuilding.get(String(buildingId)) || [])
      .find((item) => item.year === Number(year));
    if (!row) return [];
    return MONTHS.map((month) => ({
      month,
      value: finiteNumber(row[`${month}_space_heating_demand`])
    }));
  }
  getSummary(year, metric = 'annual') {
    const selected = this.rows.filter((row) => row.year === Number(year));
    if (metric === 'annual') {
      return numericSummary(selected.map((row) => row.annual_heat_dhw_demand));
    }
    const month = String(metric).replace(/_space_heating_demand$/, '').toLowerCase();
    return numericSummary(selected.map((row) => row[`${month}_space_heating_demand`]));
  }
  getValueState(buildingId, year, metric = 'annual') {
    const series = this.byBuilding.get(String(buildingId));
    if (!series) return { status: 'missing', value: null };
    const row = series.find((item) => item.year === Number(year));
    if (!row) return { status: 'missing', value: null };
    const value = metric === 'annual'
      ? finiteNumber(row.annual_heat_dhw_demand)
      : finiteNumber(row[`${String(metric).toLowerCase()}_space_heating_demand`]);
    if (value === null) return { status: 'missing', value: null };
    return { status: value === 0 ? 'recorded-zero' : 'valid', value };
  }
}
