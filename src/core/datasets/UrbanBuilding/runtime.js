import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';

const numberOrNull = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
};

export class UrbanBuildingDataset extends BaseSemanticDataset {
  constructor({
    buildings = [],
    geometrySupport = {},
    quality = {},
    contract = null,
    templates = {},
    roleMapping = {},
    validation = null,
    source = null,
    adaptorResults = null
  } = {}) {
    super({
      type: 'UrbanBuildingDataset',
      semanticClass: contract?.class || 'UrbanBuilding',
      taxonomyId: 'urban-built-environment',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults,
      metadata: { crs: quality.crs, origin: quality.origin }
    });
    this.buildings = buildings.map((row) => ({
      ...row,
      buildingId: String(row.buildingId ?? row.building_id),
      featureIndex: Number(row.featureIndex ?? row.feature_index),
      constructionYear: numberOrNull(row.constructionYear ?? row.construction_year),
      grossArea: numberOrNull(row.grossArea ?? row.gross_area_m2),
      volume: numberOrNull(row.volume ?? row.volume_m3),
      anchor: {
        x: numberOrNull(row.anchor?.x ?? row.anchor_x),
        y: numberOrNull(row.anchor?.y ?? row.anchor_y),
        z: numberOrNull(row.anchor?.z ?? row.anchor_z)
      },
      bounds: {
        min: {
          x: numberOrNull(row.min_x), y: numberOrNull(row.min_y), z: numberOrNull(row.min_z)
        },
        max: {
          x: numberOrNull(row.max_x), y: numberOrNull(row.max_y), z: numberOrNull(row.max_z)
        }
      }
    }));
    this.buildingMap = new Map(this.buildings.map((building) => [building.buildingId, building]));
    this.featureMap = new Map(this.buildings.map((building) => [building.featureIndex, building]));
    this.externalIdMap = new Map();
    this.buildings.forEach((building) => {
      [
        building.buildingId,
        building.city_object_uuid,
        building.cityObjectUuid,
        building.persistent_building_id,
        building.persistentBuildingId,
        building.ratu_id,
        building.ratuId
      ].filter(Boolean).forEach((value) => this.externalIdMap.set(String(value).toLowerCase(), building.buildingId));
    });
    this.geometrySupport = geometrySupport;
    this.quality = quality;
  }

  listBuildings() { return this.buildings; }
  getBuilding(buildingId) { return this.buildingMap.get(String(buildingId)) || null; }
  getGeometrySupport() { return this.geometrySupport; }
  getBuildingBounds(buildingId) { return this.getBuilding(buildingId)?.bounds || null; }
  getWorldAnchor(buildingId) { return this.getBuilding(buildingId)?.anchor || null; }
  getFeatureIndex(buildingId) { return this.getBuilding(buildingId)?.featureIndex ?? null; }
  getBuildingByFeatureIndex(index) { return this.featureMap.get(Number(index)) || null; }
  resolveExternalId(value) {
    return this.externalIdMap.get(String(value || '').toLowerCase()) || null;
  }
  instantiateGeometry() {
    return this.geometrySupport.scene?.clone?.(true) || null;
  }
}
