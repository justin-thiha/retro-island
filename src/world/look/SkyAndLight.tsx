import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BackSide, Color, Vector3, type DirectionalLight, type Fog, type HemisphereLight, type Mesh, ShaderMaterial } from 'three';
import { compileLit, SUN } from '../ShaderWarmup';
import { noInk } from './InkHull';
import { LOOK } from './palette';
import { createSky, retroMinute, skyAt } from './sky';

const DOME_RADIUS = 500;
const SUN_DISTANCE = 160;
/**
 * Half the side of the shadow box that follows the camera, in metres. It is over twice the
 * lab's station box, so its texels are coarser and the normal bias grows to match.
 */
const SHADOW_REACH = 60;

// The lab's sky: horizon to zenith gradient, a soft glow and a hard disc where the sun is.
function skyMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      top: { value: new Color() },
      horizon: { value: new Color() },
      sunCol: { value: new Color() },
      sunDir: { value: new Vector3(0, 1, 0) },
      sunSize: { value: LOOK.sky.sunSize },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 sunCol;
      uniform vec3 sunDir;
      uniform float sunSize;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = mix(horizon, top, pow(smoothstep(0.0, 1.0, max(d.y, 0.0)), 0.55));
        float s = dot(d, normalize(sunDir));
        c = mix(c, sunCol, smoothstep(1.0 - sunSize * 14.0, 1.0, s) * 0.45);
        c = mix(c, mix(sunCol, vec3(1.0), 0.55), step(1.0 - sunSize, s));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Whether the sun casts, which follows `shadows` once every material mounted by then has a program for it.
 * three rebuilds the lights' state when castShadow changes, so the materials take their new programs by themselves.
 */
function useCasting(shadows: boolean): boolean {
  const get = useThree((s) => s.get);
  const [casting, setCasting] = useState(shadows);
  useEffect(() => {
    if (shadows === casting) return;
    let live = true;
    const { gl, scene, camera } = get();
    void compileLit(gl, scene, camera, [shadows]).then(() => live && setCasting(shadows));
    return () => {
      live = false;
    };
  }, [shadows, casting, get]);
  return casting;
}

/**
 * The sky dome, fog, hemisphere fill and the one shadow-casting sun, all set from the
 * minute of the retro: dawn at the campfire, golden hour by the summit.
 */
export function SkyAndLight({ startedAt, shadows }: { startedAt: number | null; shadows: boolean }) {
  const casting = useCasting(shadows);
  // Dev only: `?minute=<0..60>` pins the hour, to compare with the lab's sky renders.
  const pinned = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('minute') : null;
  const dome = useRef<Mesh>(null);
  const hemi = useRef<HemisphereLight>(null);
  const sun = useRef<DirectionalLight>(null);
  const material = useMemo(skyMaterial, []);
  const sky = useMemo(createSky, []);

  useFrame(({ camera, scene }) => {
    const s = skyAt(pinned !== null ? Number(pinned) : retroMinute(startedAt, Date.now()), sky);
    const u = material.uniforms;
    (u.top!.value as Color).copy(s.top);
    (u.horizon!.value as Color).copy(s.horizon);
    (u.sunCol!.value as Color).copy(s.sunDisc);
    (u.sunDir!.value as Vector3).copy(s.sunDir);
    dome.current?.position.copy(camera.position);
    const fog = scene.fog as Fog | null;
    fog?.color.copy(s.fog);
    if (hemi.current) {
      hemi.current.color.copy(s.hemiSky);
      hemi.current.groundColor.copy(s.hemiGround);
    }
    const light = sun.current;
    if (light) {
      light.color.copy(s.sunColour);
      light.intensity = s.sunIntensity;
      // Snapped to whole metres so the shadow map does not shimmer as the camera moves.
      light.target.position.set(Math.round(camera.position.x), 0, Math.round(camera.position.z));
      light.target.updateMatrixWorld();
      light.position.copy(light.target.position).addScaledVector(s.sunDir, SUN_DISTANCE);
    }
  });

  return (
    <>
      <fog attach="fog" args={['#ffffff', LOOK.sky.fogNear, LOOK.sky.fogFar]} />
      <mesh ref={dome} material={material} renderOrder={-1} frustumCulled={false} onUpdate={noInk}>
        <sphereGeometry args={[DOME_RADIUS, 32, 16]} />
      </mesh>
      <hemisphereLight ref={hemi} intensity={LOOK.shading.ambient} />
      <directionalLight
        ref={sun}
        name={SUN}
        castShadow={casting}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0006}
        shadow-normalBias={0.09}
        shadow-camera-left={-SHADOW_REACH}
        shadow-camera-right={SHADOW_REACH}
        shadow-camera-top={SHADOW_REACH}
        shadow-camera-bottom={-SHADOW_REACH}
        shadow-camera-near={1}
        shadow-camera-far={400}
      />
    </>
  );
}
