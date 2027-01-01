import { PHASE_INFO } from '../board/phases';
import type { PlayerView } from '../retro/project';
import type { Score, ThemeId } from '../retro/types';
import { voteTarget } from '../world/aimedTheme';
import { openAt, spotById, type StationOpen, type StationSpot } from '../world/stations/station';
import { trailing, useClientStore, type WrapUpSpot } from './clientStore';
import { useRetro } from './store';

/** What the island offers where the player stands and looks. The prompt words it for keys, the pill for a thumb. */
export interface Offer {
  readonly view: PlayerView;
  readonly following: boolean;
  /** The theme aimed at while voting is open. */
  readonly target: ThemeId | null;
  /** The summit printout is aimed at. */
  readonly reading: boolean;
  readonly station: StationSpot | null;
  readonly open: StationOpen | null;
  readonly opensBoard: boolean;
  readonly spot: WrapUpSpot | null;
  /** The phase the board is on: the summit hosts actions and then done, so an open station names this, not its own. */
  readonly here: string;
  /** What E does, or null where it does nothing. */
  readonly interact: (() => void) | null;
  readonly takePebble: (() => void) | null;
  readonly sayConfidence: ((score: Score) => void) | null;
}

/**
 * An open station opens the board, which already shows the current phase's panel, so the world
 * and the board share one flow per action. Aiming at the summit printout does the same:
 * once the retro is finished the board's panel is the notes.
 */
export function useOffer(): Offer {
  const view = useRetro((s) => s.view);
  const dispatch = useRetro((s) => s.dispatch);
  const id = useClientStore((s) => s.station);
  const reading = useClientStore((s) => s.aim?.kind === 'notes');
  const following = useClientStore(trailing);
  const target = useClientStore((s) => voteTarget(s.aim, view));
  const spot = useClientStore((s) => s.wrapUp);
  const station = id ? spotById(id) : null;
  const open = station ? openAt(station, view) : null;
  const opensBoard = open?.kind === 'board' || open?.kind === 'crystal' || reading;
  const panel = !reading && open?.kind === 'crystal' ? 'crystal' : 'phase';
  // While following, the station underfoot is not the one in view (T86).
  const interact = following
    ? null
    : target !== null
      ? () => void dispatch({ type: 'vote/cast', theme: target })
      : opensBoard
        ? () => useClientStore.getState().openBoard(panel)
        : null;
  return {
    view,
    following,
    target,
    reading,
    station,
    open,
    opensBoard,
    spot,
    here: PHASE_INFO[view.phase].label,
    interact,
    takePebble: following || target === null ? null : () => void dispatch({ type: 'vote/take', theme: target }),
    sayConfidence: following || spot?.at !== 'flag' ? null : (score) => void dispatch({ type: 'confidence/vote', action: spot.action, score }),
  };
}
