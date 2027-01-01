import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import type { Camera, DirectionalLight, Scene, WebGLRenderer } from 'three';

/** The one light that casts shadows (SkyAndLight). */
export const SUN = 'sun';

/**
 * Links every mounted material's program with the sun casting or not, for each value given, and leaves the
 * sun as it was. Resolves once all of them can draw without a wait.
 */
export async function compileLit(gl: WebGLRenderer, scene: Scene, camera: Camera, casting: readonly boolean[]): Promise<void> {
  const sun = scene.getObjectByName(SUN) as DirectionalLight;
  const was = sun.castShadow;
  for (const casts of casting) {
    sun.castShadow = casts;
    gl.compile(scene, camera);
  }
  sun.castShadow = was;
  // Not compileAsync: it watches each material's current program, which the next frame or the next compile switches back.
  const programs = [...(gl.info.programs ?? [])] as unknown as { isReady(): boolean }[];
  while (!programs.every((p) => p.isReady())) await new Promise((r) => setTimeout(r, 10));
}

/**
 * Links every program the mounted world needs before its first frame. Rendering would
 * otherwise compile one material at a time and block on each link status, and in a
 * browser shared by several tabs each of those waits queues behind the other tabs' frames.
 * `bothShadows` also links the programs Auto swaps to when it turns the shadows off.
 */
export function ShaderWarmup({ shadows, bothShadows, onReady }: { shadows: boolean; bothShadows: boolean; onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    let live = true;
    compileLit(gl, scene, camera, bothShadows ? [!shadows, shadows] : [shadows])
      .catch(() => undefined)
      .then(() => live && onReady());
    return () => {
      live = false;
    };
  }, [gl, scene, camera, shadows, bothShadows, onReady]);
  return null;
}
