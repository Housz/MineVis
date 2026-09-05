import * as THREE from 'three';
import { disposeSceneObject } from '../../shared/SceneLayerUtils.js';

export class UrbanClimateGridLayer {
  constructor({ dataset, ownerId, opacity = 0.76 } = {}) {
    this.dataset = dataset;
    this.group = new THREE.Group();
    this.group.name = ownerId + ':urban-climate-grid';
    const cells = dataset.getGeometrySupport().cells || [];
    const positions = new Float32Array(cells.length * 18);
    const colors = new Float32Array(cells.length * 18);
    cells.forEach((cell, index) => {
      const [minX, minZ, maxX, maxZ] = cell.bbox;
      const values = [
        minX, 0, minZ, maxX, 0, minZ, maxX, 0, maxZ,
        minX, 0, minZ, maxX, 0, maxZ, minX, 0, maxZ
      ];
      positions.set(values, index * 18);
      for (let offset = 0; offset < 18; offset += 3) {
        colors[index * 18 + offset] = 0.18;
        colors[index * 18 + offset + 1] = 0.31;
        colors[index * 18 + offset + 2] = 0.42;
      }
    });
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.renderOrder = 2;
    this.group.add(this.mesh);
  }

  setCellStyles(styleForCell) {
    const colors = this.geometry.getAttribute('color');
    const cells = this.dataset.getGeometrySupport().cells || [];
    cells.forEach((cell, index) => {
      const style = styleForCell(cell, index) || {};
      const color = new THREE.Color(style.color || '#475569');
      const visibility = style.visible === false ? 0.06 : Number(style.opacity ?? 1);
      color.lerp(new THREE.Color('#07101b'), Math.max(0, 1 - visibility) * 0.9);
      for (let vertex = 0; vertex < 6; vertex += 1) {
        const offset = (index * 6 + vertex) * 3;
        colors.array[offset] = color.r;
        colors.array[offset + 1] = color.g;
        colors.array[offset + 2] = color.b;
      }
    });
    colors.needsUpdate = true;
  }

  resolvePick(hit) {
    const cellIndex = Math.floor(Number(hit.faceIndex ?? -1) / 2);
    const cell = this.dataset.getGeometrySupport().cells?.[cellIndex];
    return cell ? { type: 'urbanClimateCell', id: cell.id, cellIndex, cell, position: hit.point } : null;
  }

  setVisible(value) { this.group.visible = Boolean(value); }
  setOpacity(value) { this.material.opacity = Number(value); }

  dispose() {
    this.group.removeFromParent();
    disposeSceneObject(this.group);
  }
}
