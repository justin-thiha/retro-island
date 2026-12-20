import type { Pebbles, PlayerId, Theme, ThemeId, VoteRules } from './types';

export type Agenda =
  | { readonly kind: 'clear'; readonly topics: readonly ThemeId[] }
  | {
      readonly kind: 'pick';
      readonly sure: readonly ThemeId[];
      readonly tied: readonly ThemeId[];
      readonly slots: number;
    };

/** Ties for the last place may push the agenda this many topics past `topics`. */
const TIE_ALLOWANCE = 2;

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const PLACES = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const word = (n: number) => WORDS[n] ?? String(n);
const place = (n: number) => PLACES[n] ?? `number ${n}`;

/** The tie rule in words, for the vote panel. With today's rules it reads as it always has. */
export function tieRule(rules: Pick<VoteRules, 'topics'>): string {
  const n = rules.topics;
  const most = word(n + TIE_ALLOWANCE);
  const top = n === 1 ? 'The top theme by votes is discussed.' : `The top ${word(n)} themes by votes are discussed.`;
  return `${top} If themes tie for ${place(n)} place and including them all makes ${most} topics or fewer, they are all discussed; otherwise the facilitator picks among the tied themes.`;
}

export function tallies(
  themes: readonly Theme[],
  votes: Readonly<Record<PlayerId, Pebbles>>,
): Record<ThemeId, number> {
  const out: Record<ThemeId, number> = {};
  for (const t of themes) out[t.id] = 0;
  for (const pebbles of Object.values(votes)) {
    for (const theme of pebbles) {
      const n = out[theme];
      if (n !== undefined) out[theme] = n + 1;
    }
  }
  return out;
}

export function rank(themes: readonly Theme[], count: Readonly<Record<ThemeId, number>>): ThemeId[] {
  return themes
    .map((t, i) => ({ id: t.id, i, n: count[t.id] ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((t) => t.id);
}

/** The topic agenda for `topics` places (VoteRules.topics). */
export function agenda(themes: readonly Theme[], count: Readonly<Record<ThemeId, number>>, topics: number): Agenda {
  const voted = rank(themes, count).filter((id) => (count[id] ?? 0) > 0);
  const last = voted[topics - 1];
  if (last === undefined || voted.length === topics) return { kind: 'clear', topics: voted };
  const cut = count[last] ?? 0;
  const sure = voted.filter((id) => (count[id] ?? 0) > cut);
  const tied = voted.filter((id) => count[id] === cut);
  if (sure.length + tied.length <= topics + TIE_ALLOWANCE) return { kind: 'clear', topics: [...sure, ...tied] };
  return { kind: 'pick', sure, tied, slots: topics - sure.length };
}

export function slotsTaken(tied: readonly ThemeId[], started: readonly ThemeId[]): number {
  return new Set(started.filter((t) => tied.includes(t))).size;
}

export function mayStart(a: Agenda, theme: ThemeId, started: readonly ThemeId[]): boolean {
  if (a.kind === 'clear') return a.topics.includes(theme);
  if (a.sure.includes(theme)) return true;
  if (!a.tied.includes(theme)) return false;
  if (started.includes(theme)) return true;
  return slotsTaken(a.tied, started) < a.slots;
}
