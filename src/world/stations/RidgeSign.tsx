import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { BoxGeometry, CanvasTexture, SRGBColorSpace, type BufferGeometry, type Mesh } from 'three';
import type { PlayerView } from '../../retro/project';
import type { Ground } from '../ground/ground';
import { noInk } from '../look/InkHull';
import { LOOK, type PaletteRole } from '../look/palette';
import { place } from '../look/KitInstances';
import type { Prop } from '../look/scenery';
import { paintedParts } from '../look/shapes';
import { cssFont } from '../sheetLayout';
import { FACE, layoutSign, POST_ALONG, SIGN, signPoint } from './topicSign';

const { board, frame, post } = SIGN;
const roles = SIGN.roles as Record<keyof typeof SIGN.roles, PaletteRole>;
const MIDDLE = board.base + board.height / 2;
/** How far each post runs into the ground under it. */
const SINK = 0.2;
const PIXELS_PER_UNIT = 1.5;
/** Changes closer together than this share one repaint, since each uploads the whole texture. */
const REPAINT_MS = 250;

/** The posts, the board and its rails in one mesh, standing on `y` at the sign's middle. */
function signGeometry(ground: Ground, y: number): BufferGeometry {
  const rail = (side: number) => new BoxGeometry(board.width, frame, board.depth * 1.6).translate(0, MIDDLE + (side * (board.height + frame)) / 2, 0);
  const leg = (side: number) => {
    const at = signPoint(side * POST_ALONG);
    const foot = ground.heightAt(at.x, at.z) - y - SINK;
    return new BoxGeometry(post.width, post.height - foot, post.width).translate(side * POST_ALONG, (post.height + foot) / 2, 0);
  };
  return paintedParts([
    [new BoxGeometry(board.width, board.height, board.depth).translate(0, MIDDLE, 0), roles.board],
    [rail(-1), roles.frame],
    [rail(1), roles.frame],
    [leg(-1), roles.post],
    [leg(1), roles.post],
  ]);
}

export function signProp(ground: Ground): Prop {
  const y = ground.heightAt(SIGN.x, SIGN.z);
  return { shape: signGeometry(ground, y), at: [place(SIGN.x, y, SIGN.z, SIGN.yaw)] };
}

/** The text alone, on a clear ground, so the board keeps the island's shading. Returns the lines drawn. */
function paint(canvas: HTMLCanvasElement, name: string, note: string): string[] {
  const g = canvas.getContext('2d')!;
  g.setTransform(PIXELS_PER_UNIT, 0, 0, PIXELS_PER_UNIT, 0, 0);
  g.clearRect(0, 0, FACE.width, FACE.height);
  const lines = layoutSign(name, note, (text, f) => {
    g.font = cssFont(f);
    return g.measureText(text).width;
  });
  g.fillStyle = LOOK.outline.colour;
  for (const line of lines) {
    g.font = cssFont(line.font);
    g.fillText(line.text, line.x, line.y);
  }
  return lines.map((l) => l.text);
}

/** What the sign beside the ridge's flat ground says: the running topic and its note, or a blank board (T85). */
export function RidgeSign({ view, ground }: { view: PlayerView; ground: Ground }) {
  const topic = view.themes.find((t) => t.id === view.topic?.theme);
  const name = topic?.name ?? null;
  const note = topic ? (view.topicNotes[topic.id] ?? '') : '';
  const text = useRef<Mesh>(null);
  const gl = useThree((s) => s.gl);
  const { canvas, texture } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(FACE.width * PIXELS_PER_UNIT);
    canvas.height = Math.round(FACE.height * PIXELS_PER_UNIT);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = gl.capabilities.getMaxAnisotropy();
    return { canvas, texture };
  }, [gl]);
  useEffect(() => () => texture.dispose(), [texture]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const mesh = text.current;
      if (!mesh) return;
      mesh.visible = name !== null;
      if (name === null) return;
      mesh.userData.drawn = paint(canvas, name, note);
      texture.needsUpdate = true;
    }, REPAINT_MS);
    return () => window.clearTimeout(timer);
  }, [name, note, canvas, texture]);

  const y = ground.heightAt(SIGN.x, SIGN.z);
  return (
    <group name="topic-sign" position={[SIGN.x, y, SIGN.z]} rotation={[0, SIGN.yaw, 0]}>
      <mesh ref={text} name="topic-sign-text" visible={false} position={[0, MIDDLE, board.depth / 2 + 0.01]} onUpdate={noInk}>
        <planeGeometry args={[board.width, board.height]} />
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}
