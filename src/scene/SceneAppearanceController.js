import * as THREE from 'three';

const STORAGE_VERSION = 1;
const DEFAULT_BACKGROUND = '#000000';

export const SCENE_LIGHTING_PRESETS = Object.freeze({
  'minevis-default': Object.freeze({
    lightReference: 'world',
    ambientIntensity: 3,
    keyIntensity: 10,
    fillIntensity: 10,
    azimuth: 45,
    elevation: 35
  }),
  'data-color': Object.freeze({
    lightReference: 'world',
    ambientIntensity: 2.2,
    keyIntensity: 1.2,
    fillIntensity: 0.6,
    azimuth: 45,
    elevation: 35
  }),
  studio: Object.freeze({
    lightReference: 'camera',
    ambientIntensity: 1.2,
    keyIntensity: 7.5,
    fillIntensity: 2.5,
    azimuth: -35,
    elevation: 45
  }),
  'high-contrast': Object.freeze({
    lightReference: 'world',
    ambientIntensity: 0.6,
    keyIntensity: 10,
    fillIntensity: 0.8,
    azimuth: 45,
    elevation: 30
  })
});

export const DEFAULT_SCENE_APPEARANCE = Object.freeze({
  version: STORAGE_VERSION,
  background: DEFAULT_BACKGROUND,
  lightingPreset: 'minevis-default',
  ...SCENE_LIGHTING_PRESETS['minevis-default'],
  viewHelperVisible: true
});

