import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';
import { appPath } from '../../../utils/appPath.js';

function childPath(manifestPath, child) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/)/i.test(child || '')) return child;
  return `${String(manifestPath || '').replace(/[^/\\]+$/, '')}${child || ''}`.replace(/\\/g, '/');
}

async function fetchTyped(path, Type) {
  const response = await fetch(appPath(path));
  if (!response.ok) throw new Error(`Failed to load ${path}: ${response.status}`);
  return new Type(await response.arrayBuffer());
}

export class UrbanMicroclimateSimulationDataset extends BaseSemanticDataset {
  constructor({
    manifest = {},
    manifestPath = '',
    quality = {},
    contract = null,
    templates = {},
    roleMapping = {},
    validation = null,
    source = null,
    adaptorResults = null
  } = {}) {
    super({
      type: 'UrbanMicroclimateSimulationDataset',
      semanticClass: contract?.class || 'UrbanMicroclimateSimulation',
      taxonomyId: 'urban-climate',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults,
      metadata: { crs: manifest.crs, origin: manifest.origin, simulationDate: manifest.simulationDate }
    });
    this.manifest = manifest;
    this.manifestPath = manifestPath;
    this.quality = quality;
    this.fieldDescriptors = manifest.fields || [];
    this.fieldMap = new Map(this.fieldDescriptors.map((field) => [
      `${field.timestep}:${field.variableId}`, field
    ]));
    this.fieldCache = new Map();
    this.geometryCache = new Map();
    this.cacheSteps = [];
    this.maxCachedTimesteps = 3;
  }

  listTimesteps() { return [...(this.manifest.timesteps || [])]; }
  listVariables({ support } = {}) {
    return (this.manifest.variables || []).filter((variable) => !support || variable.support === support);
  }
  getVariable(id) { return (this.manifest.variables || []).find((variable) => variable.id === String(id)) || null; }

  touchTimestep(timestep) {
    const value = Number(timestep);
    this.cacheSteps = this.cacheSteps.filter((item) => item !== value);
    this.cacheSteps.push(value);
    while (this.cacheSteps.length > this.maxCachedTimesteps) {
      const removed = this.cacheSteps.shift();
      for (const key of [...this.fieldCache.keys()]) {
        if (key.startsWith(`${removed}:`)) this.fieldCache.delete(key);
      }
    }
  }

  async loadField(timestep, variableId) {
    const key = `${Number(timestep)}:${variableId}`;
    if (this.fieldCache.has(key)) {
      this.touchTimestep(timestep);
      return this.fieldCache.get(key);
    }
    const descriptor = this.fieldMap.get(key);
    if (!descriptor) return null;
    const values = await fetchTyped(childPath(this.manifestPath, descriptor.path), Float32Array);
    const field = { ...descriptor, values, variable: this.getVariable(variableId) };
    this.fieldCache.set(key, field);
    this.touchTimestep(timestep);
    return field;
  }

  async loadGeometryAsset(key, Type) {
    if (this.geometryCache.has(key)) return this.geometryCache.get(key);
    const path = this.manifest.assets?.[key];
    if (!path) return null;
    const value = await fetchTyped(childPath(this.manifestPath, path), Type);
    this.geometryCache.set(key, value);
    return value;
  }

  async getSurfaceGeometry() {
    const [positions, cells, centroids] = await Promise.all([
      this.loadGeometryAsset('surfacePositions', Float32Array),
      this.loadGeometryAsset('surfaceCells', Uint32Array),
      this.loadGeometryAsset('surfaceCentroids', Float32Array)
    ]);
    return {
      support: 'surface',
      positions,
      cells,
      centroids,
      pointCount: this.manifest.counts?.surfacePointCount || 0,
      cellCount: this.manifest.counts?.surfaceCellCount || 0,
      cellSize: 3,
      crs: this.manifest.crs,
      origin: this.manifest.origin
    };
  }

  async getAirGeometry() {
    const [positions, cells, centroids] = await Promise.all([
      this.loadGeometryAsset('airPositions', Float32Array),
      this.loadGeometryAsset('airCells', Uint32Array),
      this.loadGeometryAsset('airCentroids', Float32Array)
    ]);
    return {
      support: 'air',
      positions,
      cells,
      centroids,
      pointCount: this.manifest.counts?.airPointCount || 0,
      cellCount: this.manifest.counts?.airCellCount || 0,
      cellSize: 4,
      crs: this.manifest.crs,
      origin: this.manifest.origin
    };
  }

  async getCellTimeSeries(cellId, variableId) {
    const variable = this.getVariable(variableId);
    if (!variable) return [];
    const index = Number(String(cellId).replace(/^[^0-9]+/, ''));
    const series = [];
    for (const timestep of this.listTimesteps()) {
      const field = await this.loadField(timestep, variableId);
      const offset = index * (field?.components || 1);
      if (!field || offset >= field.values.length) {
        series.push({ timestep, value: null });
        continue;
      }
      const value = field.components === 1
        ? field.values[offset]
        : Array.from(field.values.subarray(offset, offset + field.components));
      series.push({
        timestep,
        value: Array.isArray(value) ? value : (Number.isFinite(value) ? value : null)
      });
    }
    return series;
  }

  async sampleAtPoint(position, timestep, variableId) {
    const variable = this.getVariable(variableId);
    if (!variable || !position) return null;
    const geometry = variable.support === 'surface'
      ? await this.getSurfaceGeometry()
      : await this.getAirGeometry();
    let bestIndex = -1;
    let bestDistance = Infinity;
    const centroids = geometry.centroids || [];
    for (let index = 0; index < centroids.length / 3; index += 1) {
      const dx = centroids[index * 3] - position.x;
      const dy = centroids[index * 3 + 1] - position.y;
      const dz = centroids[index * 3 + 2] - position.z;
      const distance = dx * dx + dy * dy + dz * dz;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) return null;
    const field = await this.loadField(timestep, variableId);
    const offset = bestIndex * (field.components || 1);
    const value = field.components === 1
      ? field.values[offset]
      : Array.from(field.values.subarray(offset, offset + field.components));
    return {
      cellId: `${variable.support}-cell-${bestIndex}`,
      cellIndex: bestIndex,
      support: variable.support,
      value,
      distance: Math.sqrt(bestDistance)
    };
  }

  clearCache() {
    this.fieldCache.clear();
    this.geometryCache.clear();
    this.cacheSteps = [];
  }
}
