import type { PlayerView } from '../retro/project';
import type { ThemeId } from '../retro/types';
import type { Aim } from './aimTarget';

export function aimedTheme(aim: Aim | null, view: PlayerView): ThemeId | null {
  if (aim?.kind === 'tower') return view.themes.find((t) => t.id === aim.id)?.id ?? null;
  if (aim?.kind === 'card') return view.cards.find((c) => c.id === aim.id)?.theme ?? null;
  return null;
}

export function voteTarget(aim: Aim | null, view: PlayerView): ThemeId | null {
  return view.phase === 'vote' && view.votes.kind === 'open' ? aimedTheme(aim, view) : null;
}

export function votePrompt(view: PlayerView, theme: ThemeId): string {
  const name = view.themes.find((t) => t.id === theme)?.name ?? '';
  const left = view.you.pebblesLeft;
  if (left === 0) return `All your pebbles are down. Q: take one back from ${name}`;
  return `E: drop a pebble on ${name} (${left} left). Q: take one back`;
}
