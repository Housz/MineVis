import { createLucideIcon } from '../LucideIcons.js';
import {
  DEFAULT_SCENE_APPEARANCE,
  SCENE_LIGHTING_PRESETS,
  SceneAppearanceStore
} from '../../scene/SceneAppearanceController.js';

const PRESET_LABELS = Object.freeze({
  'minevis-default': 'MineVis Default',
  'data-color': 'Data Color',
  studio: 'Studio',
  'high-contrast': 'High Contrast',
  custom: 'Custom'
});

const RANGE_DEFINITIONS = Object.freeze([
  { key: 'ambientIntensity', label: 'Ambient', min: 0, max: 4, step: 0.1 },
  { key: 'keyIntensity', label: 'Key', min: 0, max: 12, step: 0.1 },
  { key: 'fillIntensity', label: 'Fill', min: 0, max: 12, step: 0.1 },
  { key: 'azimuth', label: 'Azimuth', min: -180, max: 180, step: 1, suffix: '°' },
  { key: 'elevation', label: 'Elevation', min: -80, max: 80, step: 1, suffix: '°' }
]);

const BACKGROUND_SWATCHES = Object.freeze([
  { label: 'Black', value: '#000000' },
  { label: 'Charcoal', value: '#111821' },
  { label: 'Slate', value: '#273444' },
  { label: 'Light Neutral', value: '#D8DDE3' }
]);

function scopeValue(scope = {}) {
  return {
    graphId: scope.graphId || 'graph',
    workspaceId: scope.workspaceId || 'workspace'
  };
}

function rangeValue(value, definition) {
  if (definition.suffix) return `${Math.round(Number(value) || 0)}${definition.suffix}`;
  return (Number(value) || 0).toFixed(1);
}

