import { Color, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import fx from '../../../art/motion/fx.json';
import { noInk } from '../look/InkHull';

/** How a particle's size and opacity go over its life: `hold` keeps both, and `steps` and `spread` fade, which only a pool with `fades` draws. */
export type Dissolve = 'shrink' | 'steps' | 'spread' | 'hold';

/**
 * How a pool turns its particles. `face` turns them to the camera; `streak` does too, then turns each along its
 * velocity on the screen and stretches it by its speed; `flutter` tumbles and sways them like paper; `tumble` rolls them over a little; `twinkle`
 * faces the camera, turning and pulsing; `lie` lays them on the ground.
 */
export type Turn = 'none' | 'face' | 'streak' | 'flutter' | 'tumble' | 'twinkle' | 'lie';

/** One particle, set up by `spawn`'s callback. Seconds and metres. */
export interface Particle {
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly colour: Color;
  size: number;
  life: number;
  delay: number;
  drag: number;
  gravity: number;
  /** The height it bounces on. */
  floor: number;
  dissolve: Dissolve;
  /** How far it wanders sideways by the end of its life. */
  swirl: number;
  /** Radians, so no two flutter or wander together. */
  readonly phase: [number, number];
  /** -1 to 1, its own tumbling speed. */
  spin: number;
  /** Which way the ground under it faces. */
  readonly up: Vector3;
}

export interface Pool {
  readonly mesh: InstancedMesh;
  readonly material: Material;
  readonly live: number;
  /** Takes up to n free slots; the rest are dropped, so the pool never grows. */
  spawn(n: number, init: (p: Particle, i: number) => void): void;
  /** `camera` is the camera's turn, for a pool that faces it. */
  step(dt: number, camera?: Quaternion): void;
  clear(): void;
  /** Draws one spent slot until the next step, which covers no pixel. */
  prime(): void;
}

// art/motion/fx.json `particleRules`: path and size, as flight() and place() play them in fx-lab.html.
const KEPT_UP = 0.35;
const KEPT_ALONG = 0.5;
const GROWN = 0.18;
const SHRINKS = 0.5;

const grown = (u: number) => (u < GROWN ? 1 - (1 - u / GROWN) ** 3 : 1);

/** A particle's share of its size with `u` of its life passed. */
export const shrink = (u: number): number => (u < SHRINKS ? grown(u) : 1 - ((u - SHRINKS) / (1 - SHRINKS)) ** 2);

const SIZE: Readonly<Record<Dissolve, (u: number) => number>> = { shrink, steps: (u) => 0.5 + 0.5 * grown(u), spread: (u) => 1 - (1 - u) ** 2.4, hold: () => 1 };

export function opacity(dissolve: Dissolve, u: number): number {
  if (dissolve === 'steps') return u < 0.35 ? 0.9 : u < 0.7 ? 0.55 : 0.25;
  if (dissolve === 'spread') return u < 0.4 ? 0.95 : u < 0.7 ? 0.6 : 0.3;
  return 1;
}

const { stretch: STRETCH } = fx.particleRules;
const LONGEST = 4.5;
const SWAY = 0.22;
const TWINKLE = 0.22;
/** How much of its size a puff keeps above the ground. */
const CLEAR = 0.35;

const UP = new Vector3(0, 1, 0);

// Under this the drag's own terms divide by almost nothing, so the path is taken as free of it.
const NO_DRAG = 0.02;

type Fall = Pick<Particle, 'drag' | 'gravity' | 'floor'>;
/** What a path needs, for a thing that flies outside a pool. */
export type Flight = Fall & Pick<Particle, 'position' | 'velocity' | 'life'>;

const slowed = (drag: number, t: number) => (drag < NO_DRAG ? 1 : Math.exp(-drag * t));
/** How far a speed of 1 carries in t. */
const reach = (drag: number, t: number) => (drag < NO_DRAG ? t : (1 - slowed(drag, t)) / drag);
const height = (y: number, v: number, { drag, gravity }: Fall, t: number) =>
  drag < NO_DRAG ? y + v * t - (gravity * t * t) / 2 : y - (gravity / drag) * t + (v + gravity / drag) * reach(drag, t);
const climb = (v: number, { drag, gravity }: Fall, t: number) => (drag < NO_DRAG ? v - gravity * t : (v + gravity / drag) * slowed(drag, t) - gravity / drag);

/** When it comes down on the floor, or Infinity if not before `until`. */
function landing(y: number, v: number, fall: Fall, until: number): number {
  const { drag, gravity, floor } = fall;
  if (gravity <= 0) return Infinity;
  // It only falls once past its top, so the crossing after that is the one landing.
  let above = v <= 0 ? 0 : drag < NO_DRAG ? v / gravity : Math.log(1 + (v * drag) / gravity) / drag;
  if (above >= until || height(y, v, fall, until) >= floor) return Infinity;
  let below = until;
  for (let i = 0; i < 24; i++) {
    const mid = (above + below) / 2;
    if (height(y, v, fall, mid) < floor) below = mid;
    else above = mid;
  }
  return above;
}

/** The bounce, worked out once at the start: when it lands, how it leaves, and when it lies still. */
export interface Bounce {
  hit: number;
  rest: number;
  readonly from: Vector3;
  readonly velocity: Vector3;
}

export function bounceOf(p: Flight, out: Bounce): Bounce {
  const { position, velocity, drag, floor, life } = p;
  out.hit = landing(position.y, velocity.y, p, life);
  out.rest = Infinity;
  if (out.hit === Infinity) return out;
  const far = reach(drag, out.hit);
  const kept = slowed(drag, out.hit) * KEPT_ALONG;
  out.from.set(position.x + velocity.x * far, floor, position.z + velocity.z * far);
  out.velocity.set(velocity.x * kept, -climb(velocity.y, p, out.hit) * KEPT_UP, velocity.z * kept);
  out.rest = out.hit + landing(floor, out.velocity.y, p, life - out.hit);
  return out;
}

export function positionAt(p: Flight, bounce: Bounce, age: number, out: Vector3): Vector3 {
  const landed = age >= bounce.hit;
  const from = landed ? bounce.from : p.position;
  const v = landed ? bounce.velocity : p.velocity;
  const t = landed ? Math.min(age, bounce.rest) - bounce.hit : age;
  const far = reach(p.drag, t);
  return out.set(from.x + v.x * far, age >= bounce.rest ? p.floor : height(from.y, v.y, p, t), from.z + v.z * far);
}

export function velocityAt(p: Flight, bounce: Bounce, age: number, out: Vector3): Vector3 {
  if (age >= bounce.rest) return out.set(0, 0, 0);
  const landed = age >= bounce.hit;
  const v = landed ? bounce.velocity : p.velocity;
  const t = landed ? age - bounce.hit : age;
  const kept = slowed(p.drag, t);
  return out.set(v.x * kept, climb(v.y, p, t), v.z * kept);
}

const ROLLED = new Quaternion();

interface Slot {
  readonly p: Particle;
  readonly bounce: Bounce;
  busy: boolean;
  /** Below 0 while its delay runs. */
  age: number;
}

const PLAIN = { size: 1, life: 1, delay: 0, drag: 0, gravity: 0, floor: -Infinity, dissolve: 'shrink', swirl: 0, spin: 0 } as const;

const newSlot = (): Slot => ({
  p: { position: new Vector3(), velocity: new Vector3(), colour: new Color(), phase: [0, 0], up: UP.clone(), ...PLAIN },
  bounce: { hit: Infinity, rest: Infinity, from: new Vector3(), velocity: new Vector3() },
  busy: false,
  age: 0,
});

function reset(p: Particle): void {
  p.position.set(0, 0, 0);
  p.velocity.set(0, 0, 0);
  p.colour.set(1, 1, 1);
  p.phase[0] = p.phase[1] = 0;
  p.up.copy(UP);
  Object.assign(p, PLAIN);
}

/** Particles of one shape and material in one draw, two with ink. Costs nothing while none are live. */
export function createPool({
  max,
  geometry,
  material,
  layer,
  turn = 'none',
  fades = false,
  clears = false,
  startsASecond = Infinity,
}: {
  max: number;
  geometry: BufferGeometry;
  material: Material;
  layer: 'ink' | 'noInk';
  turn?: Turn;
  /** Adds each particle's opacity to the geometry as `instanceAlpha`, for the material to read. */
  fades?: boolean;
  /** Keeps round particles from sinking into the ground. */
  clears?: boolean;
  /** At most this many particles appear in any one second of frames. The rest are dropped. */
  startsASecond?: number;
}): Pool {
  const mesh = new InstancedMesh(geometry, material, max);
  const { instanceMatrix } = mesh;
  // From the start, because having instance colours is part of the shader's program.
  const instanceColor = (mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(max * 3), 3));
  instanceMatrix.setUsage(DynamicDrawUsage);
  instanceColor.setUsage(DynamicDrawUsage);
  const alpha = fades ? new InstancedBufferAttribute(new Float32Array(max), 1) : null;
  if (alpha) geometry.setAttribute('instanceAlpha', alpha.setUsage(DynamicDrawUsage));
  // The bounds would have to follow the particles.
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  if (layer === 'noInk') noInk(mesh);

  const slots = Array.from({ length: max }, newSlot);
  const at = new Vector3();
  let live = 0;
  let now = 0;
  let started: number[] = [];

  const speed = new Vector3();
  const scale = new Vector3();
  const facing = new Quaternion();
  const toView = new Quaternion();
  const own = new Quaternion();
  const roll = new Euler();
  const pose = new Matrix4();

  /** The turn and stretch of a particle at `at`. The rates are place()'s in fx-lab.html, in radians a second. */
  const put = (i: number, { p, bounce, age }: Slot, u: number) => {
    const size = p.size * SIZE[p.dissolve](u);
    if (clears) at.y = Math.max(at.y, p.floor + CLEAR * size);
    own.identity();
    scale.setScalar(size);
    if (turn === 'flutter') own.setFromEuler(roll.set(p.phase[0] + 6.3 * age * (1 + p.spin * 0.5), p.phase[1], p.phase[0] + 2.8 * age));
    if (turn === 'tumble') own.setFromEuler(roll.set(p.phase[0] + 5 * u * p.spin, p.phase[1] + 3 * u, 0));
    if (turn === 'lie') own.setFromUnitVectors(UP, p.up);
    if (turn === 'face' || turn === 'streak' || turn === 'twinkle') own.copy(facing);
    if (turn === 'twinkle') {
      const half = (0.3 * p.phase[0] + 2 * u * p.spin) / 2;
      own.multiply(ROLLED.set(0, 0, Math.sin(half), Math.cos(half)));
      scale.multiplyScalar(1 + TWINKLE * Math.sin(p.phase[0] + 15.4 * age));
    }
    if (turn === 'streak') {
      velocityAt(p, bounce, age, speed).applyQuaternion(toView);
      const half = Math.atan2(speed.y, speed.x) / 2;
      own.multiply(ROLLED.set(0, 0, Math.sin(half), Math.cos(half)));
      scale.x *= Math.min(LONGEST, 1 + Math.hypot(speed.x, speed.y) * STRETCH);
    }
    pose.compose(at, own, scale).toArray(instanceMatrix.array, i * 16);
  };
  const free = (i: number) => {
    slots[i]!.busy = false;
    instanceMatrix.array.fill(0, i * 16, i * 16 + 15);
    instanceMatrix.array[i * 16 + 15] = 1;
  };
  slots.forEach((_, i) => free(i));

  return {
    mesh,
    material,
    get live() {
      return live;
    },
    spawn(n, init) {
      let taken = 0;
      for (let i = 0; i < max && taken < n; i++) {
        const slot = slots[i]!;
        if (slot.busy) continue;
        const { p, bounce } = slot;
        slot.busy = true;
        reset(p);
        init(p, taken++);
        slot.age = -p.delay;
        bounceOf(p, bounce);
        p.colour.toArray(instanceColor.array, i * 3);
        mesh.count = Math.max(mesh.count, i + 1);
      }
      if (taken === 0) return;
      live += taken;
      mesh.visible = true;
      instanceColor.needsUpdate = true;
      instanceMatrix.needsUpdate = true;
    },
    step(dt, camera) {
      now += dt;
      if (live === 0) {
        mesh.count = 0;
        mesh.visible = false;
        return;
      }
      started = started.filter((at) => now - at < 1);
      if (camera) toView.copy(facing.copy(camera)).invert();
      let count = 0;
      for (let i = 0; i < mesh.count; i++) {
        const slot = slots[i]!;
        if (!slot.busy) continue;
        const { p, bounce } = slot;
        const waiting = slot.age <= 0;
        slot.age += dt;
        const starts = waiting && slot.age >= 0 && slot.age < p.life;
        if (slot.age >= p.life || (starts && started.length >= startsASecond)) {
          free(i);
          live--;
          continue;
        }
        count = i + 1;
        if (slot.age < 0) continue;
        if (starts && startsASecond !== Infinity) started.push(now);
        positionAt(p, bounce, slot.age, at);
        const u = slot.age / p.life;
        at.x += Math.sin(p.phase[0] + 3.5 * slot.age) * p.swirl * u;
        at.z += Math.cos(p.phase[1] + 2.8 * slot.age) * p.swirl * u;
        if (turn === 'flutter') at.x += Math.sin(p.phase[1] + 4.2 * slot.age) * SWAY * u;
        put(i, slot, u);
        alpha?.setX(i, opacity(p.dissolve, u));
      }
      mesh.count = count;
      mesh.visible = live > 0;
      if (alpha) alpha.needsUpdate = true;
      instanceMatrix.needsUpdate = true;
    },
    clear() {
      for (let i = 0; i < mesh.count; i++) free(i);
      live = 0;
      mesh.count = 0;
      mesh.visible = false;
    },
    prime() {
      if (live > 0) return;
      mesh.count = 1;
      mesh.visible = true;
    },
  };
}
