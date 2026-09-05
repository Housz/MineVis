export class UrbanNetworkMapView {
  constructor(container, dataset, { onSelect = null } = {}) {
    this.container = container;
    this.dataset = dataset;
    this.onSelect = onSelect;
    this.edges = dataset.listEdges();
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'urban-map-canvas';
    this.canvas.tabIndex = 0;
    container.appendChild(this.canvas);
    this.context = this.canvas.getContext('2d');
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.drag = null;
    this.selectedId = null;
    this.routeIds = new Set();
    this.bounds = dataset.getRenderSupport().bounds || { min: [-1, 0, -1], max: [1, 0, 1] };
    this.basePath = this.buildPath(this.edges);
    this.selectedPath = null;
    this.routePath = null;
    this.buildSpatialIndex();
    this.abort = new AbortController();
    const signal = this.abort.signal;
    this.canvas.addEventListener('wheel', (event) => this.onWheel(event), { passive: false, signal });
    this.canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event), { signal });
    this.canvas.addEventListener('pointermove', (event) => this.onPointerMove(event), { signal });
    this.canvas.addEventListener('pointerup', (event) => this.onPointerUp(event), { signal });
    this.canvas.addEventListener('pointercancel', (event) => this.onPointerCancel(event), { signal });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  buildPath(edges) {
    const path2d = new Path2D();
    edges.forEach((edge) => {
      const path = this.dataset.getPath(edge);
      if (path.length < 2) return;
      path2d.moveTo(path[0].x, path[0].z);
      for (let index = 1; index < path.length; index += 1) {
        path2d.lineTo(path[index].x, path[index].z);
      }
    });
    return path2d;
  }

  buildSpatialIndex() {
    const spanX = Math.max(1, this.bounds.max[0] - this.bounds.min[0]);
    const spanZ = Math.max(1, this.bounds.max[2] - this.bounds.min[2]);
    this.spatialCellSize = Math.max(100, Math.max(spanX, spanZ) / 80);
    this.spatialIndex = new Map();
    this.edgeBounds = new Array(this.edges.length);
    const key = (x, z) => x + ':' + z;
    this.edges.forEach((edge, edgeIndex) => {
      const path = this.dataset.getPath(edge);
      if (!path.length) return;
      let minX = Infinity;
      let minZ = Infinity;
      let maxX = -Infinity;
      let maxZ = -Infinity;
      path.forEach((point) => {
        minX = Math.min(minX, point.x);
        minZ = Math.min(minZ, point.z);
        maxX = Math.max(maxX, point.x);
        maxZ = Math.max(maxZ, point.z);
      });
      this.edgeBounds[edgeIndex] = { minX, minZ, maxX, maxZ };
      const minCellX = Math.floor((minX - this.bounds.min[0]) / this.spatialCellSize);
      const minCellZ = Math.floor((minZ - this.bounds.min[2]) / this.spatialCellSize);
      const maxCellX = Math.floor((maxX - this.bounds.min[0]) / this.spatialCellSize);
      const maxCellZ = Math.floor((maxZ - this.bounds.min[2]) / this.spatialCellSize);
      for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
        for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
          const bucketKey = key(cellX, cellZ);
          const bucket = this.spatialIndex.get(bucketKey) || [];
          bucket.push(edgeIndex);
          this.spatialIndex.set(bucketKey, bucket);
        }
      }
    });
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const height = Math.max(1, Math.round(rect.height * ratio));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.canvas.style.width = rect.width + 'px';
    this.canvas.style.height = rect.height + 'px';
    this.pixelRatio = ratio;
    this.scheduleDraw();
  }

  fitTransform() {
    const width = this.canvas.width / (this.pixelRatio || 1);
    const height = this.canvas.height / (this.pixelRatio || 1);
    const spanX = Math.max(1, this.bounds.max[0] - this.bounds.min[0]);
    const spanZ = Math.max(1, this.bounds.max[2] - this.bounds.min[2]);
    const base = Math.max(0.0001, Math.min((width - 20) / spanX, (height - 20) / spanZ));
    return {
      scale: base * this.scale,
      centerX: (this.bounds.min[0] + this.bounds.max[0]) / 2,
      centerZ: (this.bounds.min[2] + this.bounds.max[2]) / 2,
      width,
      height
    };
  }

  project(x, z) {
    const view = this.fitTransform();
    return [
      (x - view.centerX) * view.scale + view.width / 2 + this.offsetX,
      (z - view.centerZ) * view.scale + view.height / 2 + this.offsetY
    ];
  }

  unproject(x, y) {
    const view = this.fitTransform();
    return {
      x: (x - view.width / 2 - this.offsetX) / view.scale + view.centerX,
      z: (y - view.height / 2 - this.offsetY) / view.scale + view.centerZ
    };
  }

  scheduleDraw() {
    if (this.drawFrame) return;
    this.drawFrame = requestAnimationFrame(() => {
      this.drawFrame = 0;
      this.draw();
    });
  }

  strokeWorldPath(path, color, width, view) {
    if (!path) return;
    const context = this.context;
    context.strokeStyle = color;
    context.lineWidth = width / view.scale;
    context.stroke(path);
  }

  draw() {
    if (!this.canvas.width) return;
    const context = this.context;
    const ratio = this.pixelRatio || 1;
    const view = this.fitTransform();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, view.width, view.height);
    context.save();
    context.translate(view.width / 2 + this.offsetX, view.height / 2 + this.offsetY);
    context.scale(view.scale, view.scale);
    context.translate(-view.centerX, -view.centerZ);
    context.lineJoin = 'round';
    context.lineCap = 'round';
    this.strokeWorldPath(this.basePath, 'rgba(94, 129, 154, 0.54)', 0.7, view);
    this.strokeWorldPath(this.routePath, '#f43f5e', 2.2, view);
    this.strokeWorldPath(this.selectedPath, '#f59e0b', 2.8, view);
    context.restore();
  }

  setSelection(edgeId) {
    this.selectedId = edgeId || null;
    const edge = this.selectedId ? this.dataset.getEdge(this.selectedId) : null;
    this.selectedPath = edge ? this.buildPath([edge]) : null;
    this.scheduleDraw();
  }

  setRoute(edgeIds = []) {
    this.routeIds = new Set(edgeIds);
    const edges = [...this.routeIds].map((id) => this.dataset.getEdge(id)).filter(Boolean);
    this.routePath = edges.length ? this.buildPath(edges) : null;
    this.scheduleDraw();
  }

  candidateEdgeIndexes(position, thresholdWorld) {
    const minCellX = Math.floor((position.x - thresholdWorld - this.bounds.min[0]) / this.spatialCellSize);
    const maxCellX = Math.floor((position.x + thresholdWorld - this.bounds.min[0]) / this.spatialCellSize);
    const minCellZ = Math.floor((position.z - thresholdWorld - this.bounds.min[2]) / this.spatialCellSize);
    const maxCellZ = Math.floor((position.z + thresholdWorld - this.bounds.min[2]) / this.spatialCellSize);
    const result = new Set();
    for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
      for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
        const bucket = this.spatialIndex.get(cellX + ':' + cellZ);
        bucket?.forEach((edgeIndex) => result.add(edgeIndex));
      }
    }
    return result;
  }

  nearestEdge(position, thresholdPixels = 8) {
    const view = this.fitTransform();
    const thresholdWorld = thresholdPixels / view.scale;
    let best = null;
    let bestDistance = thresholdWorld ** 2;
    this.candidateEdgeIndexes(position, thresholdWorld).forEach((edgeIndex) => {
      const bounds = this.edgeBounds[edgeIndex];
      if (!bounds
        || position.x < bounds.minX - thresholdWorld || position.x > bounds.maxX + thresholdWorld
        || position.z < bounds.minZ - thresholdWorld || position.z > bounds.maxZ + thresholdWorld) return;
      const edge = this.edges[edgeIndex];
      const path = this.dataset.getPath(edge);
      for (let index = 1; index < path.length; index += 1) {
        const a = path[index - 1];
        const b = path[index];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const length2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((position.x - a.x) * dx + (position.z - a.z) * dz) / length2));
        const x = a.x + t * dx;
        const z = a.z + t * dz;
        const distance = (position.x - x) ** 2 + (position.z - z) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = edge;
        }
      }
    });
    return best;
  }

  onWheel(event) {
    event.preventDefault();
    const rect = this.canvas.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    const anchor = this.unproject(mouseX, mouseY);
    this.scale = Math.max(0.4, Math.min(20, this.scale * Math.exp(-event.deltaY * 0.001)));
    const view = this.fitTransform();
    this.offsetX = mouseX - ((anchor.x - view.centerX) * view.scale + view.width / 2);
    this.offsetY = mouseY - ((anchor.z - view.centerZ) * view.scale + view.height / 2);
    this.scheduleDraw();
  }

  onPointerDown(event) {
    this.drag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY };
    this.canvas.setPointerCapture(event.pointerId);
  }

  onPointerMove(event) {
    if (!this.drag) return;
    this.offsetX += event.clientX - this.drag.x;
    this.offsetY += event.clientY - this.drag.y;
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;
    this.scheduleDraw();
  }

  onPointerUp(event) {
    if (!this.drag) return;
    const moved = Math.hypot(event.clientX - this.drag.startX, event.clientY - this.drag.startY);
    this.drag = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    if (moved > 4) return;
    const rect = this.canvas.getBoundingClientRect();
    const edge = this.nearestEdge(this.unproject(event.clientX - rect.left, event.clientY - rect.top));
    if (edge) this.onSelect?.(edge);
  }

  onPointerCancel(event) {
    this.drag = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
  }

  dispose() {
    this.abort.abort();
    this.resizeObserver.disconnect();
    if (this.drawFrame) cancelAnimationFrame(this.drawFrame);
    this.canvas.remove();
  }
}
