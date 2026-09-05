import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';
import {
  categoricalSummary,
  hasValue,
  numericSummary
} from '../shared/UrbanDatasetUtils.js';

const ATTRIBUTES = Object.freeze([
  { id: 'energySource', field: 'energy_source', label: 'Energy Source', type: 'category', unit: '' },
  { id: 'heatingMethod', field: 'heating_method', label: 'Heating Method', type: 'category', unit: '' },
  { id: 'energyEfficiencyClass', field: 'energy_efficiency_class', label: 'Energy Efficiency Class', type: 'category', unit: '' },
  { id: 'energyEfficiencyNumber', field: 'energy_efficiency_number', label: 'Energy Efficiency Number', type: 'number', unit: '' },
  { id: 'energyCertificateClass', field: 'energy_certificate_class', label: 'Energy Certificate Class', type: 'category', unit: '' },
  { id: 'energyCertificateNumber', field: 'energy_certificate_number', label: 'Energy Certificate Number', type: 'number', unit: '' },
  { id: 'windowReplacement', field: 'window_replacement', label: 'Window Replacement', type: 'category', unit: '' },
  { id: 'heatRecoveryUpgrade', field: 'heat_recovery_upgrade', label: 'Heat Recovery Upgrade', type: 'category', unit: '' },
  { id: 'wallInsulationUpgrade', field: 'wall_insulation_upgrade', label: 'Wall Insulation Upgrade', type: 'category', unit: '' },
  { id: 'roofInsulationUpgrade', field: 'roof_insulation_upgrade', label: 'Roof Insulation Upgrade', type: 'category', unit: '' }
]);

export class BuildingEnergyProfileDataset extends BaseSemanticDataset {
  constructor({
    profiles = [],
    totalBuildingCount = 0,
    quality = {},
    contract = null,
    templates = {},
    roleMapping = {},
    validation = null,
    source = null,
    adaptorResults = null
  } = {}) {
    super({
      type: 'BuildingEnergyProfileDataset',
      semanticClass: contract?.class || 'BuildingEnergyProfile',
      taxonomyId: 'urban-energy',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults
    });
    this.profiles = profiles.map((row) => ({
      ...row,
      buildingId: String(row.buildingId ?? row.building_id)
    }));
    this.profileMap = new Map(this.profiles.map((profile) => [profile.buildingId, profile]));
    this.totalBuildingCount = totalBuildingCount || profiles.length;
    this.quality = quality;
  }

  listAttributes() { return ATTRIBUTES; }
  getAttribute(id) { return ATTRIBUTES.find((attribute) => attribute.id === id) || null; }
  getProfile(buildingId) { return this.profileMap.get(String(buildingId)) || null; }
  getValue(buildingId, attributeId) {
    const attribute = this.getAttribute(attributeId);
    const profile = this.getProfile(buildingId);
    return attribute && profile ? profile[attribute.field] : null;
  }
  getSummary(attributeId) {
    const attribute = this.getAttribute(attributeId);
    if (!attribute) return { count: 0 };
    const values = this.profiles.map((profile) => profile[attribute.field]);
    return attribute.type === 'number' ? numericSummary(values) : categoricalSummary(values);
  }
  listCategories(attributeId) {
    return this.getSummary(attributeId).categories || [];
  }
  getCoverage(attributeId) {
    const attribute = this.getAttribute(attributeId);
    if (!attribute) return { available: 0, total: this.totalBuildingCount, fraction: 0 };
    const available = this.profiles.filter((profile) => hasValue(profile[attribute.field])).length;
    return {
      available,
      total: this.totalBuildingCount,
      fraction: this.totalBuildingCount ? available / this.totalBuildingCount : 0
    };
  }
}
