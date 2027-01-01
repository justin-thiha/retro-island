import { readFileSync } from 'node:fs';
import type { AnimationClip, Object3D } from 'three';
// drei's useGLTF loads with three-stdlib's copies, whose decoder is older than three's own.
import { GLTFLoader, MeshoptDecoder } from 'three-stdlib';

export interface Model {
  scene: Object3D;
  animations: AnimationClip[];
}

/** The shipped house-head, for tests: read from disk and decoded as the app's loader does. */
export function loadModel(file: string | URL = new URL('../../../public/models/house-head.glb', import.meta.url)): Promise<Model> {
  const buf = readFileSync(file);
  const data = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder()).parse(data, '', (gltf) => resolve(gltf as unknown as Model), reject));
}
