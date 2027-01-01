// Dev only: what one frame draws, call by call, for the perf tools and the verify harness.

import type { Camera, InstancedMesh, Mesh, Object3D, Scene, WebGLRenderer } from 'three';
import { NO_INK } from './look/InkHull';

export interface Draw {
  readonly pass: 'shadow' | 'scene' | 'ink';
  /** The names of the mesh and of everything it stands under, nearest first. */
  readonly names: readonly string[];
  /** Tells unnamed meshes apart: geometry, material colour and instances drawn. */
  readonly what: string;
  /** Draw calls the renderer counted for it. */
  calls: number;
}

export interface FrameDraws {
  readonly draws: readonly Draw[];
  /** The renderer's own total for the same frame. The draws' sum misses only what was drawn before the first of them: a mesh added after the listing is counted with the one drawn before it. */
  readonly total: number;
}

function namesOf(o: Object3D): string[] {
  const names: string[] = [];
  for (let at: Object3D | null = o; at; at = at.parent) if (at.name) names.push(at.name);
  return names;
}

function whatOf(mesh: Mesh): string {
  const material = [mesh.material].flat()[0] as { type: string; color?: { getHexString(): string } };
  const of = (mesh as InstancedMesh).isInstancedMesh ? ` x${(mesh as InstancedMesh).count}` : '';
  return `${mesh.geometry.type} ${material.type}${material.color ? ` #${material.color.getHexString()}` : ''}${of}`;
}

/** Follows the next whole frame through every mesh's own render callbacks. */
export function logDraws(gl: WebGLRenderer, scene: Scene): Promise<FrameDraws> {
  return new Promise((done) => {
    const meshes: Mesh[] = [];
    scene.traverse((o) => void ((o as Mesh).isMesh && meshes.push(o as Mesh)));
    const own = meshes.map((m) => ({ m, names: namesOf(m), what: whatOf(m), render: m.onBeforeRender, shadow: m.onBeforeShadow }));
    let draws: Draw[] = [];
    let counted = 0;
    // A callback runs just before its draw, so what the renderer has counted since the last one belongs to that one.
    const settle = () => {
      const { calls } = gl.info.render;
      const last = draws.at(-1);
      if (last) last.calls = calls - counted;
      counted = calls;
    };
    for (const { m, names, what, render, shadow } of own) {
      m.onBeforeRender = (...args) => {
        settle();
        const camera: Camera = args[2];
        draws.push({ pass: camera.layers.isEnabled(NO_INK) ? 'scene' : 'ink', names, what, calls: 0 });
        render.apply(m, args);
      };
      m.onBeforeShadow = (...args) => {
        settle();
        draws.push({ pass: 'shadow', names, what, calls: 0 });
        shadow.apply(m, args);
      };
    }
    // From one rAF callback to the next, the canvas renders exactly one frame.
    requestAnimationFrame(() => {
      draws = [];
      counted = 0;
      requestAnimationFrame(() => {
        settle();
        for (const { m, render, shadow } of own) Object.assign(m, { onBeforeRender: render, onBeforeShadow: shadow });
        done({ draws: draws.filter((d) => d.calls > 0), total: gl.info.render.calls });
      });
    });
  });
}
