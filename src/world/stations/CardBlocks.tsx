import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { CanvasTexture, PlaneGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type InstancedMesh } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plateInk } from '../../board/plate';
import type { Format } from '../../retro/formats';
import type { Author } from '../../retro/types';
import { markInteractableInstances } from '../aim';
import { place } from '../look/KitInstances';
import { DEPTH } from '../look/meshKind';
import { LOOK, PALETTE, roleOf } from '../look/palette';
import { cardAccent, cardBody } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { motionKey, numberedKeys } from '../motion/diff';
import { poseOf, type Pose } from '../motion/playing';
import type { CubePainter } from './cubeColour';
import { capacityFor, placed, useInstances, useMoving, type PoseOf } from './instances';
import { authorPlates, BLOCK_SIZE, PLATE_OFFSET, type Block, type CardBlock, type DraftBlock, type PlateGroup } from './layout';

const PLATE_W = 0.8;
const PLATE_H = 0.4;

const [CELL_W, CELL_H] = [128, 64];
/** Rows are a power of two, so each keeps its own texels at the mipmaps a readable plate uses; ones a few pixels wide blend with their neighbours. */
const rowsFor = (authors: number) => 2 ** Math.ceil(Math.log2(Math.max(1, authors)));

/** Every author's plate on its own row of one canvas. */
function paintPlates(authors: readonly Author[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W;
  canvas.height = CELL_H * rowsFor(authors.length);
  const g = canvas.getContext('2d')!;
  g.font = 'bold 40px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  authors.forEach((author, i) => {
    const y = i * CELL_H;
    // The island's outline ink as a border on the plate.
    g.fillStyle = LOOK.outline.colour;
    g.fillRect(0, y, CELL_W, CELL_H);
    g.fillStyle = author.colour;
    g.fillRect(4, y + 4, CELL_W - 8, CELL_H - 8);
    g.fillStyle = plateInk(author.colour);
    g.fillText(author.initials, CELL_W / 2, y + 34);
  });
  return canvas;
}

/** Every plate where it hangs, showing its author's row. */
function plateGeometry(groups: readonly PlateGroup[]): BufferGeometry {
  const rows = rowsFor(groups.length);
  return mergeGeometries(
    groups.flatMap(({ plates }, row) =>
      plates.map((p) => {
        const plane = new PlaneGeometry(PLATE_W, PLATE_H);
        const uv = plane.getAttribute('uv');
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / rows);
        return plane.applyMatrix4(place(p.x, p.y, p.z, p.yaw));
      }),
    ),
  )!;
}

/**
 * The author's initials in their colour on each attributed cube, all in one draw however many authors there are.
 * Nothing at all before the facilitator reveals authors.
 */
function AuthorPlates({ blocks, pose }: { blocks: readonly CardBlock[]; pose: PoseOf<CardBlock> }) {
  const groups = useMemo(() => authorPlates(blocks), [blocks]);
  return groups.length > 0 && <PlateMesh groups={groups} blocks={blocks} pose={pose} />;
}

const CORNERS = Array.from({ length: 4 }, (_, k) => new Vector3().fromBufferAttribute(new PlaneGeometry(PLATE_W, PLATE_H).getAttribute('position'), k).setZ(PLATE_OFFSET));
const corner = new Vector3();

function PlateMesh({ groups, blocks, pose }: { groups: readonly PlateGroup[]; blocks: readonly CardBlock[]; pose: PoseOf<CardBlock> }) {
  const geometry = useMemo(() => plateGeometry(groups), [groups]);
  const wearers = useMemo(() => {
    const byCard = new Map(blocks.map((b) => [b.card, b]));
    return groups.flatMap((g) => g.plates.map((p) => byCard.get(p.card)!));
  }, [groups, blocks]);
  const draw = (block: CardBlock, i: number, at: Readonly<Pose> | undefined) => {
    const matrix = placed(block, at);
    CORNERS.forEach((c, k) => {
      corner.copy(c).applyMatrix4(matrix);
      geometry.getAttribute('position').setXYZ(i * 4 + k, corner.x, corner.y, corner.z);
    });
  };
  const drawn = () => {
    geometry.getAttribute('position').needsUpdate = true;
    geometry.computeBoundingSphere();
  };
  useLayoutEffect(() => {
    // A new geometry hangs every plate at rest.
    wearers.forEach((b, i) => {
      const at = pose(b, i);
      if (at) draw(b, i, at);
    });
  }, [geometry]);
  useMoving(wearers, pose, draw, drawn);
  // Repainted only for other authors, not for each card that moves.
  const said = JSON.stringify(groups.map((g) => g.author));
  const texture = useMemo(() => {
    const t = new CanvasTexture(paintPlates(JSON.parse(said) as Author[]));
    t.colorSpace = SRGBColorSpace;
    return t;
  }, [said]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh name="card-plates" geometry={geometry} userData={{ groups }}>
      <meshStandardMaterial map={texture} />
    </mesh>
  );
}

