import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BackSide, Color, InstancedMesh, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, type Camera, type Material, type Mesh, type Scene } from 'three';
import look from '../../../art/island/look.json';
import { useClientStore } from '../../app/clientStore';
import type { Choice, Recipe, Step } from '../../app/quality';
import { mixedMaterials } from './meshKind';
import { LOOK } from './palette';

/** Objects only on this layer get no ink: water, sky, flames and the beacon. Layer 1 is the aim's. */
export const NO_INK = 2;

/** Objects only on this layer are drawn in ink alone: stand-ins with a cheaper hull than the real mesh. */
export const INK_ONLY = 3;

/** Moves an object onto the no-ink layer; use as a mesh's onUpdate. */
export const noInk = (o: { layers: { set(n: number): void } }) => o.layers.set(NO_INK);

/** Moves an object onto the ink-only layer; use as a mesh's onUpdate. */
export const inkOnly = (o: { layers: { set(n: number): void } }) => o.layers.set(INK_ONLY);

// The lab's inverted hull, rebuilt in screen space: each surface drawn again from behind,
// its vertices pushed sideways on screen along the projected normal by a width in
// pixels, in ink. OutlineEffect pushes along the 4D clip-space normal instead, which
// also moves depth, so far back faces (the terrain's hidden slopes) came forward through
// the surface in front as soft dark smears, and the width ignored the device pixel
// ratio. Here depth is untouched, the width is device pixels and it thins with distance
// (look.json outline.widthPx, farWidthPx, thinFrom, thinTo). An instanced mesh pushes
// along each instance's normal; skinned meshes (the characters) are hulled posed.
const INK = look.outline;

function hullMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    fog: true,
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        ink: { value: new Color(LOOK.outline.colour) },
        width: { value: new Vector2(INK.widthPx, INK.farWidthPx) },
        thin: { value: new Vector2(INK.thinFrom, INK.thinTo) },
        pixelRatio: { value: 1 },
        buffer: { value: new Vector2(1, 1) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      #include <skinning_pars_vertex>
      uniform vec2 width;
      uniform vec2 thin;
      uniform float pixelRatio;
      uniform vec2 buffer;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vec4 base = vec4(transformed, 1.0);
        vec3 n = objectNormal;
        #ifdef USE_INSTANCING
          base = instanceMatrix * base;
          n = mat3(instanceMatrix) * n;
        #endif
        // The normal's direction on screen, from a point a short step inside the surface.
        vec4 inward = projectionMatrix * modelViewMatrix * vec4(base.xyz - normalize(n) * 0.05, 1.0);
        vec2 here = gl_Position.xy / gl_Position.w;
        vec2 there = inward.xy / max(inward.w, 1e-4);
        vec2 d = (here - there) * buffer;
        float len = length(d);
        float depth = -mvPosition.z;
        float px = mix(width.x, width.y, smoothstep(thin.x, thin.y, depth)) * pixelRatio;
        if (len > 1e-6 && inward.w > 0.0) gl_Position.xy += (d / len) * (2.0 * px / buffer) * gl_Position.w;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 ink;
      void main() {
        gl_FragColor = vec4(ink, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}

interface RenderInfo {
  calls: number;
  triangles: number;
  /** Shader programs linked and still held. One added by a first draw is a hitch (see ShaderWarmup). */
  programs: number;
  /** Calls by pass: the scene with its shadow map, then the ink hulls, then what covers them. */
  passes: { scene: number; ink: number; over: number };
  /** Meshes drawn in the scene pass, and how many of them cast a shadow. */
  meshes: number;
  casters: number;
  /** Materials drawn by more than one kind of visible mesh. Keep it at 0 (see meshKind.ts). */
  mixed: number;
  /** The running choice, how far Auto has stepped down, and what that draws. */
  tier: Choice;
  step: Step;
  recipe: Recipe | null;
}

declare global {
  interface Window {
    __renderInfo?: () => RenderInfo;
  }
}

/**
 * Renders each frame itself: the scene, then the ink hulls over it, as the lab's
 * OutlineEffect does. In dev, `window.__renderInfo()` reports the last whole frame's draw
 * calls and triangles, shadow and ink passes included. Without `ink` it renders the scene alone. `over` draws on
 * top of the finished frame.
 */
export function InkHull({ ink, over }: { ink: boolean; over?: (camera: Camera) => void }) {
  const gl = useThree((s) => s.gl);
  const get = useThree((s) => s.get);
  const material = useMemo(hullMaterial, []);
  const last = useMemo<Omit<RenderInfo, 'programs' | 'mixed' | 'tier' | 'step' | 'recipe'>>(() => ({ calls: 0, triangles: 0, passes: { scene: 0, ink: 0, over: 0 }, meshes: 0, casters: 0 }), []);

  useEffect(() => {
    gl.info.autoReset = false;
    if (import.meta.env.DEV) {
      window.__renderInfo = () => {
        const { choice, step, recipe } = useClientStore.getState();
        return { ...last, programs: gl.info.programs?.length ?? 0, mixed: mixedMaterials(get().scene, get().camera.layers), tier: choice, step, recipe };
      };
    }
    return () => {
      gl.info.autoReset = true;
      delete window.__renderInfo;
      material.dispose();
    };
  }, [gl, get, last, material]);

  // Never drawn. The first mesh with instance colours may come long after the start, and its hull's program must
  // not wait until then, so this one carries it for compileLit to link with the scene's own.
  const tinted = useMemo(() => {
    const mesh = new InstancedMesh(new PlaneGeometry(), material, 1);
    mesh.setColorAt(0, new Color());
    mesh.visible = false;
    return mesh;
  }, [material]);

  const hulls = useMemo(() => new WeakMap<Material, ShaderMaterial>(), []);
  const swapped = useMemo(() => [] as [Mesh, Material][], []);

  const drawHulls = (scene: Scene, camera: Camera) => {
    const u = material.uniforms as { buffer: { value: Vector2 }; pixelRatio: { value: number } };
    gl.getDrawingBufferSize(u.buffer.value);
    u.pixelRatio.value = gl.getPixelRatio();
    // OutlineEffect's swap: each material gets its own hull twin, so programs stay put.
    const { autoClear } = gl;
    const shadows = gl.shadowMap.autoUpdate;
    gl.autoClear = false;
    gl.shadowMap.autoUpdate = false;
    camera.layers.disable(NO_INK);
    camera.layers.enable(INK_ONLY);
    scene.traverseVisible((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.layers.test(camera.layers)) return;
      let hull = hulls.get(mesh.material);
      if (!hull) {
        hull = material.clone();
        hull.uniforms = material.uniforms;
        hulls.set(mesh.material, hull);
      }
      swapped.push([mesh, mesh.material]);
      mesh.material = hull;
    });
    gl.render(scene, camera);
    for (const [mesh, m] of swapped) mesh.material = m;
    swapped.length = 0;
    camera.layers.disable(INK_ONLY);
    camera.layers.enable(NO_INK);
    gl.shadowMap.autoUpdate = shadows;
    gl.autoClear = autoClear;
  };

  useFrame(({ scene, camera }) => {
    gl.info.reset();
    camera.layers.enable(NO_INK);
    gl.render(scene, camera);
    const sceneCalls = gl.info.render.calls;
    if (import.meta.env.DEV) {
      let meshes = 0;
      let casters = 0;
      scene.traverseVisible((o) => {
        if ((o as Mesh).isMesh && o.layers.test(camera.layers)) {
          meshes++;
          if (o.castShadow) casters++;
        }
      });
      last.meshes = meshes;
      last.casters = casters;
    }

    if (ink) drawHulls(scene, camera);
    const inked = gl.info.render.calls;
    over?.(camera);
    last.calls = gl.info.render.calls;
    last.triangles = gl.info.render.triangles;
    last.passes = { scene: sceneCalls, ink: inked - sceneCalls, over: last.calls - inked };
  }, 1);
  return ink ? <primitive object={tinted} /> : null;
}
