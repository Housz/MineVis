import * as THREE from 'three';
import { disposeSceneObject } from '../../shared/SceneLayerUtils.js';

function edgeSegments(dataset, edge) {
  const path = dataset.getPath(edge);
  const positions = [];
  for (let index = 1; index < path.length; index += 1) {
    const a = path[index - 1];
    const b = path[index];
    positions.push(a.x, 0.3, a.z, b.x, 0.3, b.z);
  }
  return positions;
}

export class UrbanNetworkLayer {
  constructor({ dataset, ownerId, color = '#64748b', opacity = 0.9 } = {}) {
    this.dataset = dataset;
    this.ownerId = ownerId;
    this.group = new THREE.Group();
    this.group.name = ownerId + ':urban-network';
    this.baseColor = new THREE.Color(color);
    this.edgeRanges = [];
    this.segmentToEdge = [];
    this.overlayObjects = [];
    const positions = [];
    dataset.listEdges().forEach((edge, edgeIndex) => {
      const values = edgeSegments(dataset, edge);
      const segmentStart = positions.length / 6;
      positions.push(...values);
      const segmentCount = values.length / 6;
      this.edgeRanges[edgeIndex] = { segmentStart, segmentCount };
      for (let index = 0; index < segmentCount; index += 1) this.segmentToEdge.push(edgeIndex);
    });
    const colors = new Float32Array(positions.length);
    for (let index = 0; index < colors.length; index += 3) {
      colors[index] = this.baseColor.r;
      colors[index + 1] = this.baseColor.g;
      colors[index + 2] = this.baseColor.b;
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.material = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false
    });
    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.name = ownerId + ':network-lines';
    this.lines.renderOrder = 8;
    this.group.add(this.lines);
  }

  setEdgeStyles(styleForEdge) {
    const colors = this.geometry.getAttribute('color');
    this.dataset.listEdges().forEach((edge, edgeIndex) => {
      const style = styleForEdge(edge, edgeIndex) || {};
      const color = new THREE.Color(style.color || this.baseColor);
      const visibility = style.visible === false ? 0.08 : Number(style.opacity ?? 1);
      color.lerp(new THREE.Color('#08111c'), Math.max(0, 1 - visibility) * 0.88);
      const range = this.edgeRanges[edgeIndex];
      for (let segment = range.segmentStart; segment < range.segmentStart + range.segmentCount; segment += 1) {
        for (let vertex = 0; vertex < 2; vertex += 1) {
          const offset = (segment * 2 + vertex) * 3;
          colors.array[offset] = color.r;
          colors.array[offset + 1] = color.g;
          colors.array[offset + 2] = color.b;
        }
      }
    });
    colors.needsUpdate = true;
  }

  buildOverlay(edgeIds, color, y = 0.7, kind = 'generic') {
    const positions = [];
    for (const edgeId of edgeIds || []) {
      const edge = this.dataset.getEdge(edgeId);
      if (!edge) continue;
      const values = edgeSegments(this.dataset, edge);
      for (let index = 1; index < values.length; index += 3) {
        if (index % 3 === 1) values[index] = y;
      }
      positions.push(...values);
    }
    if (!positions.length) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1, depthTest: false });
    const line = new THREE.LineSegments(geometry, material);
    line.renderOrder = 30;
    line.userData.overlayKind = kind;
    this.group.add(line);
    this.overlayObjects.push(line);
    return line;
  }

  clearOverlays(kind = null) {
    const removed = kind
      ? this.overlayObjects.filter((object) => object.userData.overlayKind === kind)
      : this.overlayObjects.slice();
    this.overlayObjects = kind
      ? this.overlayObjects.filter((object) => object.userData.overlayKind !== kind)
      : [];
    removed.forEach((object) => {
      this.group.remove(object);
      disposeSceneObject(object);
    });
  }

  setSelection(edgeIds = [], primaryId = null) {
    this.clearOverlays('selection');
    const secondary = edgeIds.filter((id) => id !== primaryId);
    this.buildOverlay(secondary, '#38bdf8', 0.65, 'selection');
    if (primaryId) this.buildOverlay([primaryId], '#f59e0b', 0.85, 'selection');
  }

  setRoute(edgeIds = [], color = '#f43f5e') {
    this.setRouteLayers([{ edgeIds, color, y: 1.0 }]);
  }

  setRouteLayers(routes = []) {
    this.clearOverlays('route');
    routes.forEach(({ edgeIds, color = '#f43f5e', y = 1.0 }) => {
      this.buildOverlay(edgeIds, color, y, 'route');
    });
  }

  resolvePick(hit) {
    const segmentIndex = Math.floor(Number(hit.index ?? 0) / 2);
    const edgeIndex = this.segmentToEdge[segmentIndex] ?? this.segmentToEdge[Number(hit.index ?? 0)];
    const edge = this.dataset.listEdges()[edgeIndex];
    return edge ? { type: 'urbanRoadSegment', id: edge.id, edge, position: hit.point } : null;
  }

  setVisible(value) { this.group.visible = Boolean(value); }
  setOpacity(value) { this.material.opacity = Number(value); }

  dispose() {
    this.group.removeFromParent();
    disposeSceneObject(this.group);
    this.overlayObjects = [];
  }
}
