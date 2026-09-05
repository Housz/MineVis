import * as THREE from 'three';
import { sampleColor } from '../../../../utils/colors.js';
import { disposeSceneObject } from '../../shared/SceneLayerUtils.js';

function finiteRange(values) {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values || []) {
    if (!Number.isFinite(value)) continue;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  return Number.isFinite(min) ? { min, max } : { min: 0, max: 1 };
}

export class UrbanMicroclimateLayer {
  constructor({ dataset, ownerId, opacity = 0.88, maxAirSamples = 5000 } = {}) {
    this.dataset = dataset;
    this.ownerId = ownerId;
    this.opacity = opacity;
    this.maxAirSamples = maxAirSamples;
    this.group = new THREE.Group();
    this.group.name = ownerId + ':urban-microclimate';
  }

  async initialize() {
    const [surface, air] = await Promise.all([
      this.dataset.getSurfaceGeometry(),
      this.dataset.getAirGeometry()
    ]);
    this.surfaceGeometryData = surface;
    this.airGeometryData = air;
    const surfacePositions = new Float32Array(surface.cellCount * 9);
    for (let cell = 0; cell < surface.cellCount; cell += 1) {
      for (let vertex = 0; vertex < 3; vertex += 1) {
        const sourceIndex = surface.cells[cell * 3 + vertex] * 3;
        surfacePositions.set(surface.positions.subarray(sourceIndex, sourceIndex + 3), cell * 9 + vertex * 3);
      }
    }
    const surfaceColors = new Float32Array(surfacePositions.length);
    surfaceColors.fill(0.35);
    this.surfaceGeometry = new THREE.BufferGeometry();
    this.surfaceGeometry.setAttribute('position', new THREE.BufferAttribute(surfacePositions, 3));
    this.surfaceGeometry.setAttribute('color', new THREE.BufferAttribute(surfaceColors, 3));
    this.surfaceMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: this.opacity,
      side: THREE.DoubleSide, depthWrite: false
    });
    this.surfaceMesh = new THREE.Mesh(this.surfaceGeometry, this.surfaceMaterial);
    this.surfaceMesh.renderOrder = 4;
    this.group.add(this.surfaceMesh);

    this.airStride = Math.max(1, Math.ceil(air.cellCount / this.maxAirSamples));
    this.airCellIndices = [];
    const airPositions = [];
    for (let cell = 0; cell < air.cellCount; cell += this.airStride) {
      this.airCellIndices.push(cell);
      airPositions.push(
        air.centroids[cell * 3],
        air.centroids[cell * 3 + 1],
        air.centroids[cell * 3 + 2]
      );
    }
    this.originalAirPositions = new Float32Array(airPositions);
    const airColors = new Float32Array(airPositions.length);
    airColors.fill(0.55);
    this.airGeometry = new THREE.BufferGeometry();
    this.airGeometry.setAttribute('position', new THREE.BufferAttribute(this.originalAirPositions.slice(), 3));
    this.airGeometry.setAttribute('color', new THREE.BufferAttribute(airColors, 3));
    this.airMaterial = new THREE.PointsMaterial({
      size: 2.4, sizeAttenuation: true, vertexColors: true,
      transparent: true, opacity: this.opacity, depthWrite: false
    });
    this.airPoints = new THREE.Points(this.airGeometry, this.airMaterial);
    this.airPoints.visible = false;
    this.airPoints.renderOrder = 7;
    this.group.add(this.airPoints);
    return this;
  }

  applySurfaceField(field, { colormap = 'heat', range = null } = {}) {
    if (!field || !this.surfaceMesh) return;
    const resolved = range || finiteRange(field.values);
    const colors = this.surfaceGeometry.getAttribute('color');
    for (let cell = 0; cell < this.surfaceGeometryData.cellCount; cell += 1) {
      const value = field.values[cell];
      const color = Number.isFinite(value)
        ? new THREE.Color(sampleColor(colormap, (value - resolved.min) / ((resolved.max - resolved.min) || 1)))
        : new THREE.Color('#344252');
      for (let vertex = 0; vertex < 3; vertex += 1) {
        const offset = cell * 9 + vertex * 3;
        colors.array[offset] = color.r;
        colors.array[offset + 1] = color.g;
        colors.array[offset + 2] = color.b;
      }
    }
    colors.needsUpdate = true;
    this.surfaceMesh.visible = true;
    this.airPoints.visible = false;
    this.clearWind();
  }

  applyAirField(field, { colormap = 'heat', range = null, slice = null } = {}) {
    if (!field || !this.airPoints) return;
    const resolved = range || finiteRange(field.values);
    const colors = this.airGeometry.getAttribute('color');
    const positions = this.airGeometry.getAttribute('position');
    this.airCellIndices.forEach((cell, index) => {
      const value = field.values[cell];
      const sourceOffset = index * 3;
      const axisIndex = slice?.axis === 'x' ? 0 : slice?.axis === 'z' ? 2 : 1;
      const inside = !slice || Math.abs(this.originalAirPositions[sourceOffset + axisIndex] - slice.value) <= slice.thickness / 2;
      const color = Number.isFinite(value) && inside
        ? new THREE.Color(sampleColor(colormap, (value - resolved.min) / ((resolved.max - resolved.min) || 1)))
        : new THREE.Color('#1b2836');
      positions.array[sourceOffset] = this.originalAirPositions[sourceOffset];
      positions.array[sourceOffset + 1] = this.originalAirPositions[sourceOffset + 1];
      positions.array[sourceOffset + 2] = this.originalAirPositions[sourceOffset + 2];
      colors.array[sourceOffset] = color.r;
      colors.array[sourceOffset + 1] = color.g;
      colors.array[sourceOffset + 2] = color.b;
    });
    positions.needsUpdate = true;
    colors.needsUpdate = true;
    this.surfaceMesh.visible = false;
    this.airPoints.visible = true;
    this.clearWind();
  }

  applyWindField(field, { scale = 2, slice = null } = {}) {
    this.clearWind();
    if (!field) return;
    const positions = [];
    this.airCellIndices.forEach((cell, index) => {
      const centerOffset = index * 3;
      const valueOffset = cell * 3;
      const axisIndex = slice?.axis === 'x' ? 0 : slice?.axis === 'z' ? 2 : 1;
      const inside = !slice || Math.abs(this.originalAirPositions[centerOffset + axisIndex] - slice.value) <= slice.thickness / 2;
      if (!inside) return;
      const x = this.originalAirPositions[centerOffset];
      const y = this.originalAirPositions[centerOffset + 1];
      const z = this.originalAirPositions[centerOffset + 2];
      const vx = field.values[valueOffset];
      const vy = field.values[valueOffset + 2];
      const vz = -field.values[valueOffset + 1];
      if (![vx, vy, vz].every(Number.isFinite)) return;
      positions.push(x, y, z, x + vx * scale, y + vy * scale, z + vz * scale);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({ color: '#38bdf8', transparent: true, opacity: this.opacity, depthWrite: false });
    this.windLines = new THREE.LineSegments(geometry, material);
    this.windLines.renderOrder = 9;
    this.group.add(this.windLines);
    this.surfaceMesh.visible = false;
    this.airPoints.visible = false;
  }

  clearWind() {
    if (!this.windLines) return;
    this.group.remove(this.windLines);
    disposeSceneObject(this.windLines);
    this.windLines = null;
  }

  resolvePick(hit) {
    if (hit.object === this.surfaceMesh) {
      const cellIndex = Number(hit.faceIndex ?? -1);
      return cellIndex >= 0
        ? { type: 'microclimateCell', id: 'surface-cell-' + cellIndex, cellIndex, support: 'surface', position: hit.point }
        : null;
    }
    if (hit.object === this.airPoints) {
      const cellIndex = this.airCellIndices[Number(hit.index ?? -1)];
      return Number.isInteger(cellIndex)
        ? { type: 'microclimateCell', id: 'air-cell-' + cellIndex, cellIndex, support: 'air', position: hit.point }
        : null;
    }
    return null;
  }

  setVisible(value) { this.group.visible = Boolean(value); }
  setOpacity(value) {
    this.opacity = Number(value);
    if (this.surfaceMaterial) this.surfaceMaterial.opacity = this.opacity;
    if (this.airMaterial) this.airMaterial.opacity = this.opacity;
    if (this.windLines) this.windLines.material.opacity = this.opacity;
  }

  dispose() {
    this.clearWind();
    this.group.removeFromParent();
    disposeSceneObject(this.group);
  }
}
