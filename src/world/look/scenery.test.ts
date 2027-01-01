import { BoxGeometry, Color, Vector3, type BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { place } from './KitInstances';
import { PALETTE } from './palette';
import { bakeProps } from './scenery';
import { paintedParts } from './shapes';

const at = (g: BufferGeometry, name: string, i: number) => new Vector3().fromBufferAttribute(g.getAttribute(name), i);

/** A tree's shape: a trunk in its own colour under a crown left white. */
const tree = () => paintedParts([
  [new BoxGeometry(1, 1, 1), 'trunk'],
  [new BoxGeometry(1, 1, 1).translate(0, 1, 0), 'white'],
]);

test('a tint paints the white parts of its own placement and nothing else', () => {
  const shape = tree();
  const n = shape.getAttribute('position').count;
  const g = bakeProps([{ shape, at: [place(0, 0, 0), place(9, 0, 0)], tints: ['candyPink', 'candyTeal'] }], {});
  const colours = [0, n / 2, n, n + n / 2].map((i) => new Color().fromBufferAttribute(g.getAttribute('color') as never, i).getHexString());
  const hex = (role: keyof typeof PALETTE) => new Color(PALETTE[role]).getHexString();
  expect(colours).toEqual([hex('trunk'), hex('candyPink'), hex('trunk'), hex('candyTeal')]);
  // The shape itself stays white for the next one.
  expect(at(shape, 'color', n / 2).toArray()).toEqual([1, 1, 1]);
});

test('indexed kit pieces and unindexed shapes bake together, each where it is placed', () => {
  const rock = new BoxGeometry(2, 2, 2);
  rock.deleteAttribute('uv');
  rock.setAttribute('color', rock.getAttribute('position').clone());
  const g = bakeProps([{ shape: 'rockRound', at: [place(10, 0, 0)] }, { shape: tree(), at: [place(0, 0, 20)] }], { rockRound: rock });
  expect(g.index!.count).toBe(rock.index!.count + tree().getAttribute('position').count);
  g.computeBoundingBox();
  expect(g.boundingBox!.max.toArray()).toEqual([11, 1.5, 20.5]);
  expect(g.boundingBox!.min.toArray()).toEqual([-0.5, -1, -1]);
});

test('normals stay square to a stretched and turned surface', () => {
  const g = bakeProps([{ shape: tree(), at: [place(0, 0, 0, 0.7, [4, 1, 2])] }], {});
  for (let i = 0; i < g.index!.count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => g.index!.getX(i + k)) as [number, number, number];
    const face = at(g, 'position', b).sub(at(g, 'position', a)).cross(at(g, 'position', c).sub(at(g, 'position', a))).normalize();
    expect(at(g, 'normal', a).dot(face)).toBeCloseTo(1, 5);
  }
});
