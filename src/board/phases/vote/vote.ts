import { mayStart, slotsTaken } from '../../../retro/agenda';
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
  readonly startable: boolean;
}

export function startedThemes(view: PlayerView): ThemeId[] {
  return view.topic === null ? [...view.discussed] : [...view.discussed, view.topic.theme];
}

export function ranking(view: PlayerView): Ranked[] | null {
  const votes = view.votes;
  if (votes.kind === 'open') return null;
  const { agenda } = votes;
  const started = startedThemes(view);
  const names = new Map(view.themes.map((t) => [t.id, t.name]));
  return votes.order.map((theme): Ranked => {
    const listed = agenda.kind === 'clear' ? agenda.topics.includes(theme) : agenda.sure.includes(theme);
    const standing: Standing =
      view.topic?.theme === theme
        ? 'running'
        : view.discussed.includes(theme)
          ? 'discussed'
          : listed
            ? 'agenda'
            : agenda.kind === 'pick' && agenda.tied.includes(theme)
              ? 'tied'
              : 'off';
    return {
      theme,
      name: names.get(theme) ?? '',
      tally: votes.tallies[theme] ?? 0,
      standing,
      startable: standing !== 'running' && mayStart(agenda, theme, started),
    };
  });
}

export function picksLeft(view: PlayerView): number | null {
  const votes = view.votes;
  if (votes.kind === 'open' || votes.agenda.kind === 'clear') return null;
  return votes.agenda.slots - slotsTaken(votes.agenda.tied, startedThemes(view));
}

export function mineOn(view: PlayerView, theme: ThemeId): number {
  return view.votes.mine.filter((t) => t === theme).length;
}
