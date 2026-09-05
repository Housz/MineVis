import { sampleColor } from '../../../../utils/colors.js';

export class UrbanClimateComparisonView {
  constructor(container, dataset, { onSelect = null } = {}) {
    this.container = container;
    this.dataset = dataset;
    this.onSelect = onSelect;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'urban-climate-comparison-canvas';
    container.appendChild(this.canvas);
    this.context = this.canvas.getContext('2d');
    this.abort = new AbortController();
    this.canvas.addEventListener('click', (event) => this.pick(event), { signal: this.abort.signal });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  setModel({ fields = [], labels = [], colormap = 'heat' } = {}) {
    this.fields = fields.filter(Boolean);
    this.labels = labels;
    this.colormap = colormap;
    const values = this.fields.flatMap((field) => Array.from(field.values).filter(Number.isFinite));
    this.min = values.length ? Math.min(...values) : 0;
    this.max = values.length ? Math.max(...values) : 1;
    this.draw();
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(rect.width * ratio);
    this.canvas.height = Math.round(rect.height * ratio);
    this.canvas.style.width = rect.width + 'px';
    this.canvas.style.height = rect.height + 'px';
    this.ratio = ratio;
    this.draw();
  }

  panelRect(index) {
    const width = this.canvas.width / (this.ratio || 1);
    const height = this.canvas.height / (this.ratio || 1);
    const count = Math.max(1, this.fields?.length || 1);
    return { x: index * width / count, y: 0, width: width / count, height };
  }

  draw() {
    if (!this.canvas.width || !this.fields?.length) return;
    const context = this.context;
    const ratio = this.ratio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const cells = this.dataset.getGeometrySupport().cells || [];
    const allX = cells.flatMap((cell) => [cell.bbox[0], cell.bbox[2]]);
    const allZ = cells.flatMap((cell) => [cell.bbox[1], cell.bbox[3]]);
    const minX = Math.min(...allX), maxX = Math.max(...allX);
    const minZ = Math.min(...allZ), maxZ = Math.max(...allZ);
    this.fields.forEach((field, fieldIndex) => {
      const rect = this.panelRect(fieldIndex);
      const scale = Math.min((rect.width - 12) / (maxX - minX), (rect.height - 28) / (maxZ - minZ));
      const offsetX = rect.x + rect.width / 2 - (minX + maxX) * scale / 2;
      const offsetY = 22 + (rect.height - 24) / 2 - (minZ + maxZ) * scale / 2;
      cells.forEach((cell, cellIndex) => {
        const value = field.values[cellIndex];
        if (!Number.isFinite(value)) return;
        const normalized = (value - this.min) / ((this.max - this.min) || 1);
        context.fillStyle = sampleColor(this.colormap, normalized);
        const bbox = cell.bbox;
        context.fillRect(
          offsetX + bbox[0] * scale,
          offsetY + bbox[1] * scale,
          Math.max(1, (bbox[2] - bbox[0]) * scale),
          Math.max(1, (bbox[3] - bbox[1]) * scale)
        );
      });
      context.fillStyle = '#dbe7f3';
      context.font = '10px Segoe UI, sans-serif';
      context.fillText(this.labels[fieldIndex] || field.modelCaseId || '', rect.x + 6, 14);
      if (fieldIndex) {
        context.strokeStyle = 'rgba(148,163,184,.28)';
        context.beginPath();
        context.moveTo(rect.x, 0);
        context.lineTo(rect.x, rect.height);
        context.stroke();
      }
    });
  }

  pick(event) {
    if (!this.fields?.length) return;
    const rect = this.canvas.getBoundingClientRect();
    const panelWidth = rect.width / this.fields.length;
    const fieldIndex = Math.min(this.fields.length - 1, Math.floor((event.clientX - rect.left) / panelWidth));
    this.onSelect?.({ fieldIndex, field: this.fields[fieldIndex] });
  }

  dispose() {
    this.abort.abort();
    this.resizeObserver.disconnect();
    this.canvas.remove();
  }
}
