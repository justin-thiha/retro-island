// The one place GSAP is imported from, so its clock is always the canvas's: Low's 30 Hz and a stopped canvas hold its tweens too.
import { useEffect } from 'react';
import { useGSAP } from '@gsap/react';
import { useFrame } from '@react-three/fiber';
import { gsap } from 'gsap';
import { frameSeconds } from './frameSeconds';

declare global {
  interface Window {
    /** Dev only, while the island is up. */
    __gsap?: typeof gsap;
    /** GSAP adds its version here when it is imported. A host page's own GSAP keeps its entry. */
    gsapVersions?: string[];
  }
}

gsap.ticker.remove(gsap.updateRoot);
gsap.registerPlugin(useGSAP);

const versions = window.gsapVersions;
versions?.splice(versions.lastIndexOf(gsap.version), 1);
if (!versions?.length) delete window.gsapVersions;

export { gsap, useGSAP };

// Summed here because R3F's own elapsed time goes back to 0 whenever the frame loop changes, and kept across mounts.
let now = 0;

/** Seconds of frames drawn since the page loaded. It holds while the canvas is stopped. */
export const motionTime = (): number => now;

/** Moves every tween on before the frame's other callbacks read them. */
export function MotionClock() {
  useFrame((state, delta) => {
    now += frameSeconds(state, delta);
    gsap.updateRoot(now);
  }, -1);

  useEffect(() => {
    if (import.meta.env.DEV) window.__gsap = gsap;
    return () => {
      delete window.__gsap;
      gsap.ticker.sleep();
    };
  }, []);
  return null;
}
