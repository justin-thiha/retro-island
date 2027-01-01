import type { PlayerView } from '../../retro/project';
import type { ThemeId } from '../../retro/types';
import { onGround, type Source } from '../fx/burst';
import type { ImpactName } from '../fx/impact';
import type { Ground } from '../ground/ground';
import { STOPS } from '../ground/stops';
import { signLayout } from '../signLayout';
import { flags, PEBBLE_RADIUS, pebbles, towers } from '../stations/layout';
import { motionKey, numberedKeys, type Motion } from './diff';

export interface Impact {
  readonly effect: ImpactName;
  readonly place: Source;
  /** The tower a pebble comes down on. */
  readonly tower?: ThemeId;
}

/** What shows where a motion's thing comes down, or null. A card never gets one (D22). */
export function impactOf({ kind, key }: Motion, view: PlayerView, { heightAt }: Pick<Ground, 'heightAt'>): Impact | null {
  switch (kind) {
    case 'settle': {
      const list = pebbles(view, towers(view, heightAt));
      const pebble = list[numberedKeys(list.map((p) => p.theme), (theme, k) => motionKey('settle', theme, k)).indexOf(key)];
      return pebble ? { effect: 'impactPebble', place: { x: pebble.x, z: pebble.z, ground: pebble.y - PEBBLE_RADIUS }, tower: pebble.theme } : null;
    }
    case 'unfurl': {
      const flag = flags(view, heightAt).find((f) => motionKey('unfurl', f.action) === key);
      return flag ? { effect: 'impactFlag', place: onGround(heightAt, flag.x, flag.z) } : null;
    }
    case 'topple': {
      const spot = signLayout(view.previous.length)[view.previous.findIndex((p) => motionKey('topple', p.id) === key)];
      if (!spot) return null;
      // It falls backwards, away from the way its boards face.
      const along = { x: -Math.sin(spot.ry), z: -Math.cos(spot.ry) };
      return { effect: 'impactSignpost', place: { ...onGround(heightAt, STOPS.signs.x + spot.x, STOPS.signs.z + spot.z), along } };
    }
    case 'land':
    case 'flip':
    case 'grow':
    case 'carry':
    case 'catch':
      return null;
  }
}