export class SceneViewportToolbar {
  constructor({
    container,
    controller,
    store = new SceneAppearanceStore(),
    scope = {},
    isViewHelperVisible = () => true
  } = {}) {
    if (!container || !controller) {
      throw new Error('SceneViewportToolbar requires a container and appearance controller.');
    }
    this.container = container;
    this.controller = controller;
    this.store = store;
    this.scope = scopeValue(scope);
    this.isViewHelperVisible = isViewHelperVisible;
    this.persistenceTimer = 0;
    this.applyingScope = true;
    this.disposed = false;
    this.build();
    this.bind();
    this.unsubscribe = this.controller.subscribe((state) => {
      this.updateControls(state);
      if (!this.applyingScope) this.schedulePersistence();
    }, { immediate: true });
    this.resizeObserver = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => this.updateHelperStatus(this.controller.getState()))
      : null;
    this.resizeObserver?.observe(this.container);
    this.setScope(this.scope);
  }

  build() {
    this.root = document.createElement('div');
    this.root.className = 'scene-viewport-toolbar';
    this.root.dataset.sceneViewportToolbar = '';

    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'runtime-icon-button scene-appearance-button';
    this.button.title = 'Scene appearance';
    this.button.setAttribute('aria-label', 'Scene appearance');
    this.button.setAttribute('aria-expanded', 'false');
    this.button.setAttribute('aria-controls', 'scene-appearance-popover');
    this.button.appendChild(createLucideIcon('sliders-horizontal', { width: 14, height: 14 }));

    this.popover = document.createElement('section');
    this.popover.id = 'scene-appearance-popover';
    this.popover.className = 'scene-appearance-popover';
    this.popover.setAttribute('role', 'dialog');
    this.popover.setAttribute('aria-label', 'Scene appearance settings');
    this.popover.hidden = true;
    this.popover.innerHTML = `
      <header class="scene-appearance-head">
        <strong>Scene Appearance</strong>
        <button type="button" class="runtime-icon-button scene-appearance-close" aria-label="Close scene appearance"></button>
      </header>
      <div class="scene-appearance-body">
        <section class="scene-appearance-section">
          <h3>Background</h3>
          <div class="scene-background-row">
            <div class="scene-background-swatches" role="group" aria-label="Background presets"></div>
            <label class="scene-color-control" title="Custom background color">
              <span>Custom</span>
              <input type="color" data-scene-background-custom value="#000000">
            </label>
          </div>
        </section>
        <section class="scene-appearance-section">
          <h3>Lighting</h3>
          <label class="scene-appearance-field">
            <span>Preset</span>
            <select data-scene-lighting-preset></select>
          </label>
          <details class="scene-lighting-advanced">
            <summary>Advanced Lighting</summary>
            <div class="scene-lighting-advanced-body">
              <label class="scene-appearance-field">
                <span>Reference</span>
                <select data-scene-light-reference>
                  <option value="world">World</option>
                  <option value="camera">Camera</option>
                </select>
              </label>
              <div class="scene-lighting-ranges"></div>
              <p class="scene-appearance-note">Lighting affects lit mesh materials only.</p>
            </div>
          </details>
        </section>
        <section class="scene-appearance-section">
          <h3>View</h3>
          <label class="scene-appearance-toggle-row">
            <span>Show View Helper</span>
            <input type="checkbox" data-scene-view-helper>
          </label>
          <p class="scene-view-helper-status" data-scene-view-helper-status hidden>
            Hidden while the Scene Panel is too small.
          </p>
        </section>
      </div>
      <footer class="scene-appearance-footer">
        <button type="button" class="scene-appearance-reset">Reset Scene Appearance</button>
      </footer>
    `;

    this.closeButton = this.popover.querySelector('.scene-appearance-close');
    this.closeButton.appendChild(createLucideIcon('x', { width: 13, height: 13 }));
    this.swatchHost = this.popover.querySelector('.scene-background-swatches');
    BACKGROUND_SWATCHES.forEach(({ label, value }) => {
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'scene-background-swatch';
      swatch.dataset.sceneBackground = value;
      swatch.style.setProperty('--scene-swatch-color', value);
      swatch.title = `${label} ${value}`;
      swatch.setAttribute('aria-label', `${label} background`);
      this.swatchHost.appendChild(swatch);
    });

    this.presetSelect = this.popover.querySelector('[data-scene-lighting-preset]');
    [...Object.keys(SCENE_LIGHTING_PRESETS), 'custom'].forEach((value) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = PRESET_LABELS[value];
      this.presetSelect.appendChild(option);
    });

    this.rangeInputs = new Map();
    const rangeHost = this.popover.querySelector('.scene-lighting-ranges');
    RANGE_DEFINITIONS.forEach((definition) => {
      const row = document.createElement('label');
      row.className = 'scene-appearance-range-row';
      row.innerHTML = `
        <span>${definition.label}</span>
        <input type="range" min="${definition.min}" max="${definition.max}" step="${definition.step}" data-scene-range="${definition.key}">
        <output></output>
      `;
      rangeHost.appendChild(row);
      this.rangeInputs.set(definition.key, {
        definition,
        input: row.querySelector('input'),
        output: row.querySelector('output')
      });
    });

    this.customColor = this.popover.querySelector('[data-scene-background-custom]');
    this.referenceSelect = this.popover.querySelector('[data-scene-light-reference]');
    this.viewHelperToggle = this.popover.querySelector('[data-scene-view-helper]');
    this.viewHelperStatus = this.popover.querySelector('[data-scene-view-helper-status]');
    this.resetButton = this.popover.querySelector('.scene-appearance-reset');
    this.root.append(this.button, this.popover);
    this.container.appendChild(this.root);
  }

  bind() {
    this.handleDocumentPointerDown = (event) => {
      if (!this.popover.hidden && !this.root.contains(event.target)) this.close();
    };
    this.handleDocumentKeyDown = (event) => {
      if (event.key === 'Escape' && !this.popover.hidden) {
        event.preventDefault();
        this.close({ restoreFocus: true });
      }
    };
    this.button.addEventListener('click', () => this.toggle());
    this.closeButton.addEventListener('click', () => this.close({ restoreFocus: true }));
    this.swatchHost.addEventListener('click', (event) => {
      const swatch = event.target.closest('[data-scene-background]');
      if (swatch) this.controller.setState({ background: swatch.dataset.sceneBackground }, { source: 'background-swatch' });
    });
    this.customColor.addEventListener('input', () => {
      this.controller.setState({ background: this.customColor.value }, { source: 'background-custom' });
    });
    this.presetSelect.addEventListener('change', () => {
      if (this.presetSelect.value !== 'custom') this.controller.setLightingPreset(this.presetSelect.value);
    });
    this.referenceSelect.addEventListener('change', () => {
      this.controller.setState({
        lightingPreset: 'custom',
        lightReference: this.referenceSelect.value
      }, { source: 'lighting-reference' });
    });
    this.rangeInputs.forEach(({ input }, key) => {
      input.addEventListener('input', () => {
        this.controller.setState({
          lightingPreset: 'custom',
          [key]: Number(input.value)
        }, { source: `lighting-${key}` });
      });
    });
    this.viewHelperToggle.addEventListener('change', () => {
      this.controller.setState({
        viewHelperVisible: this.viewHelperToggle.checked
      }, { source: 'view-helper' });
    });
    this.resetButton.addEventListener('click', () => {
      this.store.clear(this.scope);
      this.controller.reset();
    });

    ['pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu'].forEach((type) => {
      this.root.addEventListener(type, (event) => event.stopPropagation());
    });
    this.root.addEventListener('wheel', (event) => event.stopPropagation(), { passive: false });
    document.addEventListener('pointerdown', this.handleDocumentPointerDown, true);
    document.addEventListener('keydown', this.handleDocumentKeyDown);
  }

  setScope(scope) {
    if (this.disposed) return;
    this.flushPersistence();
    this.scope = scopeValue(scope);
    this.applyingScope = true;
    const stored = this.store.load(this.scope);
    this.controller.replaceState(stored || DEFAULT_SCENE_APPEARANCE, {
      source: 'workspace-scope'
    });
    this.updateControls(this.controller.getState());
    this.applyingScope = false;
  }

  updateControls(state) {
    this.customColor.value = state.background;
    this.presetSelect.value = state.lightingPreset;
    this.referenceSelect.value = state.lightReference;
    this.viewHelperToggle.checked = state.viewHelperVisible;
    this.swatchHost.querySelectorAll('[data-scene-background]').forEach((swatch) => {
      const active = swatch.dataset.sceneBackground.toUpperCase() === state.background.toUpperCase();
      swatch.classList.toggle('active', active);
      swatch.setAttribute('aria-pressed', String(active));
    });
    this.rangeInputs.forEach(({ definition, input, output }, key) => {
      input.value = String(state[key]);
      output.value = rangeValue(state[key], definition);
      output.textContent = output.value;
    });
    this.updateHelperStatus(state);
  }

  updateHelperStatus(state) {
    this.viewHelperStatus.hidden = !state.viewHelperVisible || this.isViewHelperVisible();
  }

  toggle() {
    if (this.popover.hidden) this.open();
    else this.close();
  }

  open() {
    this.popover.hidden = false;
    this.button.classList.add('active');
    this.button.setAttribute('aria-expanded', 'true');
  }

  close({ restoreFocus = false } = {}) {
    this.popover.hidden = true;
    this.button.classList.remove('active');
    this.button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) this.button.focus();
  }

  schedulePersistence() {
    if (this.persistenceTimer) clearTimeout(this.persistenceTimer);
    this.persistenceTimer = setTimeout(() => {
      this.persistenceTimer = 0;
      this.store.save(this.scope, this.controller.getState());
    }, 180);
  }

  flushPersistence() {
    if (this.persistenceTimer) {
      clearTimeout(this.persistenceTimer);
      this.persistenceTimer = 0;
      this.store.save(this.scope, this.controller.getState());
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.flushPersistence();
    this.unsubscribe?.();
    this.resizeObserver?.disconnect();
    document.removeEventListener('pointerdown', this.handleDocumentPointerDown, true);
    document.removeEventListener('keydown', this.handleDocumentKeyDown);
    this.root.remove();
  }
}
