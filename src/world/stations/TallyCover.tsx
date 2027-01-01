import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Bone, CylinderGeometry, Skeleton, SkinnedMesh, type Group, type Mesh } from 'three';
import fx from '../../../art/motion/fx.json';
import { useClientStore } from '../../app/clientStore';
import { sincePlayed, type Beats } from '../fx/useBeats';
import type { Ground } from '../ground/ground';
import { place } from '../look/KitInstances';
import { DEPTH } from '../look/meshKind';
import type { PaletteRole } from '../look/palette';
import type { Prop } from '../look/scenery';
import { paintedParts } from '../look/shapes';
import { toonMaterial } from '../look/toon';
import { COVER } from './layout';
import { BROKEN_MS, buildTallyCover, poseChunks } from './coverShape';

const { pad } = fx.tallyCover;

/** The pad the cover stands on, which stays when the cover is gone. */
export function coverPadProp(ground: Ground): Prop {
  const flat = new CylinderGeometry(pad.radius - 0.05, pad.radius + 0.05, pad.height, 12).translate(0, pad.height / 2, 0).toNonIndexed();
  flat.computeVertexNormals();
  return { shape: paintedParts([[flat, pad.colour as PaletteRole]]), at: [place(COVER.x, ground.heightAt(COVER.x, COVER.z), COVER.z)] };
}

/**
 * The cover over the vote station. It stands while voting is open, and voting closing breaks it. Where the
 * celebration does not play it is simply gone.
 */
export function TallyCover({ standing, beats, ground }: { standing: boolean; beats: Beats; ground: Ground }) {
  const group = useRef<Group>(null);
  const whole = useRef<Mesh>(null);
  const { cover, cracked, bones } = useMemo(() => {
    const cover = buildTallyCover();
    const cracked = new SkinnedMesh(cover.cracked, toonMaterial('white', { vertexColors: true, kind: 'skinned' }));
    const bones = cover.chunks.map(({ centre }) => {
      const bone = new Bone();
      bone.position.copy(centre);
      return bone;
    });
    cracked.add(...bones);
    cracked.updateMatrixWorld(true);
    cracked.bind(new Skeleton(bones));
    cracked.castShadow = true;
    cracked.customDepthMaterial = DEPTH.skinned;
    // Its bounds do not follow the chunks.
    cracked.frustumCulled = false;
    cracked.visible = false;
    return { cover, cracked, bones };
  }, []);
  useEffect(
    () => () => {
      cover.whole.dispose();
      cover.cracked.dispose();
      cracked.skeleton.dispose();
    },
    [cover, cracked],
  );

  // ShaderWarmup links the chunks' own material but not their ink or their shadow, which no other mesh may have
  // drawn by the time the cover breaks. So one frame draws them with nothing in them, and again when the recipe changes.
  const recipe = useClientStore((s) => s.recipe);
  const linkedFor = useRef<typeof recipe>(null);

  useFrame(() => {
    const played = beats.current.votes;
    const ms = played?.show ? sincePlayed(played) : null;
    const broken = ms !== null && ms < BROKEN_MS;
    const linking = !broken && linkedFor.current !== recipe;
    if (linking) linkedFor.current = recipe;
    cracked.visible = broken || linking;
    cover.cracked.setDrawRange(0, linking ? 0 : Infinity);
    if (broken) poseChunks(cover.chunks, bones, ms);
    if (whole.current) whole.current.visible = standing && !broken;
    if (group.current) group.current.userData.state = broken ? 'broken' : standing ? 'whole' : null;
  });

  return (
    <group ref={group} name="tally-cover" position={[COVER.x, ground.heightAt(COVER.x, COVER.z) + pad.height, COVER.z]}>
      <mesh ref={whole} name="tally-cover-whole" visible={false} geometry={cover.whole} material={toonMaterial('white', { vertexColors: true })} castShadow receiveShadow />
      <primitive object={cracked} name="tally-cover-chunks" />
    </group>
  );
}
