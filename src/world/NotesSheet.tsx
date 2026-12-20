import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CanvasTexture, DoubleSide, Object3D, SRGBColorSpace, type InstancedMesh, type Mesh } from 'three';
import { printedNotes } from '../retro/notes';
import type { PlayerView } from '../retro/project';
import { markInteractable } from './aim';
import type { Ground } from './ground/ground';
import { parseNotes } from './notesMarkdown';
import { ANIMATE_FEED, CLOUD_LIFT, cloudPuffs, fedFraction, placePrintout, SHEET } from './printout';
import { layoutNotes, PAGE, type Font, type SheetLayout } from './sheetLayout';

const PAPER = '#FFFDF6';
const INK = '#2E3440';
const SHADE = '#ECE6D3';
const FOLD = '#D8D2C2';
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const font = (f: Font) => `${f.bold ? 700 : 400} ${f.size}px ${FONT}`;

/** About six megapixels of sheet: uploading more stalls a software renderer for seconds. */
const PIXELS = 6e6;

/** Pixels per layout unit: 1.5 for one page, less as pages are added, never past the GPU's texture size. */
function resolution(pages: number, maxTexture: number): number {
  return Math.min(1.5, Math.sqrt(PIXELS / (pages * PAGE.width * PAGE.height)), maxTexture / (pages * PAGE.width), maxTexture / PAGE.height);
}

/** The notes laid out with the canvas's own font metrics, then painted page by page side by side. */
function paint(notes: string, maxTexture: number): { canvas: HTMLCanvasElement; layout: SheetLayout } {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  const layout = layoutNotes(parseNotes(notes), (text, f) => {
    g.font = font(f);
    return g.measureText(text).width;
  });
  const res = resolution(layout.pages, maxTexture);
  canvas.width = Math.round(layout.pages * PAGE.width * res);
  canvas.height = Math.round(PAGE.height * res);
  g.scale(res, res);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, layout.pages * PAGE.width, PAGE.height);
  g.fillStyle = FOLD;
  for (let p = 1; p < layout.pages; p++) g.fillRect(p * PAGE.width - 1, 0, 2, PAGE.height);
  g.textBaseline = 'alphabetic';
  for (const op of layout.ops) {
    const x = op.page * PAGE.width + op.x;
    if (op.kind === 'text') {
      g.fillStyle = INK;
      g.font = font(op.font);
      g.fillText(op.text, x, op.y);
    } else {
      g.fillStyle = op.kind === 'shade' ? SHADE : INK;
      g.fillRect(x, op.y, op.w, op.h);
    }
  }
  return { canvas, layout };
}

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * After finish, a cloud beside the summit feeds out the full notes, formatted, facing the peak.
 * Someone who arrives after the finish sees the sheet already hanging. Aiming at it and pressing
 * E opens the board's notes.
 */
export function NotesSheet({ view, ground }: { view: PlayerView; ground: Ground }) {
  const notes = useMemo(() => printedNotes(view), [view]);
  // Notes present on the first view mean this player joined after the finish: no feed.
  const live = useRef(notes === null).current;
  if (notes === null) return null;
  return <Printout notes={notes} ground={ground} feed={live && ANIMATE_FEED && !reducedMotion()} />;
}

const puffDummy = new Object3D();

function Printout({ notes, ground, feed }: { notes: string; ground: Ground; feed: boolean }) {
  const sheet = useRef<Mesh>(null);
  const cloud = useRef<InstancedMesh>(null);
  const gl = useThree((s) => s.gl);
  const { texture, layout } = useMemo(() => {
    const { canvas, layout } = paint(notes, gl.capabilities.maxTextureSize);
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = gl.capabilities.getMaxAnisotropy();
    return { texture: t, layout };
  }, [notes, gl]);
  useEffect(() => () => texture.dispose(), [texture]);
  const started = useRef<number | null>(null);
  const frames = useRef(0);
  const at = useMemo(() => placePrintout(ground), [ground]);
  const puffs = useMemo(() => cloudPuffs(layout.pages), [layout.pages]);
  const width = SHEET.width * layout.pages;

  useEffect(() => {
    if (sheet.current) markInteractable(sheet.current, { kind: 'notes', id: 'notes' });
  }, []);

  useLayoutEffect(() => {
    const mesh = cloud.current;
    if (!mesh) return;
    puffs.forEach(([x, y, z, r], i) => {
      puffDummy.position.set(x, y, z);
      puffDummy.scale.setScalar(r);
      puffDummy.updateMatrix();
      mesh.setMatrixAt(i, puffDummy.matrix);
    });
    mesh.count = puffs.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [puffs]);

  const base = ground.heightAt(at.x, at.z);
  const top = base + CLOUD_LIFT - 1.2;

  useFrame(() => {
    const mesh = sheet.current;
    if (!mesh) return;
    // The clock starts on the second frame, after the first has uploaded the texture, so a slow upload eats none of the feed.
    if (frames.current++ === 1) started.current = performance.now();
    const fed = Math.max(0.001, fedFraction(started.current === null ? 0 : performance.now() - started.current, feed));
    mesh.scale.y = fed;
    mesh.position.y = top - (SHEET.height * fed) / 2;
    // The end of the page leads out of the cloud, so the text scrolls down as the sheet grows.
    texture.repeat.y = fed;
    mesh.userData.fed = fed;
    mesh.userData.text = notes;
    mesh.userData.drawn = layout.drawn;
    mesh.userData.pages = layout.pages;
    mesh.userData.scale = layout.scale;
    mesh.userData.peak = at.peak;
  });

  return (
    <group name="printout" position={[at.x, 0, at.z]} rotation={[0, at.yaw, 0]}>
      <instancedMesh key={puffs.length} ref={cloud} args={[undefined, undefined, puffs.length]} position={[0, base + CLOUD_LIFT, 0]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#FFFFFF" flatShading />
      </instancedMesh>
      <mesh ref={sheet} name="notes-sheet" position={[0, top - SHEET.height / 2, 0.4]}>
        <planeGeometry args={[width, SHEET.height]} />
        <meshBasicMaterial map={texture} side={DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}
