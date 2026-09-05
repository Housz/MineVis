import { BaseSemanticDataset } from '../../semantics/BaseSemanticDataset.js';

export class UrbanClimateProjectionDataset extends BaseSemanticDataset {
  constructor({
    manifest = {},
    values = new Float32Array(),
    quality = {},
    contract = null,
    templates = {},
    roleMapping = {},
    validation = null,
    source = null,
    adaptorResults = null
  } = {}) {
    super({
      type: 'UrbanClimateProjectionDataset',
      semanticClass: contract?.class || 'UrbanClimateProjection',
      taxonomyId: 'urban-climate',
      contract,
      templates,
      roleMapping,
      validation,
      source,
      adaptorResults,
      metadata: { crs: manifest.crs, origin: manifest.origin }
    });
    this.manifest = manifest;
    this.values = values;
    this.quality = quality;
    this.modelCases = manifest.modelCases || [];
    this.variables = manifest.variables || [];
    this.fieldDescriptors = manifest.fields || [];
    this.fieldMap = new Map(this.fieldDescriptors.map((field) => [
      `${field.modelCaseId}:${field.variableId}`, field
    ]));
  }

  listModelCases() { return this.modelCases; }
  listVariables() { return this.variables; }
  getModelCase(id) { return this.modelCases.find((item) => item.id === String(id)) || null; }
  getVariable(id) { return this.variables.find((item) => item.id === String(id)) || null; }

  getField(modelCaseId, variableId) {
    const descriptor = this.fieldMap.get(`${modelCaseId}:${variableId}`);
    if (!descriptor) return null;
    return {
      ...descriptor,
      values: this.values.subarray(descriptor.offset, descriptor.offset + descriptor.count),
      variable: this.getVariable(variableId),
      modelCase: this.getModelCase(modelCaseId)
    };
  }

  getDifference(caseA, caseB, variableId) {
    const left = this.getField(caseA, variableId);
    const right = this.getField(caseB, variableId);
    if (!left || !right || left.count !== right.count) return null;
    const values = new Float32Array(left.count);
    const support = new Uint8Array(left.count);
    let validCount = 0;
    let supportDifferenceCount = 0;
    for (let index = 0; index < left.count; index += 1) {
      const a = left.values[index];
      const b = right.values[index];
      const validA = Number.isFinite(a);
      const validB = Number.isFinite(b);
      if (validA && validB) {
        values[index] = b - a;
        support[index] = 3;
        validCount += 1;
      } else {
        values[index] = Number.NaN;
        support[index] = (validA ? 1 : 0) | (validB ? 2 : 0);
        if (validA !== validB) supportDifferenceCount += 1;
      }
    }
    return {
      modelCaseA: caseA,
      modelCaseB: caseB,
      variableId,
      values,
      support,
      count: values.length,
      validCount,
      supportDifferenceCount,
      unit: left.unit
    };
  }

  sampleAtPoint(position, modelCaseId, variableId) {
    const field = this.getField(modelCaseId, variableId);
    const grid = this.manifest.grid || {};
    if (!field || !position) return null;
    let cellIndex = -1;
    if (Array.isArray(grid.cells)) {
      const x = Number(position.x);
      const z = Number(position.z);
      cellIndex = grid.cells.findIndex((cell) => {
        const bbox = cell.bbox || [];
        return x >= bbox[0] && x <= bbox[2] && z >= bbox[1] && z <= bbox[3];
      });
    } else if (grid.width && grid.height) {
      const worldOrigin = this.manifest.origin || [0, 0];
      const column = Math.round((Number(position.x) + worldOrigin[0] - grid.x0) / grid.dx);
      const row = Math.round((-Number(position.z) + worldOrigin[1] - grid.y0) / grid.dy);
      if (column >= 0 && row >= 0 && column < grid.width && row < grid.height) cellIndex = row * grid.width + column;
    }
    if (cellIndex < 0) return null;
    const value = field.values[cellIndex];
    return Number.isFinite(value)
      ? { cellIndex, cellId: `climate-cell-${cellIndex}`, value, field }
      : null;
  }

  getCoverage(modelCaseId, variableId) {
    const field = this.getField(modelCaseId, variableId);
    if (!field) return { valid: 0, total: 0, fraction: 0 };
    let valid = 0;
    for (const value of field.values) if (Number.isFinite(value)) valid += 1;
    return { valid, total: field.count, fraction: field.count ? valid / field.count : 0 };
  }

  getGeometrySupport() {
    const grid = this.manifest.grid || {};
    return {
      form: Array.isArray(grid.cells) ? 'PolygonGrid' : 'RegularGrid',
      ...grid,
      cellCount: Number(grid.cellCount || grid.cells?.length)
        || Number(grid.width || 0) * Number(grid.height || 0),
      crs: this.manifest.crs,
      origin: this.manifest.origin
    };
  }
}
