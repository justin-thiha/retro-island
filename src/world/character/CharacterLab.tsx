import { createRef, Suspense, useEffect, useState } from 'react';
import { Canvas, useThree, type RootState } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { PALETTE, PALETTE_NAMES } from '../../net/protocol';
import { InkHull, noInk } from '../look/InkHull';
import { HouseHead, type HouseHeadHandle, type OneShot } from './HouseHead';
import { ACTS } from './idle';
import { STILL, type Locomotion, type Motion } from './locomotion';
import { IDLE, PRESETS } from './preset';
import { Smoke } from './Smoke';

declare global {
  interface Window {
    __character?: { ready: boolean; play(name: OneShot | Locomotion, mirror?: boolean): void; view(v: View): void };
  }
}

const MOTION: Record<Locomotion, Motion> = {
  idle: STILL,
  walk: { moving: true, running: false, airborne: false },
  run: { moving: true, running: true, airborne: false },
  jump: { moving: false, running: false, airborne: true },
};
/** About as long as a jump keeps a player in the air in the world. */
const JUMP_SECONDS = 0.9;
const LOOP_NAMES: readonly Locomotion[] = ['idle', 'walk', 'run', 'jump'];
const isLoop = (n: string): n is Locomotion => (LOOP_NAMES as readonly string[]).includes(n);

const handles = PALETTE.map(() => createRef<HouseHeadHandle>());

type View = 'lineup' | 'close';
// The lab's cameras: the game camera over the lineup, and the close camera on preset 1.
const CAMERAS: Record<View, { position: [number, number, number]; target: [number, number, number] }> = {
  lineup: { position: [3.456, 7.68, 18.4], target: [0, 0.6, -0.8] },
  close: { position: [0.576, 1.1, 3.2], target: [0, 0.72, 0] },
};

function Framing({ view }: { view: View }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const { position, target } = CAMERAS[view];
    camera.position.set(...position);
    camera.lookAt(...target);
  }, [camera, view]);
  return <OrbitControls key={view} target={CAMERAS[view].target} />;
}

/** On the renderer, not `scene.background`: a colour there makes three.js clear before InkHull's ink pass too, wiping the painted one. */
const paintSky = ({ gl }: RootState) => gl.setClearColor('#AEDDF3');

const BUTTON = { font: '500 13px system-ui, sans-serif', padding: '4px 10px', borderRadius: 999, border: '1px solid #c9d6d2', background: '#fff', cursor: 'pointer' } as const;
const PRESSED = { ...BUTTON, background: '#237A76', color: '#fff', borderColor: '#237A76' } as const;

/** Dev-only: all sixteen presets in the lab's game lineup, with every loop and act on a button. */
export function CharacterLab() {
  const [loop, setLoop] = useState<Locomotion>('idle');
  const [scheduler, setScheduler] = useState(false);
  const [mirror, setMirror] = useState(false);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>('lineup');

  const play = (name: OneShot | Locomotion, side = mirror) => {
    if (!isLoop(name)) {
      for (const h of handles) h.current?.play(name, side);
      return;
    }
    setLoop(name);
    if (name === 'jump') setTimeout(() => setLoop((l) => (l === 'jump' ? 'idle' : l)), JUMP_SECONDS * 1000);
  };

  useEffect(() => {
    window.__character = { ready, play, view: setView };
    return () => {
      delete window.__character;
    };
  });

  return (
    <main style={{ position: 'fixed', inset: 0, background: '#EEF3F1' }}>
      <Canvas data-testid="character-lab" flat camera={{ fov: 35, near: 0.05, far: 200 }} onCreated={paintSky}>
        <hemisphereLight args={['#fff6e8', '#9fc2b8', 1.4]} />
        <directionalLight position={[5, 10, 6]} intensity={1.8} />
        <mesh rotation-x={-Math.PI / 2} onUpdate={noInk}>
          <circleGeometry args={[90, 64]} />
          <meshToonMaterial color="#bfe3c9" />
        </mesh>
        <Suspense fallback={null}>
          <Lineup loop={loop} scheduler={scheduler} solo={view === 'close'} onReady={() => setReady(true)} />
        </Suspense>
        <Framing view={view} />
        <Smoke />
        <InkHull ink />
      </Canvas>
      <nav style={{ position: 'absolute', left: 16, top: 16, right: 16, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {LOOP_NAMES.map((l) => (
          <button key={l} type="button" style={loop === l ? PRESSED : BUTTON} aria-pressed={loop === l} onClick={() => play(l)}>
            {l}
          </button>
        ))}
        <span style={{ width: 12 }} />
        {[...ACTS, 'blink' as const].map((a) => (
          <button key={a} type="button" style={BUTTON} onClick={() => play(a)}>
            {a}
          </button>
        ))}
        <span style={{ width: 12 }} />
        <button type="button" style={mirror ? PRESSED : BUTTON} aria-pressed={mirror} onClick={() => setMirror((m) => !m)}>
          {mirror ? 'other side' : 'first side'}
        </button>
        <button type="button" style={BUTTON} onClick={() => setView((v) => (v === 'lineup' ? 'close' : 'lineup'))}>
          {view === 'lineup' ? 'close-up' : 'lineup'}
        </button>
        <button type="button" style={scheduler ? PRESSED : BUTTON} aria-pressed={scheduler} onClick={() => setScheduler((s) => !s)}>
          idle scheduler {scheduler ? 'on' : 'off'}
        </button>
        <span style={{ font: '12px system-ui, sans-serif', color: '#5E6F70', alignSelf: 'center' }}>
          sided acts: {ACTS.filter((a) => IDLE.acts[a].sided).join(', ')}
        </span>
      </nav>
    </main>
  );
}

function Lineup({ loop, scheduler, solo, onReady }: { loop: Locomotion; scheduler: boolean; solo: boolean; onReady: () => void }) {
  useEffect(onReady, []);
  return PALETTE.map((colour, i) => (
    <group key={colour} position={solo ? [0, 0, 0] : [((i % 8) - 3.5) * 1.3, 0, Math.floor(i / 8) * -1.6]} visible={!solo || i === 0}>
      <HouseHead ref={handles[i]} preset={PRESETS[colour]} name={PALETTE_NAMES[colour]} tag={false} idleActs={scheduler} {...MOTION[loop]} />
    </group>
  ));
}
