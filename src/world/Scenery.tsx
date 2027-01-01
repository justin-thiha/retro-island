import { useEffect, useMemo } from 'react';
import type { Format } from '../retro/formats';
import { fireProps } from './Campfire';
import type { Ground } from './ground/ground';
import type { IslandScatter } from './ground/island';
import { shedProp } from './ground/Shed';
import { scatterProps } from './ground/Terrain';
import { useKit } from './look/kit';
import { bakeProps, type Prop } from './look/scenery';
import { toonMaterial } from './look/toon';
import { plinthProp, socketProp } from './stations/CrystalStation';
import { cairnProp, caveMouthProp, ridgeProps } from './stations/fixtures';
import { monolithProps } from './stations/Monoliths';
import { signProp } from './stations/RidgeSign';

/** Crowns are left white for each tree's own colour. */
const WHITE_CROWN = { foliage: 'white' } as const;

function stationProps(format: Format | null, ground: Ground): Prop[] {
  if (!format) return [];
  return [
    ...fireProps(ground),
    ...monolithProps(format, ground),
    ...ridgeProps(ground),
    signProp(ground),
    plinthProp(ground),
    cairnProp(ground),
  ];
}

/**
 * Every fixed prop on the island: the forest, the rocks and the shed, and each station's stones, benches
 * and boards in one mesh, and the two that neither cast nor take shadow in another. The stations' props join
 * once the room's format arrives, and are rebuilt only for another one, whose columns set the monoliths.
 */
export function Scenery({ ground, island, format }: { ground: Ground; island: IslandScatter; format: Format | null }) {
  const treeRound = useKit('treeRound', WHITE_CROWN);
  const treePine = useKit('treePine', WHITE_CROWN);
  const rockRound = useKit('rockRound');
  const rockLow = useKit('rockLow');
  const fireStones = useKit('fireStones');
  const fireLogs = useKit('fireLogs');
  const log = useKit('log');
  // Each view is parsed afresh, so the format is a new object on every one: compared by what it says.
  const said = JSON.stringify(format);
  const geometry = useMemo(
    () =>
      bakeProps(
        [
          ...scatterProps(island),
          shedProp(island.shed),
          ...stationProps(JSON.parse(said) as Format | null, ground),
        ],
        { treeRound, treePine, rockRound, rockLow, fireStones, fireLogs, log },
      ),
    [ground, island, said, treeRound, treePine, rockRound, rockLow, fireStones, fireLogs, log],
  );
  const shadeless = useMemo(() => bakeProps([caveMouthProp(ground), socketProp(ground)], {}), [ground]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => shadeless.dispose(), [shadeless]);
  const material = toonMaterial('white', { vertexColors: true });
  return (
    <>
      <mesh name="scenery" userData={{ monoliths: format?.columns.length ?? 0 }} geometry={geometry} material={material} castShadow receiveShadow />
      {format && <mesh name="scenery-shadeless" geometry={shadeless} material={material} />}
    </>
  );
}
