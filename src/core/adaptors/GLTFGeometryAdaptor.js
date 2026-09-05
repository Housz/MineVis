import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { appPath } from '../../utils/appPath.js';
import { extensionOf, pickSuggestedRoleMapping } from './adaptorUtils.js';

async function loadArrayBuffer(source) {
  if (source?.arrayBuffer instanceof ArrayBuffer) return source.arrayBuffer;
  if (ArrayBuffer.isView(source?.arrayBuffer)) return source.arrayBuffer.buffer;
  const response = await fetch(appPath(source.path));
  if (!response.ok) throw new Error(`Failed to load ${source.path}: ${response.status}`);
  return response.arrayBuffer();
}

function parseGltf(buffer, basePath = '') {
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(buffer, basePath, resolve, reject);
  });
}

export class GLTFGeometryAdaptor {
  constructor() {
    this.id = 'GLTFGeometryAdaptor';
    this.label = 'glTF Geometry Adaptor';
    this.kind = 'glTF geometry';
  }

  supports(source) {
    return ['gltf', 'glb'].includes(extensionOf(source?.path || source?.name));
  }

  async load(source, contract) {
    const buffer = await loadArrayBuffer(source);
    const basePath = source.path ? appPath(source.path).replace(/[^/]*$/, '') : '';
    const gltf = await parseGltf(buffer, basePath);
    const meshParts = [];
    let vertexCount = 0;
    let triangleCount = 0;
    gltf.scene.traverse((child) => {
      if (!child.isMesh || !child.geometry) return;
      const positions = child.geometry.getAttribute('position');
      const featureIds = child.geometry.getAttribute('_feature_id_0');
      const part = {
        name: child.name || `MeshPart_${meshParts.length + 1}`,
        vertexCount: positions?.count || 0,
        triangleCount: child.geometry.index
          ? child.geometry.index.count / 3
          : (positions?.count || 0) / 3,
        featureAttribute: featureIds ? '_feature_id_0' : null
      };
      vertexCount += part.vertexCount;
      triangleCount += part.triangleCount;
      meshParts.push(part);
    });
    const extras = gltf.parser?.json?.asset?.extras || {};
    const paths = [
      'meshParts.name',
      'meshParts.vertexCount',
      'meshParts.featureAttribute',
      'metadata.crs',
      'metadata.origin'
    ];
    return {
      source,
      kind: this.kind,
      raw: { scene: gltf.scene, meshParts, metadata: extras },
      scene: gltf.scene,
      meshParts,
      metadata: extras,
      fields: paths,
      paths,
      suggestedRoleMapping: pickSuggestedRoleMapping(contract, paths),
      summary: {
        meshPartCount: meshParts.length,
        vertexCount,
        triangleCount,
        featureCount: extras.featureCount ?? null,
        crs: extras.crs ?? null,
        modelPath: source.path
      }
    };
  }
}
