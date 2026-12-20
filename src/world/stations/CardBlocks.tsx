import { useMemo, useRef } from 'react';
import { CanvasTexture, SRGBColorSpace, type InstancedMesh } from 'three';
import { plateInk } from '../../board/plate';
import type { Author } from '../../retro/types';
import { markInteractableInstances } from '../aim';
import { COLUMN_ROLE, LOOK, PALETTE } from '../look/palette';
import { cardAccent, cardBody } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import type { CubePainter } from './cubeColour';
import { capacityFor, useInstances } from './instances';
import { authorPlates, BLOCK_SIZE, type Block, type CardBlock, type DraftBlock, type PlateGroup } from './layout';

const accent = (b: Block) => PALETTE[COLUMN_ROLE[b.column]];
const PLATE_W = 0.8;
const PLATE_H = 0.4;

/** One texture per initials and colour pair for the life of the page; a room holds a few dozen at most. */
const plateTextures = new Map<string, CanvasTexture>();

function plateTexture(key: string, author: Author): CanvasTexture {
  const cached = plateTextures.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext('2d')!;
  // The island's outline ink as a border on the plate.
  g.fillStyle = LOOK.outline.colour;
  g.fillRect(0, 0, 128, 64);
  g.fillStyle = author.colour;
  g.fillRect(4, 4, 120, 56);
  g.fillStyle = plateInk(author.colour);
  g.font = 'bold 40px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(author.initials, 64, 34);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  plateTextures.set(key, texture);
  return texture;
}

function PlateMesh({ group }: { group: PlateGroup }) {
  const mesh = useRef<InstancedMesh>(null);
  const { plates, author } = group;
  useInstances(mesh, plates, {
    tag: (m) => (m.userData = { cards: plates.map((p) => p.card), initials: author.initials, colour: author.colour }),
  });
  const capacity = capacityFor(plates.length);
  return (
    <instancedMesh key={capacity} ref={mesh} name="card-plates" args={[undefined, undefined, capacity]} count={0}>
      <planeGeometry args={[PLATE_W, PLATE_H]} />
      <meshStandardMaterial map={plateTexture(group.key, author)} />
    </instancedMesh>
  );
}

/** The author's initials in their colour on each attributed cube. Nothing at all before the facilitator reveals authors. */
function AuthorPlates({ blocks }: { blocks: readonly CardBlock[] }) {
  const groups = useMemo(() => authorPlates(blocks), [blocks]);
  return groups.map((g) => <PlateMesh key={g.key} group={g} />);
}

/** The column-coloured band (and face, once revealed) on each block, drawn as one instanced mesh. */
function Accents({ blocks, faceUp, capacity }: { blocks: readonly Block[]; faceUp: boolean; capacity: number }) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useMemo(() => cardAccent(BLOCK_SIZE, faceUp), [faceUp]);
  useInstances(mesh, blocks, { colour: accent });
  return <instancedMesh key={capacity} ref={mesh} args={[geometry, toonMaterial('white'), capacity]} count={0} castShadow />;
}

const BODY = cardBody(BLOCK_SIZE);

/**
 * Revealed cards: card blocks showing their column on band and face, the body painted by
 * `paint` (T49). Each is an interactable named by its CardId, for T35's preview.
 */
export function CardCubes({ name, blocks, paint }: { name: string; blocks: readonly CardBlock[]; paint: CubePainter }) {
  const mesh = useRef<InstancedMesh>(null);
  useInstances(mesh, blocks, {
    colour: (b) => paint({ id: b.card, author: b.author }),
    tag: (m) => markInteractableInstances(m, 'card', blocks.map((b) => b.card)),
  });
  const capacity = capacityFor(blocks.length);
  return (
    <>
      <instancedMesh key={capacity} ref={mesh} name={name} args={[BODY, toonMaterial('white'), capacity]} count={0} castShadow receiveShadow />
      <Accents blocks={blocks} faceUp capacity={capacity} />
      <AuthorPlates blocks={blocks} />
    </>
  );
}

/** Other players' unrevealed cards: card blocks banded in their column, carrying no ID (D5). */
export function FaceDownBlocks({ blocks }: { blocks: readonly Block[] }) {
  const mesh = useRef<InstancedMesh>(null);
  useInstances(mesh, blocks);
  const capacity = capacityFor(blocks.length);
  return (
    <>
      <instancedMesh key={capacity} ref={mesh} name="blocks-face-down" args={[BODY, toonMaterial('card'), capacity]} count={0} castShadow receiveShadow />
      <Accents blocks={blocks} faceUp={false} capacity={capacity} />
    </>
  );
}

/** The viewer's own unrevealed cards: drawn like the others but in the viewer's colour, each named by its DraftId so its author can preview it. */
export function DraftBlocks({ blocks, paint }: { blocks: readonly DraftBlock[]; paint: CubePainter }) {
  const mesh = useRef<InstancedMesh>(null);
  useInstances(mesh, blocks, {
    colour: (b) => paint({ id: b.draft }),
    tag: (m) => markInteractableInstances(m, 'card', blocks.map((b) => b.draft)),
  });
  const capacity = capacityFor(blocks.length);
  return (
    <>
      <instancedMesh key={capacity} ref={mesh} name="blocks-drafts" args={[BODY, toonMaterial('white'), capacity]} count={0} castShadow receiveShadow />
      <Accents blocks={blocks} faceUp={false} capacity={capacity} />
    </>
  );
}
