import * as THREE from 'three';

const BASE_COLOR = '#64748b';

function colorBytes(color) {
  const value = new THREE.Color(color || BASE_COLOR);
  return [
    Math.round(value.r * 255),
    Math.round(value.g * 255),
    Math.round(value.b * 255)
  ];
}

function featureMaterial(featureTexture, selectionTexture, featureCount, opacity) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uFeatureColors: { value: featureTexture },
      uSelectionColors: { value: selectionTexture },
      uFeatureCount: { value: Math.max(1, featureCount) },
      uOpacity: { value: opacity },
      uPrimaryFeature: { value: -1 }
    },
    vertexShader: `
      attribute float _feature_id_0;
      varying float vFeatureId;
      varying vec3 vViewNormal;
      void main() {
        vFeatureId = _feature_id_0;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uFeatureColors;
      uniform sampler2D uSelectionColors;
      uniform float uFeatureCount;
      uniform float uOpacity;
      uniform float uPrimaryFeature;
      varying float vFeatureId;
      varying vec3 vViewNormal;
      void main() {
        float x = (floor(vFeatureId + 0.5) + 0.5) / uFeatureCount;
        vec4 mapped = texture2D(uFeatureColors, vec2(x, 0.5));
        if (mapped.a <= 0.005) discard;
        vec4 selected = texture2D(uSelectionColors, vec2(x, 0.5));
        float diffuse = 0.64 + 0.36 * max(dot(normalize(vViewNormal), normalize(vec3(0.32, 0.82, 0.46))), 0.0);
        vec3 color = mapped.rgb * diffuse;
        if (selected.a > 0.01) color = mix(color, selected.rgb, 0.58);
        if (abs(vFeatureId - uPrimaryFeature) < 0.25) color = mix(color, vec3(1.0, 0.78, 0.16), 0.62);
        gl_FragColor = vec4(color, mapped.a * uOpacity);
      }
    `,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide
  });
}

export class UrbanBuildingLayer {
  constructor({ dataset, ownerId, opacity = 0.92 } = {}) {
    this.dataset = dataset;
    this.ownerId = ownerId;
    this.opacity = opacity;
    this.disposed = false;
    this.featureCount = dataset?.listBuildings?.().length || 0;
    this.featureData = new Uint8Array(Math.max(1, this.featureCount) * 4);
    this.selectionData = new Uint8Array(Math.max(1, this.featureCount) * 4);
    this.featureTexture = new THREE.DataTexture(
      this.featureData,
      Math.max(1, this.featureCount),
      1,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.selectionTexture = new THREE.DataTexture(
      this.selectionData,
      Math.max(1, this.featureCount),
      1,
      THREE.RGBAFormat,
      THREE.UnsignedByteType
    );
    this.featureTexture.magFilter = this.featureTexture.minFilter = THREE.NearestFilter;
    this.selectionTexture.magFilter = this.selectionTexture.minFilter = THREE.NearestFilter;
    this.group = dataset?.instantiateGeometry?.() || new THREE.Group();
    this.group.name = `${ownerId}:urban-buildings`;
    this.meshes = [];
    this.materials = [];
    this.group.traverse((object) => {
      if (!object.isMesh || !object.geometry?.getAttribute('_feature_id_0')) return;
      const material = featureMaterial(
        this.featureTexture,
        this.selectionTexture,
        this.featureCount,
        opacity
      );
      object.material = material;
      object.frustumCulled = true;
      object.userData.urbanBuildingLayer = this;
      this.meshes.push(object);
      this.materials.push(material);
    });
    this.setFeatureStyles(() => ({ color: BASE_COLOR, opacity: 0.45 }));
  }

  setFeatureStyles(resolveStyle) {
    this.dataset.listBuildings().forEach((building) => {
      const style = resolveStyle(building) || {};
      const index = building.featureIndex * 4;
      const [red, green, blue] = colorBytes(style.color || BASE_COLOR);
      this.featureData[index] = red;
      this.featureData[index + 1] = green;
      this.featureData[index + 2] = blue;
      this.featureData[index + 3] = Math.round(255 * Math.max(0, Math.min(1, style.opacity ?? 1)));
    });
    this.featureTexture.needsUpdate = true;
  }

  setSelection(ids = [], primaryId = null, colors = {}) {
    this.selectionData.fill(0);
    ids.forEach((buildingId) => {
      const featureIndex = this.dataset.getFeatureIndex(buildingId);
      if (!Number.isInteger(featureIndex)) return;
      const offset = featureIndex * 4;
      const [red, green, blue] = colorBytes(colors[buildingId] || '#38bdf8');
      this.selectionData[offset] = red;
      this.selectionData[offset + 1] = green;
      this.selectionData[offset + 2] = blue;
      this.selectionData[offset + 3] = 255;
    });
    const primaryFeature = primaryId == null ? -1 : this.dataset.getFeatureIndex(primaryId);
    this.materials.forEach((material) => {
      material.uniforms.uPrimaryFeature.value = Number.isInteger(primaryFeature) ? primaryFeature : -1;
    });
    this.selectionTexture.needsUpdate = true;
  }

  setOpacity(value) {
    this.opacity = Math.max(0, Math.min(1, Number(value)));
    this.materials.forEach((material) => {
      material.uniforms.uOpacity.value = this.opacity;
    });
  }

  setVisible(visible) {
    this.group.visible = Boolean(visible);
  }

  resolvePick(hit) {
    const geometry = hit?.object?.geometry;
    const attribute = geometry?.getAttribute('_feature_id_0');
    if (!attribute || hit.faceIndex == null) return null;
    const vertexIndex = geometry.index
      ? geometry.index.getX(hit.faceIndex * 3)
      : hit.faceIndex * 3;
    const building = this.dataset.getBuildingByFeatureIndex(Math.round(attribute.getX(vertexIndex)));
    return building
      ? { type: 'urbanBuilding', id: building.buildingId, building, point: hit.point }
      : null;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.materials.forEach((material) => material.dispose());
    this.featureTexture.dispose();
    this.selectionTexture.dispose();
    this.group.removeFromParent();
    this.meshes = [];
    this.materials = [];
  }
}
