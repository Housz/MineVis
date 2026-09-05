const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvg(name, attributes = {}) {
  const element = document.createElementNS(SVG_NS, name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

export class PowerNetworkView {
  constructor(container, dataset, { onSelectBus = null, onSelectBranch = null, onBlank = null, onViewportChange = null } = {}) {
    this.container = container;
    this.dataset = dataset;
    this.onSelectBus = onSelectBus;
    this.onSelectBranch = onSelectBranch;
    this.onBlank = onBlank;
    this.onViewportChange = onViewportChange;
    this.scale = 1;
    this.offset = { x: 0, y: 0 };
    this.busElements = new Map();
    this.branchElements = new Map();
    this.busStyle = () => ({ fill: '#38bdf8', stroke: '#dbeafe' });
    this.branchStyle = () => ({ stroke: '#64748b', width: 2, opacity: 0.9, direction: 0 });
    this.showLabels = true;
    this.abort = new AbortController();
    this.build();
  }

  position(busId) {
    return this.dataset.getVisualizationLayout()?.positions?.[busId] || { x: 0, y: 0 };
  }

  build() {
    this.container.classList.add('power-network-view');
    this.svg = createSvg('svg', { class: 'power-network-svg', role: 'img', 'aria-label': 'Power network topology' });
    this.defs = createSvg('defs');
    this.arrow = createSvg('marker', { id: 'power-flow-arrow-' + this.dataset.caseHash.slice(0, 8), viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, orient: 'auto-start-reverse' });
    this.arrow.appendChild(createSvg('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: 'context-stroke' }));
    this.defs.appendChild(this.arrow);
    this.svg.appendChild(this.defs);
    this.viewport = createSvg('g', { class: 'power-network-viewport' });
    this.branchLayer = createSvg('g', { class: 'power-branch-layer' });
    this.busLayer = createSvg('g', { class: 'power-bus-layer' });
    this.viewport.append(this.branchLayer, this.busLayer);
    this.svg.appendChild(this.viewport);
    this.container.appendChild(this.svg);

    this.dataset.listBranches().forEach((branch) => {
      const from = this.position(branch.fromBusId);
      const to = this.position(branch.toBusId);
      const group = createSvg('g', { class: 'power-branch', 'data-branch-id': branch.id });
      const line = createSvg('line', { x1: from.x, y1: from.y, x2: to.x, y2: to.y, class: 'power-branch-line' });
      const hit = createSvg('line', { x1: from.x, y1: from.y, x2: to.x, y2: to.y, class: 'power-branch-hit' });
      group.append(line, hit);
      this.branchLayer.appendChild(group);
      this.branchElements.set(branch.id, { group, line, hit });
    });
    const generators = new Set(this.dataset.listGenerators().filter((row) => Number(row.status) === 1).map((row) => row.busId));
    this.dataset.listBuses().forEach((bus) => {
      const position = this.position(bus.id);
      const group = createSvg('g', { class: 'power-bus', transform: 'translate(' + position.x + ' ' + position.y + ')', 'data-bus-id': bus.id });
      const halo = createSvg('circle', { r: 14, class: 'power-bus-halo' });
      const glyph = createSvg(bus.busType === 'REF' ? 'rect' : 'circle', bus.busType === 'REF'
        ? { x: -7, y: -7, width: 14, height: 14, rx: 2, class: 'power-bus-glyph' }
        : { r: bus.busType === 'PV' ? 7 : 5.5, class: 'power-bus-glyph' });
      const label = createSvg('text', { x: 10, y: -8, class: 'power-bus-label' });
      label.textContent = String(bus.busNumber);
      group.append(halo, glyph, label);
      if (generators.has(bus.id)) {
        const generator = createSvg('circle', { cx: -10, cy: 10, r: 3.5, class: 'power-generator-glyph' });
        group.appendChild(generator);
      }
      this.busLayer.appendChild(group);
      this.busElements.set(bus.id, { group, glyph, halo, label });
    });
    this.installInteraction();
    this.fit();
    this.renderStyles();
  }

  installInteraction() {
    const signal = this.abort.signal;
    this.svg.addEventListener('click', (event) => {
      const bus = event.target.closest?.('[data-bus-id]');
      if (bus) {
        this.onSelectBus?.(this.dataset.getBus(bus.dataset.busId));
        return;
      }
      const branch = event.target.closest?.('[data-branch-id]');
      if (branch) {
        this.onSelectBranch?.(this.dataset.getBranch(branch.dataset.branchId));
        return;
      }
      this.onBlank?.();
    }, { signal });
    this.svg.addEventListener('wheel', (event) => {
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0012);
      this.scale = Math.max(0.35, Math.min(5, this.scale * factor));
      this.applyTransform();
    }, { signal, passive: false });
    this.svg.addEventListener('pointerdown', (event) => {
      if (event.target.closest?.('[data-bus-id],[data-branch-id]')) return;
      this.pan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, ox: this.offset.x, oy: this.offset.y };
      this.svg.setPointerCapture(event.pointerId);
    }, { signal });
    this.svg.addEventListener('pointermove', (event) => {
      if (!this.pan || this.pan.pointerId !== event.pointerId) return;
      this.offset.x = this.pan.ox + event.clientX - this.pan.x;
      this.offset.y = this.pan.oy + event.clientY - this.pan.y;
      this.applyTransform();
    }, { signal });
    const end = (event) => {
      if (this.pan?.pointerId === event.pointerId) this.pan = null;
    };
    this.svg.addEventListener('pointerup', end, { signal });
    this.svg.addEventListener('pointercancel', end, { signal });
  }

  fit() {
    const bounds = this.dataset.getVisualizationLayout()?.bounds || { minX: -400, maxX: 400, minY: -350, maxY: 350 };
    const width = Math.max(1, bounds.maxX - bounds.minX);
    const height = Math.max(1, bounds.maxY - bounds.minY);
    this.svg.setAttribute('viewBox', (bounds.minX - 60) + ' ' + (bounds.minY - 60) + ' ' + (width + 120) + ' ' + (height + 120));
    this.scale = 1;
    this.offset = { x: 0, y: 0 };
    this.applyTransform();
  }

  applyTransform() {
    this.viewport.setAttribute('transform', 'translate(' + this.offset.x + ' ' + this.offset.y + ') scale(' + this.scale + ')');
    this.onViewportChange?.({ scale: this.scale, offset: { ...this.offset } });
  }
  setViewport({ scale, offset } = {}, { silent = false } = {}) {
    if (Number.isFinite(scale)) this.scale = scale;
    if (offset) this.offset = { x: Number(offset.x) || 0, y: Number(offset.y) || 0 };
    this.viewport.setAttribute('transform', 'translate(' + this.offset.x + ' ' + this.offset.y + ') scale(' + this.scale + ')');
    if (!silent) this.onViewportChange?.({ scale: this.scale, offset: { ...this.offset } });
  }


  setEncoding({ busStyle, branchStyle, showLabels } = {}) {
    if (busStyle) this.busStyle = busStyle;
    if (branchStyle) this.branchStyle = branchStyle;
    if (showLabels != null) this.showLabels = Boolean(showLabels);
    this.renderStyles();
  }

  renderStyles() {
    this.dataset.listBuses().forEach((bus) => {
      const style = this.busStyle(bus) || {};
      const element = this.busElements.get(bus.id);
      if (!element) return;
      element.glyph.style.fill = style.fill || '#38bdf8';
      element.glyph.style.stroke = style.stroke || '#dbeafe';
      element.glyph.style.opacity = style.opacity ?? 1;
      element.label.style.display = this.showLabels ? '' : 'none';
    });
    const marker = 'url(#' + this.arrow.id + ')';
    this.dataset.listBranches().forEach((branch) => {
      const style = this.branchStyle(branch) || {};
      const element = this.branchElements.get(branch.id);
      if (!element) return;
      element.line.style.stroke = style.stroke || '#64748b';
      element.line.style.strokeWidth = String(style.width || 2);
      element.line.style.opacity = String(style.opacity ?? 0.9);
      element.line.style.strokeDasharray = style.dashed ? '6 5' : '';
      element.line.setAttribute('marker-end', style.direction > 0 ? marker : '');
      element.line.setAttribute('marker-start', style.direction < 0 ? marker : '');
    });
  }

  setSelection({ busId = null, branchId = null, neighborBusIds = [] } = {}) {
    const neighbors = new Set(neighborBusIds);
    this.busElements.forEach((element, id) => {
      element.group.classList.toggle('selected', id === busId);
      element.group.classList.toggle('neighbor', neighbors.has(id));
    });
    this.branchElements.forEach((element, id) => element.group.classList.toggle('selected', id === branchId));
  }

  dispose() {
    this.abort.abort();
    this.svg?.remove();
  }
}
