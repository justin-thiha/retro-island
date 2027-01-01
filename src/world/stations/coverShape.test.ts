import { Bone, type BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import fx from '../../../art/motion/fx.json';
import { BROKEN_MS, buildTallyCover, poseChunks } from './coverShape';

const { chunks, whole, cracked } = buildTallyCover();
const { freezeMs } = fx.effects.tallyBreak;

/** A geometry's triangles, each as its corners' places, colours and first bone. */
function triangles(g: BufferGeometry) {
  const [position, colour, bone] = ['position', 'color', 'skinIndex'].map((name) => g.getAttribute(name));
  return Array.from({ length: position!.count / 3 }, (_, t) => {
    const corners = [0, 1, 2].map((k) => t * 3 + k);
    const round = (x: number) => x.toFixed(4);
    return {
      at: corners.map((i) => [position!.getX(i), position!.getY(i), position!.getZ(i), colour!.getX(i), colour!.getY(i), colour!.getZ(i)].map(round).join()).join('|'),
      bones: new Set(corners.map((i) => bone?.getX(i) ?? 0)),
    };
  });
}

function posed(ms: number) {
  const bones = chunks.map(() => new Bone());
  poseChunks(chunks, bones, ms);
  return bones;
}

test('it cracks into 11 chunks, each its own bone, and every face of the whole is in exactly one of them', () => {
  expect(chunks).toHaveLength(11);
  const pieces = triangles(cracked);
  for (const p of pieces) expect(p.bones.size).toBe(1);
  expect(new Set(pieces.flatMap((p) => [...p.bones])).size).toBe(11);
  const outer = triangles(whole);
  expect(outer.length).toBeGreaterThan(400);
  const count = new Map<string, number>();
  for (const { at } of pieces) count.set(at, (count.get(at) ?? 0) + 1);
  expect(outer.filter(({ at }) => count.get(at) !== 1)).toEqual([]);
});

test('it stands at the size fx.json gives it', () => {
  whole.computeBoundingBox();
  const { min, max } = whole.boundingBox!;
  expect([min.y, max.y].map((y) => Number(y.toFixed(2)))).toEqual([0, 2.77]);
  expect(max.x).toBeCloseTo(1.62);
});

test('the pieces hold just apart for the freeze, then fly outwards', () => {
  for (const ms of [0, freezeMs / 2, freezeMs]) {
    posed(ms).forEach((bone, i) => {
      expect(bone.position.distanceTo(chunks[i]!.centre)).toBeCloseTo(chunks[i]!.centre.length() * 0.05);
      expect([bone.quaternion.w, bone.scale.x]).toEqual([1, 1]);
    });
  }
  posed(freezeMs + 200).forEach((bone, i) => {
    const { centre } = chunks[i]!;
    expect(Math.hypot(bone.position.x, bone.position.z)).toBeGreaterThan(Math.hypot(centre.x, centre.z) * 1.05);
    expect(bone.scale.x).toBe(1);
  });
});

test('they shrink to nothing by the end, under 3 seconds, and never sink through the ground', () => {
  expect(BROKEN_MS).toBe(freezeMs + 1360);
  for (const bone of posed(BROKEN_MS)) expect(bone.scale.x).toBeLessThan(0.001);
  for (let ms = 0; ms < BROKEN_MS; ms += 40) for (const bone of posed(ms)) expect(bone.position.y).toBeGreaterThan(0.1);
});
