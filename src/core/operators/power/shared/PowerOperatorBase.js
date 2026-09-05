export class PowerOperatorBase {
  constructor(nodeModel, inputs = {}) {
    this.nodeModel = nodeModel;
    this.inputs = inputs;
    this.id = nodeModel.id;
    this.functionId = this.id;
    this.params = { ...(nodeModel.params || {}) };
    this.disposers = [];
    this.panels = [];
    this.views = [];
  }

  attachPower({ context, contributionRegistry, functionId }) {
    this.context = context;
    this.contributionRegistry = contributionRegistry;
    this.functionId = functionId ?? this.id;
  }

  track(disposer) {
    if (typeof disposer === 'function') this.disposers.push(disposer);
    return disposer;
  }

  trackView(view) {
    if (view) this.views.push(view);
    return view;
  }

  registerPanelContribution({ id, label, element, kind = 'panel', semanticRole = 'detail', objectSystem = 'powerSystem', region = 'right', profile = 'table', size = {} }) {
    this.panels.push(element);
    this.contributionRegistry.register({
      id,
      label,
      ownerId: this.id,
      functionId: this.functionId,
      visible: true,
      opacity: 1,
      type: kind,
      contributionKind: kind,
      semanticRole,
      objectSystem,
      host: region === 'center' ? 'workspace' : region === 'bottom' ? 'bottom-panel' : 'right-panel',
      element,
      layout: {
        preferredRegion: region,
        preferredSize: {
          width: size.width || (region === 'center' ? 780 : region === 'bottom' ? 680 : 300),
          height: size.height || (region === 'center' ? 500 : region === 'bottom' ? 300 : 320)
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

  publishSelection(key, type, id) {
    this.context.batch(() => {
      this.context.set(key, id || null, { source: this.id });
      this.context.set('selection', id ? { type, id } : null, { source: this.id });
    }, { source: this.id });
  }

  clearSelection() {
    this.context.batch(() => {
      this.context.set('selectedPowerBus', null, { source: this.id });
      this.context.set('selectedPowerBranch', null, { source: this.id });
      this.context.set('selection', null, { source: this.id });
    }, { source: this.id });
  }

  cleanupPower() {
    this.disposers.splice(0).reverse().forEach((dispose) => dispose?.());
    this.views.splice(0).forEach((view) => view?.dispose?.());
    this.panels.splice(0).forEach((panel) => panel?.remove?.());
  }
}
