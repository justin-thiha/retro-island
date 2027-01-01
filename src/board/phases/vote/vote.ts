import { openSlots } from '../../../retro/agenda';
import type { PlayerView } from '../../../retro/project';
import type { ThemeId } from '../../../retro/types';

export type Standing = 'running' | 'discussed' | 'agenda' | 'tied' | 'off';

export const STANDING_LABEL: Readonly<Record<Standing, string>> = {
  running: 'Discussing now',
  discussed: 'Discussed',
  agenda: 'On the agenda',
  tied: 'Tied, facilitator picks',
  off: 'Not on the agenda',
};

export interface Ranked {
  readonly theme: ThemeId;
  readonly name: string;
  readonly tally: number;
  readonly standing: Standing;
  /** On the agenda the votes made, whatever has happened to the theme since. */
  readonly suggested: boolean;
}

export function startedThemes(view: PlayerView): ThemeId[] {
  return view.topic === null ? [...view.discussed] : [...view.discussed, view.topic.theme];
}

export function ranking(view: PlayerView): Ranked[] | null {
  const votes = view.votes;
  if (votes.kind === 'open') return null;
  const { agenda } = votes;
  const names = new Map(view.themes.map((t) => [t.id, t.name]));
  return votes.order.map((theme): Ranked => {
    const listed = agenda.kind === 'clear' ? agenda.topics.includes(theme) : agenda.sure.includes(theme);
    const tied = agenda.kind === 'pick' && agenda.tied.includes(theme);
    const standing: Standing =
      view.topic?.theme === theme
        ? 'running'
        : view.discussed.includes(theme)
          ? 'discussed'
          : listed
            ? 'agenda'
            : tied
              ? 'tied'
              : 'off';
    return {
      theme,
      name: names.get(theme) ?? '',
      tally: votes.tallies[theme] ?? 0,
      standing,
      suggested: listed || tied,
    };
  });
}

export function picksLeft(view: PlayerView): number | null {
  const votes = view.votes;
  if (votes.kind === 'open' || votes.agenda.kind === 'clear') return null;
  return openSlots(votes.agenda, startedThemes(view));
}

/** Why a pebble cannot go on `theme` now, in the button's own words, or null when it can. */
export function castBlock(view: PlayerView, theme: ThemeId): string | null {
  if (view.you.pebblesLeft === 0) return 'None left';
  return mineOn(view, theme) >= view.rules.maxOnOneTheme ? 'Limit reached' : null;
}

export function mineOn(view: PlayerView, theme: ThemeId): number {
  return view.votes.mine.filter((t) => t === theme).length;
}

/** The tallest stack drawn. A tally can reach 160: ten pebbles from each of sixteen players. */
export const MAX_STACK = 24;

/** Pebbles drawn in a stack: the tally, capped. The number beside it stays exact. */
export const stackHeight = (tally: number): number => Math.min(tally, MAX_STACK);

/** At this width and under, the plinths are one compact list. vote.css switches at the same width. */
const COMPACT_PX = 560;
const PLINTH_PX = 125;

/** Plinth columns for `count` themes in a scene `width` px wide. Themes that need more rows are split evenly over them. */
export function plinthColumns(count: number, width: number): number {
  if (count === 0 || width <= COMPACT_PX) return 1;
  const rows = Math.ceil(count / Math.floor(width / PLINTH_PX));
  return Math.ceil(count / rows);
}

/** The wall that hides the totals: up while voting is open, breaking once at a close this client watched, then gone. */
export type Wall = 'standing' | 'breaking' | 'down';

/**
 * The wall after a view. `watched` is whether the scene is on screen and may move. A first render, a reload and a
 * close nobody watched go straight to `down`, and so does a break that is looked away from, so nothing replays.
 */
export function nextWall(was: Wall | null, kind: PlayerView['votes']['kind'], watched: boolean): Wall {
  if (kind === 'open') return 'standing';
  return watched && (was === 'standing' || was === 'breaking') ? 'breaking' : 'down';
}