/** The column-coloured band (and face, once revealed) on each block, drawn as one instanced mesh. */
function Accents({ blocks, format, faceUp, capacity, pose }: { blocks: readonly Block[]; format: Format; faceUp: boolean; capacity: number; pose: PoseOf<Block> }) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => cardAccent(BLOCK_SIZE, faceUp), [faceUp]);
  useInstances(mesh, blocks, { colour: (b) => PALETTE[roleOf(format, b.column)], pose });
  return <instancedMesh key={capacity} ref={mesh} args={[geometry, toonMaterial('white', { kind: 'tinted' }), capacity]} count={0} customDepthMaterial={DEPTH.tinted} castShadow />;
}

const BODY = cardBody(BLOCK_SIZE);

/**
 * Revealed cards: card blocks showing their column on band and face, the body painted by
 * `paint` (T49). Each is an interactable named by its CardId, for T35's preview.
 */
export function CardCubes({ name, blocks, format, paint, pose }: { name: string; blocks: readonly CardBlock[]; format: Format; paint: CubePainter; pose: PoseOf<CardBlock> }) {
  const mesh = useRef<InstancedMesh>(null);
  useInstances(mesh, blocks, {
    colour: (b) => paint({ id: b.card, author: b.author }),
    tag: (m) => markInteractableInstances(m, 'card', blocks.map((b) => b.card)),
    pose,
  });
  const capacity = capacityFor(blocks.length);
  return (
    <>
      <instancedMesh key={capacity} ref={mesh} name={name} args={[BODY, toonMaterial('white', { kind: 'tinted' }), capacity]} count={0} customDepthMaterial={DEPTH.tinted} castShadow receiveShadow />
      <Accents blocks={blocks} format={format} faceUp capacity={capacity} pose={(_, i) => pose(blocks[i]!, i)} />
      <AuthorPlates blocks={blocks} pose={pose} />
    </>
  );
}

/** Other players' unrevealed cards: card blocks banded in their column, carrying no ID (D5). */
export function FaceDownBlocks({ blocks, format }: { blocks: readonly Block[]; format: Format }) {
  const mesh = useRef<InstancedMesh>(null);
  const keys = useMemo(() => numberedKeys(blocks.map((b) => b.column), (column, n) => motionKey('land', column, n)), [blocks]);
  const pose = (_: Block, i: number) => poseOf(keys[i]!);
  useInstances(mesh, blocks, { pose });
  const capacity = capacityFor(blocks.length);
  return (
    <>
      <instancedMesh key={capacity} ref={mesh} name="blocks-face-down" args={[BODY, toonMaterial('card', { kind: 'instanced' }), capacity]} count={0} customDepthMaterial={DEPTH.instanced} castShadow receiveShadow />
      <Accents blocks={blocks} format={format} faceUp={false} capacity={capacity} pose={pose} />
    </>
  );
}

/** The viewer's own unrevealed cards: drawn like the others but in the viewer's colour, each named by its DraftId so its author can preview it. */
export function DraftBlocks({ blocks, format, paint }: { blocks: readonly DraftBlock[]; format: Format; paint: CubePainter }) {
  const mesh = useRef<InstancedMesh>(null);
  const pose = (_: Block, i: number) => poseOf(motionKey('land', blocks[i]!.draft));
  useInstances(mesh, blocks, {
    colour: (b) => paint({ id: b.draft }),
    tag: (m) => markInteractableInstances(m, 'card', blocks.map((b) => b.draft)),
    pose,
  });
  const capacity = capacityFor(blocks.length);
  return (
    <>
      <instancedMesh key={capacity} ref={mesh} name="blocks-drafts" args={[BODY, toonMaterial('white', { kind: 'tinted' }), capacity]} count={0} customDepthMaterial={DEPTH.tinted} castShadow receiveShadow />
      <Accents blocks={blocks} format={format} faceUp={false} capacity={capacity} pose={pose} />
    </>
  );
}
