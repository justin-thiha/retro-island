import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

/**
 * Links every program the mounted world needs before its first frame. Rendering would
 * otherwise compile one material at a time and block on each link status, and in a
 * browser shared by several tabs each of those waits queues behind the other tabs' frames.
 */
export function ShaderWarmup({ onReady }: { onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    let live = true;
    gl.compileAsync(scene, camera)
      .catch(() => undefined)
      .then(() => live && onReady());
    return () => {
      live = false;
    };
  }, [gl, scene, camera, onReady]);
  return null;
}