function clamp(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function normalizeBackground(value) {
  const color = String(value || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toUpperCase();
  return DEFAULT_BACKGROUND;
}

function stateEquals(left, right) {
  return Object.keys(DEFAULT_SCENE_APPEARANCE).every((key) => left?.[key] === right?.[key]);
}

export function normalizeSceneAppearance(value = {}) {
  const lightingPreset = Object.prototype.hasOwnProperty.call(SCENE_LIGHTING_PRESETS, value.lightingPreset)
    ? value.lightingPreset
    : value.lightingPreset === 'custom'
      ? 'custom'
      : DEFAULT_SCENE_APPEARANCE.lightingPreset;
  return {
    version: STORAGE_VERSION,
    background: normalizeBackground(value.background),
    lightingPreset,
    lightReference: value.lightReference === 'camera' ? 'camera' : 'world',
    ambientIntensity: clamp(value.ambientIntensity, 0, 4, DEFAULT_SCENE_APPEARANCE.ambientIntensity),
    keyIntensity: clamp(value.keyIntensity, 0, 12, DEFAULT_SCENE_APPEARANCE.keyIntensity),
    fillIntensity: clamp(value.fillIntensity, 0, 12, DEFAULT_SCENE_APPEARANCE.fillIntensity),
    azimuth: clamp(value.azimuth, -180, 180, DEFAULT_SCENE_APPEARANCE.azimuth),
    elevation: clamp(value.elevation, -80, 80, DEFAULT_SCENE_APPEARANCE.elevation),
    viewHelperVisible: value.viewHelperVisible !== false
  };
}

export function sceneLightDirection(azimuth, elevation, target = new THREE.Vector3()) {
  const azimuthRadians = THREE.MathUtils.degToRad(azimuth);
  const elevationRadians = THREE.MathUtils.degToRad(elevation);
  const horizontal = Math.cos(elevationRadians);
  return target.set(
    horizontal * Math.cos(azimuthRadians),
    Math.sin(elevationRadians),
    horizontal * Math.sin(azimuthRadians)
  ).normalize();
}

export class SceneAppearanceStore {
  constructor(prefix = 'minevis.preview.scene-appearance.v1', storage = globalThis.localStorage) {
    this.prefix = prefix;
    this.storage = storage;
  }

  key({ graphId = 'graph', workspaceId = 'workspace' } = {}) {
    return `${this.prefix}:${graphId}:${workspaceId}`;
  }

  load(scope) {
    try {
      const raw = this.storage?.getItem?.(this.key(scope));
      return raw ? normalizeSceneAppearance(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  save(scope, state) {
    try {
      this.storage?.setItem?.(this.key(scope), JSON.stringify(normalizeSceneAppearance(state)));
      return true;
    } catch {
      return false;
    }
  }

  clear(scope) {
    try {
      this.storage?.removeItem?.(this.key(scope));
      return true;
    } catch {
      return false;
    }
  }
}

export class SceneAppearanceController {
  constructor({
    scene,
    camera,
    controls,
    requestRender = () => {}
  } = {}) {
    if (!scene || !camera || !controls) {
      throw new Error('SceneAppearanceController requires scene, camera, and controls.');
    }
    this.scene = scene;
    this.camera = camera;
    this.controls = controls;
    this.requestRender = requestRender;
    this.state = normalizeSceneAppearance(DEFAULT_SCENE_APPEARANCE);
    this.listeners = new Set();
    this.lightObjects = null;
    this.lastCameraQuaternion = new THREE.Quaternion();
    this.lastTarget = new THREE.Vector3();
    this.direction = new THREE.Vector3();
    this.initialized = false;
    this.disposed = false;
    this.applyBackground();
  }

  initializeLights() {
    if (this.lightObjects || this.disposed) return this.lightObjects;
    const group = new THREE.Group();
    group.name = 'minevis-scene-lighting';
    const ambient = new THREE.AmbientLight(0xffffff, this.state.ambientIntensity);
    ambient.name = 'minevis-ambient-light';
    const key = new THREE.DirectionalLight(0xffffff, this.state.keyIntensity);
    key.name = 'minevis-key-light';
    const fill = new THREE.DirectionalLight(0xffffff, this.state.fillIntensity);
    fill.name = 'minevis-fill-light';
    const keyTarget = new THREE.Object3D();
    keyTarget.name = 'minevis-key-light-target';
    const fillTarget = new THREE.Object3D();
    fillTarget.name = 'minevis-fill-light-target';
    key.target = keyTarget;
    fill.target = fillTarget;
    group.add(ambient, key, fill, keyTarget, fillTarget);
    this.scene.add(group);
    this.lightObjects = { group, ambient, key, fill, keyTarget, fillTarget };
    this.initialized = true;
    this.applyLighting(true);
    return this.lightObjects;
  }

  getState() {
    return { ...this.state };
  }

  subscribe(listener, { immediate = false } = {}) {
    this.listeners.add(listener);
    if (immediate) listener(this.getState(), { source: 'initial' });
    return () => this.listeners.delete(listener);
  }

  notify(source) {
    const snapshot = this.getState();
    this.listeners.forEach((listener) => listener(snapshot, { source }));
  }

  replaceState(value, { source = 'replace', notify = true } = {}) {
    if (this.disposed) return false;
    const next = normalizeSceneAppearance(value);
    if (stateEquals(this.state, next)) return false;
    this.state = next;
    this.apply();
    if (notify) this.notify(source);
    return true;
  }

  setState(patch, { source = 'update', notify = true } = {}) {
    return this.replaceState({ ...this.state, ...patch }, { source, notify });
  }

  setLightingPreset(presetId, options = {}) {
    const preset = SCENE_LIGHTING_PRESETS[presetId];
    if (!preset) return false;
    return this.setState({
      lightingPreset: presetId,
      ...preset
    }, { source: 'lighting-preset', ...options });
  }

  reset(options = {}) {
    return this.replaceState(DEFAULT_SCENE_APPEARANCE, { source: 'reset', ...options });
  }

  apply() {
    this.applyBackground();
    this.applyLighting(true);
    this.requestRender(350);
  }

  applyBackground() {
    if (!(this.scene.background instanceof THREE.Color)) {
      this.scene.background = new THREE.Color(this.state.background);
    } else {
      this.scene.background.set(this.state.background);
    }
  }

  applyLighting(force = false) {
    const lights = this.initializeLights();
    if (!lights) return;
    lights.ambient.intensity = this.state.ambientIntensity;
    lights.key.intensity = this.state.keyIntensity;
    lights.fill.intensity = this.state.fillIntensity;
    this.syncToView(force);
  }

  syncToView(force = false) {
    const lights = this.lightObjects;
    if (!lights) return false;
    const cameraChanged = !this.lastCameraQuaternion.equals(this.camera.quaternion);
    const targetChanged = !this.lastTarget.equals(this.controls.target);
    if (!force && !targetChanged && (this.state.lightReference !== 'camera' || !cameraChanged)) return false;

    sceneLightDirection(this.state.azimuth, this.state.elevation, this.direction);
    if (this.state.lightReference === 'camera') this.direction.applyQuaternion(this.camera.quaternion).normalize();

    lights.keyTarget.position.copy(this.controls.target);
    lights.fillTarget.position.copy(this.controls.target);
    lights.key.position.copy(this.controls.target).addScaledVector(this.direction, 1000);
    lights.fill.position.copy(this.controls.target).addScaledVector(this.direction, -600);
    lights.keyTarget.updateMatrixWorld();
    lights.fillTarget.updateMatrixWorld();
    this.lastCameraQuaternion.copy(this.camera.quaternion);
    this.lastTarget.copy(this.controls.target);
    return true;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.listeners.clear();
    if (this.lightObjects?.group) this.scene.remove(this.lightObjects.group);
    this.lightObjects = null;
  }
}
