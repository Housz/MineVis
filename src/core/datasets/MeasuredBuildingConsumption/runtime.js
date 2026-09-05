import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';
import { finiteNumber, numericSummary } from '../shared/UrbanDatasetUtils.js';

const METRICS = Object.freeze([
  { id: 'districtHeating', field: 'district_heating_mwh', label: 'District Heating', unit: 'MWh' },
  { id: 'electricity', field: 'electricity_kwh', label: 'Electricity', unit: 'kWh' },
  { id: 'coldWater', field: 'cold_water_m3', label: 'Cold Water', unit: 'm³' }
]);

export class MeasuredBuildingConsumptionDataset extends BaseSemanticDataset {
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
      type: 'MeasuredBuildingConsumptionDataset',
      semanticClass: contract?.class || 'MeasuredBuildingConsumption',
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

  listMetrics() { return METRICS; }
  getMetric(id) { return METRICS.find((metric) => metric.id === id) || null; }
  listYears() { return [...new Set(this.rows.map((row) => row.year))].sort((a, b) => a - b); }
  listBuildingIds() { return [...this.byBuilding.keys()]; }
  hasBuilding(buildingId) { return this.byBuilding.has(String(buildingId)); }
  getSeries(buildingId, metricId) {
    const metric = this.getMetric(metricId);
    if (!metric) return [];
    return (this.byBuilding.get(String(buildingId)) || []).map((row) => ({
      year: row.year,
      value: finiteNumber(row[metric.field]),
      qualityStatus: row.quality_status,
      source: row.source
    }));
  }
  getValue(buildingId, year, metricId) {
    return this.getSeries(buildingId, metricId).find((item) => item.year === Number(year))?.value ?? null;
  }
  getSummary(metricId, year) {
    const metric = this.getMetric(metricId);
    if (!metric) return { count: 0, min: null, max: null, mean: null };
    return numericSummary(
      this.rows.filter((row) => row.year === Number(year)).map((row) => row[metric.field])
    );
  }
  getQualityNotice() {
    return this.quality.measuredConsumption?.qualityNotice
      || 'HEKA values can be measured or allocated and may contain missing values or random error.';
  }
}
