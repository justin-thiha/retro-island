import { Matrix4, Sphere, Vector3, type Mesh, type Object3D } from 'three';

/**
 * Everything a house-head draws, in its root's frame with the feet at the origin: every
 * clip's reach and an arm pointing any way. cullBound.test.ts holds it to the model with
 * CULL_SLACK to spare.
 */
export const CULL_BOUND = new Sphere(new Vector3(0, 0.65, 0), 1.25);

/**
 * Metres the bound keeps clear of every posed vertex, for cross-fades between clips and for
 * the ink hull, which is drawn 0.6 px wide far off: under 0.25 m until the body is a few pixels tall in the fog.
 */
export const CULL_SLACK = 0.25;

/**
 * Culls every mesh now under a character's root against the one bound, so the whole body
 * leaves a view together and never while any of it shows. three culls and depth-sorts a mesh
 * by its own boundingSphere when it has one. A skinned mesh's own bound is of one pose, and
 * goes stale as the clips move the bones.
 */
export function cullAsOne(root: Object3D): void {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    const toMesh = new Matrix4().copy(o.matrixWorld).invert().multiply(root.matrixWorld);
    (o as Mesh & { boundingSphere: Sphere | null }).boundingSphere = CULL_BOUND.clone().applyMatrix4(toMesh);
    o.frustumCulled = true;
  });
}
