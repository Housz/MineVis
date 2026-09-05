export class UrbanSpatialOperatorBase {
  constructor(nodeModel, inputs = {}) {
    this.nodeModel = nodeModel;
    this.inputs = inputs;
    this.id = nodeModel.id;
    this.functionId = this.id;
    this.params = { ...(nodeModel.params || {}) };
    this.disposers = [];
    this.panels = [];
    this.layers = [];
  }

  attachSpatial({ sceneManager, context, contributionRegistry, functionId }) {
    this.sceneManager = sceneManager;
    this.context = context;
    this.contributionRegistry = contributionRegistry;
    this.functionId = functionId ?? this.id;
  }

  track(disposer) {
    if (typeof disposer === 'function') this.disposers.push(disposer);
    return disposer;
  }

  addLayer(layer, { focus = false } = {}) {
    this.layers.push(layer);
    this.sceneManager.scene.add(layer.group);
    if (focus) this.sceneManager.focusOnObject?.(layer.group);
    return layer;
  }

  registerContribution(item) {
    this.contributionRegistry.register({
      ownerId: this.id,
      functionId: this.functionId,
      visible: true,
      opacity: 1,
      ...item
    });
  }

  registerLayerContribution({ id, label, layer, objectSystem, semanticRole = 'state' }) {
    this.registerContribution({
      id,
      label,
      type: 'scene-layer',
      contributionKind: 'layer',
      semanticRole,
      objectSystem,
      host: 'main-3d-scene',
      show: () => layer.setVisible(true),
      hide: () => layer.setVisible(false),
      setOpacity: (value) => layer.setOpacity(value),
      focus: () => this.sceneManager.focusOnObject?.(layer.group),
      cleanup: () => layer.dispose()
    });
  }

  registerPanelContribution({
    id,
    label,
    element,
    kind = 'panel',
    semanticRole = 'detail',
    objectSystem = 'urban',
    region = 'right',
    profile = 'table',
    size = {}
  }) {
    this.panels.push(element);
    this.registerContribution({
      id,
      label,
      type: kind,
      contributionKind: kind,
      semanticRole,
      objectSystem,
      host: region === 'bottom' ? 'bottom-panel' : 'right-panel',
      element,
      layout: {
        preferredRegion: region,
        preferredSize: {
          width: size.width || (region === 'bottom' ? 640 : 300),
          height: size.height || (region === 'bottom' ? 280 : 320)
        },
        content: {
          profile,
          padding: ['chart', 'canvas', 'scene'].includes(profile) ? 'none' : 'compact',
          overflow: ['chart', 'canvas', 'scene'].includes(profile) ? 'hidden' : 'auto'
        }
      },
      show: () => this.onPanelShown?.(id),
      hide: () => {},
      cleanup: () => element?.remove?.()
    });
  }

  publishSelection(key, type, id, extra = {}) {
    this.context.batch(() => {
      this.context.set(key, id || null, { source: this.id });
      this.context.set('selection', id ? { type, id, ...extra } : null, { source: this.id });
    }, { source: this.id });
  }

  cleanupSpatial() {
    this.disposers.splice(0).reverse().forEach((dispose) => dispose?.());
    this.sceneManager?.clearFeaturePickables?.(this.id);
    this.layers.splice(0).forEach((layer) => layer?.dispose?.());
    this.panels.splice(0).forEach((panel) => panel?.remove?.());
  }
}
