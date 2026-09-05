import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  DEFAULT_SCENE_APPEARANCE,
  SceneAppearanceController,
  SceneAppearanceStore,
  normalizeSceneAppearance,
  sceneLightDirection
} from '../../src/scene/SceneAppearanceController.js';

function createController() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
  camera.position.set(0, 0, 10);
  camera.lookAt(0, 0, 0);
  const controls = { target: new THREE.Vector3() };
  const requestRender = vi.fn();
  return {
    scene,
    camera,
    controls,
    requestRender,
    controller: new SceneAppearanceController({ scene, camera, controls, requestRender })
  };
}

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key)
  };
}

describe('SceneAppearanceController', () => {
  it('normalizes persisted values and clamps unsafe ranges', () => {
    expect(normalizeSceneAppearance({
      background: '#12abef',
      lightingPreset: 'custom',
      lightReference: 'camera',
      ambientIntensity: 99,
      keyIntensity: -2,
      fillIntensity: '4.5',
      azimuth: 400,
      elevation: -100,
      viewHelperVisible: false
    })).toEqual({
      version: 1,
      background: '#12ABEF',
      lightingPreset: 'custom',
      lightReference: 'camera',
      ambientIntensity: 4,
      keyIntensity: 0,
      fillIntensity: 4.5,
      azimuth: 180,
      elevation: -80,
      viewHelperVisible: false
    });
  });

  it('creates one reusable light kit and preserves the MineVis default values', () => {
    const { scene, controller } = createController();
    const first = controller.initializeLights();
    const second = controller.initializeLights();

    expect(second).toBe(first);
    expect(scene.children.filter((item) => item.name === 'minevis-scene-lighting')).toHaveLength(1);
    expect(first.ambient.intensity).toBe(DEFAULT_SCENE_APPEARANCE.ambientIntensity);
    expect(first.key.intensity).toBe(DEFAULT_SCENE_APPEARANCE.keyIntensity);
    expect(first.fill.intensity).toBe(DEFAULT_SCENE_APPEARANCE.fillIntensity);
    expect(scene.background.getHexString()).toBe('000000');

    const expectedDirection = sceneLightDirection(45, 35);
    const actualDirection = first.key.position.clone().sub(first.keyTarget.position).normalize();
    expect(actualDirection.distanceTo(expectedDirection)).toBeLessThan(1e-8);
  });

  it('applies presets and only follows camera rotation in camera-reference mode', () => {
    const { camera, controller } = createController();
    const lights = controller.initializeLights();
    controller.setLightingPreset('studio');
    const before = lights.key.position.clone();

    camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    expect(controller.syncToView()).toBe(true);
    expect(lights.key.position.distanceTo(before)).toBeGreaterThan(1);
    expect(controller.getState().lightReference).toBe('camera');
    expect(controller.getState().keyIntensity).toBe(7.5);

    controller.setLightingPreset('minevis-default');
    const worldPosition = lights.key.position.clone();
    camera.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 3);
    expect(controller.syncToView()).toBe(false);
    expect(lights.key.position.distanceTo(worldPosition)).toBeLessThan(1e-8);
  });

  it('updates background and removes its light kit on disposal', () => {
    const { scene, requestRender, controller } = createController();
    controller.initializeLights();
    controller.setState({ background: '#273444', viewHelperVisible: false });
    expect(scene.background.getHexString()).toBe('273444');
    expect(controller.getState().viewHelperVisible).toBe(false);
    expect(requestRender).toHaveBeenCalled();

    controller.dispose();
    expect(scene.children.some((item) => item.name === 'minevis-scene-lighting')).toBe(false);
  });
});

describe('SceneAppearanceStore', () => {
  it('isolates appearance state by graph and workspace', () => {
    const store = new SceneAppearanceStore('test.scene', memoryStorage());
    const left = { graphId: 'graph-a', workspaceId: 'left' };
    const right = { graphId: 'graph-a', workspaceId: 'right' };
    store.save(left, { ...DEFAULT_SCENE_APPEARANCE, background: '#111821' });
    store.save(right, { ...DEFAULT_SCENE_APPEARANCE, background: '#D8DDE3' });

    expect(store.load(left).background).toBe('#111821');
    expect(store.load(right).background).toBe('#D8DDE3');
    store.clear(left);
    expect(store.load(left)).toBeNull();
    expect(store.load(right).background).toBe('#D8DDE3');
  });
});
