// The meadow's monoliths, one per column of the room's format, each on a rock plinth with its
// column's name on a card plaque (art/island/look.json `stations.meadow`).

import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import { BoxGeometry, CanvasTexture, PlaneGeometry, SRGBColorSpace, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Format } from '../../retro/formats';
import type { Ground } from '../ground/ground';
import { noInk } from '../look/InkHull';
import { place } from '../look/KitInstances';
import { COLUMN_LOOK, LOOK, type PaletteRole } from '../look/palette';
import type { Prop } from '../look/scenery';
import { paintedParts, roundedBox } from '../look/shapes';
import { MONOLITH, monoliths, type Monolith } from './layout';

const { width, depth, sink, plaque } = MONOLITH;
/** Scaled in y to each stone's height. */
const UNIT = 8;
const STONE = paintedParts([[roundedBox(width, UNIT, depth, 0.7), 'white']]);
const PLAQUE = paintedParts([[new BoxGeometry(plaque.width, plaque.height, plaque.depth), plaque.role as PaletteRole]]);
const PLAQUE_OUT = depth / 2 + plaque.depth / 4;

const LABEL = { width: plaque.width - 0.2, height: plaque.height - 0.1, out: depth / 2 + plaque.depth * 0.75 + 0.02 };
const LABEL_PX = { width: 512, height: Math.round((512 * LABEL.height) / LABEL.width) };
/** The widest a label's text runs, leaving a margin on the plaque. */
const TEXT_PX = 460;

/** Something on a stone's face, `out` from its middle, at the plaque's height. */
const onFace = (m: Monolith, y: number, out: number) => place(m.x + Math.sin(m.yaw) * out, y + m.height - plaque.below, m.z + Math.cos(m.yaw) * out, m.yaw);

/** Every label on its own row of one canvas, on a clear ground so the plaque keeps the island's shading. */
function paintLabels(labels: readonly string[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_PX.width;
  canvas.height = LABEL_PX.height * labels.length;
  const g = canvas.getContext('2d')!;
  g.fillStyle = LOOK.outline.colour;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const font = (px: number) => `800 ${px}px system-ui, sans-serif`;
  labels.forEach((label, i) => {
    const size = LABEL_PX.height * 0.62;
    g.font = font(size);
    g.font = font(Math.min(size, (size * TEXT_PX) / g.measureText(label).width));
    g.fillText(label, LABEL_PX.width / 2, LABEL_PX.height * (i + 0.53));
  });
  return canvas;
}

/** The labels' planes in one geometry, each showing its own row of the canvas. */
function labelGeometry(stones: readonly Monolith[], ground: Ground): BufferGeometry {
  return mergeGeometries(
    stones.map((m, i) => {
      const g = new PlaneGeometry(LABEL.width, LABEL.height);
      const uv = g.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / stones.length);
      return g.applyMatrix4(onFace(m, ground.heightAt(m.x, m.z), LABEL.out));
    }),
  )!;
}

/** Each stone in its column's colour, on its plinth, with a blank plaque. */
export function monolithProps(format: Format, ground: Ground): Prop[] {
  const stones = monoliths(format);
  const base = (m: Monolith) => ground.heightAt(m.x, m.z);
  return [
    { shape: STONE, at: stones.map((m) => place(m.x, base(m) + m.height / 2 - sink, m.z, m.yaw, [1, m.height / UNIT, 1])), tints: stones.map((m) => COLUMN_LOOK[m.column.colour].role) },
    { shape: PLAQUE, at: stones.map((m) => onFace(m, base(m), PLAQUE_OUT)) },
    { shape: 'rockLow', at: stones.map((m) => place(m.x, base(m) - 0.3, m.z, m.yaw, [width * 1.2, 2.4, depth * 1.8])) },
  ];
}

/** The column names on the plaques. */
export function MonolithLabels({ format, ground }: { format: Format; ground: Ground }) {
  const gl = useThree((s) => s.gl);
  // Each view is parsed afresh, so the format is a new object on every one: compared by what it says.
  const said = JSON.stringify(format);
  const stones = useMemo(() => monoliths(JSON.parse(said) as Format), [said]);
  const geometry = useMemo(() => labelGeometry(stones, ground), [stones, ground]);
  const labels = useMemo(() => stones.map((s) => s.column.label), [stones]);
  const texture = useMemo(() => {
    const t = new CanvasTexture(paintLabels(labels));
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = gl.capabilities.getMaxAnisotropy();
    return t;
  }, [labels, gl]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    // After the beacon, which stands in front of the middle stone all through the gather.
    <mesh name="monolith-plaques" geometry={geometry} userData={{ drawn: labels }} renderOrder={2} onUpdate={noInk}>
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  );
}
