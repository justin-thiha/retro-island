import { describe, expect, test } from 'vitest';
import { MIRO_PASTE_LIMIT, actionsClip, summaryClip, themesClip, type Clip } from './miro';
import { formatOf, type ColumnId } from './formats';
import type { NotesView } from './notes';
import type { PublicCard } from './project';
import { A, B, F } from './testkit';
import type { Action, ActionId, CardId, Insight, PlayerId, ThemeId } from './types';

const T1 = 't1' as ThemeId;
const T2 = 't2' as ThemeId;
let n = 0;
const card = (column: ColumnId, text: string, theme: ThemeId | null): PublicCard => ({
  id: `c${++n}` as CardId,
  column,
  text,
  theme,
  author: { initials: 'QZ', colour: '#F7B6C8' } as unknown as NonNullable<PublicCard['author']>,
});

const action = (over: Partial<Action> = {}): Action =>
  ({
    id: 'a1' as ActionId,
    kind: 'action',
    stage: 'planted',
    outcome: 'Halve the deploy time',
    owner: { kind: 'player', id: A },
    due: { kind: 'date', date: '2026-10-20' },
    link: 'https://example.com/deploys',
    from: null,
    dueHint: '',
    progress: 'in progress',
    ...over,
  }) as Action;

const insight = (over: Partial<Insight> = {}): Insight => ({
  id: 'i1' as ActionId,
  kind: 'insight',
  stage: 'planted',
  outcome: 'Reviews are the bottleneck',
  link: 'https://example.com/chart',
  from: null,
  owner: { kind: 'none' },
  due: { kind: 'none' },
  dueHint: '',
  ...over,
});

const view = (over: Partial<NotesView> = {}): NotesView => ({
  purpose: 'Look back',
  format: formatOf('classic'),
  previous: [],
  cards: [
    card('ask', 'Who owns CI?', T1),
    card('well', 'Fast "green" builds', T1),
    card('improve', 'A\tB\n<b>&', T2),
    card('well', 'Lunch', null),
  ],
  themes: [
    { id: T1, name: 'Builds' },
    { id: T2, name: 'Focus' },
  ],
  topic: null,
  discussed: [T2],
  topicNotes: {},
  actions: [action()],
  confidence: { kind: 'open', answered: 0 },
  rating: { kind: 'open', answered: 0 },
  players: [
    { id: F, name: 'Fay', colour: 'teal', present: true },
    { id: A, name: 'Ana', colour: 'gold', present: true },
    { id: B, name: 'Ben', colour: 'plum', present: false },
  ],
  nextFacilitator: B,
  mood: { kind: 'closed', histogram: [0, 1, 0, 2, 0] },
  health: { kind: 'off' },
  votes: { kind: 'closed', spent: 3, tallies: { [T1]: 1, [T2]: 2 }, order: [T2, T1], agenda: [] as never },
  ...over,
});

const grid = (c: Clip) => c.text.split('\n').map((l) => l.split('\t'));
const htmlGrid = (c: Clip) =>
  [...c.html.matchAll(/<tr>(.*?)<\/tr>/g)].map((r) =>
    [...r[1]!.matchAll(/<td>(.*?)<\/td>/g)].map((d) => d[1]!.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&')),
  );
const inLimit = (clips: readonly Clip[]) => {
  for (const c of clips) {
    expect(c.html.length).toBeLessThanOrEqual(MIRO_PASTE_LIMIT);
    expect(c.text.length).toBeLessThanOrEqual(MIRO_PASTE_LIMIT);
  }
  expect(clips.map((c) => [c.part, c.parts])).toEqual(clips.map((_, i) => [i + 1, clips.length]));
};

describe('themesClip', () => {
  test('one row per theme by votes: its title, then its cards prefixed with their column, ungrouped cards last', () => {
    const [clip, ...rest] = themesClip(view());
    expect(rest).toEqual([]);
    const want = [
      ['Focus (2 votes)', 'To improve: A B <b>&'],
      ['Builds (1 vote)', 'Went well: Fast "green" builds', 'Questions: Who owns CI?'],
      ['Ungrouped', 'Went well: Lunch'],
    ];
    expect(grid(clip!)).toEqual(want);
    expect(htmlGrid(clip!)).toEqual(want);
    expect(clip).toMatchObject({ part: 1, parts: 1 });
  });

  test('card text is escaped in the HTML', () => {
    const { html } = themesClip(view())[0]!;
    expect(html).toContain('A B &lt;b&gt;&amp;');
    expect(html).toContain('&quot;green&quot;');
    expect(html).not.toContain('<b>');
  });

  test('ties keep creation order, and an open vote names no tally', () => {
    const titles = (v: NotesView) => grid(themesClip(v)[0]!).map((r) => r[0]);
    const tied = view({ votes: { kind: 'closed', spent: 2, tallies: { [T1]: 1, [T2]: 1 }, order: [T1, T2], agenda: [] as never } });
    expect(titles(tied)).toEqual(['Builds (1 vote)', 'Focus (1 vote)', 'Ungrouped']);
    expect(titles(view({ votes: { kind: 'open', spent: 0 } }))).toEqual(['Builds', 'Focus', 'Ungrouped']);
  });

  test('nothing revealed is nothing to copy', () => {
    expect(themesClip(view({ cards: [], themes: [] }))).toEqual([]);
  });

  const themeCards = (theme: ThemeId, count: number) => Array.from({ length: count }, (_, i) => card('well', `${theme}-${i} `.padEnd(140, 'x'), theme));

  test('no cell is empty in either form, however uneven the themes', () => {
    const uneven = view({ cards: [...themeCards(T1, 7), card('ask', 'Alone', null)] });
    for (const clip of themesClip(uneven)) {
      expect(grid(clip).map((r) => r.length)).toEqual([1, 8, 2]);
      expect([...grid(clip), ...htmlGrid(clip)].flat()).not.toContain('');
    }
  });

  test('a payload just over the limit splits in two, between themes', () => {
    expect(themesClip(view({ cards: [...themeCards(T1, 18), ...themeCards(T2, 17)] }))).toHaveLength(1);
    const two = themesClip(view({ cards: [...themeCards(T1, 18), ...themeCards(T2, 19)] }));
    expect(two.map((c) => grid(c).map((r) => [r[0], r.length]))).toEqual([[['Focus (2 votes)', 20]], [['Builds (1 vote)', 19]]]);
    inLimit(two);
  });

  test('a theme too long for one paste continues on a row that repeats its title, losing no card', () => {
    const cards = Array.from({ length: 90 }, (_, i) => card('well', `card ${i} `.padEnd(140, '&'), T1));
    const clips = themesClip(view({ cards: [...cards, card('ask', 'Alone', null)], themes: [{ id: T1, name: 'Builds' }] }));
    expect(clips.length).toBeGreaterThan(2);
    inLimit(clips);
    const rows = clips.flatMap(grid);
    expect(rows.at(-1)).toEqual(['Ungrouped', 'Questions: Alone']);
    const theme = rows.slice(0, -1);
    expect(theme.map((r) => r[0])).toEqual(['Builds (1 vote)', ...theme.slice(1).map(() => 'Builds (1 vote) (continued)')]);
    expect(theme.flatMap((r) => r.slice(1))).toEqual(cards.map((c) => `Went well: ${c.text}`));
  });

  // The last card grows a character at a time, so its paste passes through exactly the limit.
  test.each([
    ['one row', 40, 0],
    ['a continued row', 79, 1],
  ])('%s fills a paste to the last character and no further', (_, count, part) => {
    const lengths = Array.from({ length: 140 }, (_, extra) => {
      const cards = Array.from({ length: count }, (_, i) => card('well', 'x'.repeat(i === count - 1 ? extra + 1 : 130), T1));
      const clips = themesClip(view({ cards, themes: [{ id: T1, name: 'Builds' }] }));
      inLimit(clips);
      return clips[part]!.html.length;
    });
    expect(Math.max(...lengths)).toBe(MIRO_PASTE_LIMIT);
  });
});

describe('actionsClip', () => {
  test('a row per action under its columns, then the next facilitator', () => {
    const actions = [
      action(),
      action({ stage: 'draft', outcome: 'Write\nthe runbook', owner: { kind: 'team' }, due: { kind: 'next-retro' }, link: '', dueHint: 'next sprint' }),
      action({ owner: { kind: 'outside', name: 'Sam' }, due: { kind: 'none' } }),
      action({ owner: { kind: 'none' } }),
      action({ owner: { kind: 'player', id: 'gone' as PlayerId }, link: 'a|b' }),
    ];
    const want = [
      ['Outcome', 'Owner', 'Due', 'Link', 'Status', 'Kind'],
      ['Halve the deploy time', 'Ana', '2026-10-20', 'https://example.com/deploys', 'in progress', 'action'],
      ['Write the runbook', 'the team', 'next retro', '-', 'draft', 'action'],
      ['Halve the deploy time', 'Sam', '-', 'https://example.com/deploys', 'in progress', 'action'],
      ['Halve the deploy time', '-', '2026-10-20', 'https://example.com/deploys', 'in progress', 'action'],
      ['Halve the deploy time', 'someone who left', '2026-10-20', 'a|b', 'in progress', 'action'],
      ['Next facilitator', 'Ben', '', '', '', ''],
    ];
    const [clip] = actionsClip(view({ actions }));
    expect(grid(clip!)).toEqual(want);
    expect(htmlGrid(clip!)).toEqual(want);
  });

  test('experiments come first and insights last, an insight with a dash for owner, due and status', () => {
    const actions = [insight(), action(), insight({ outcome: 'Fridays are quiet', link: '' }), action({ kind: 'experiment', outcome: 'Trial pairing' })];
    expect(grid(actionsClip(view({ actions }))[0]!).slice(1, -1)).toEqual([
      ['Trial pairing', 'Ana', '2026-10-20', 'https://example.com/deploys', 'in progress', 'experiment'],
      ['Halve the deploy time', 'Ana', '2026-10-20', 'https://example.com/deploys', 'in progress', 'action'],
      ['Reviews are the bottleneck', '-', '-', 'https://example.com/chart', '-', 'insight'],
      ['Fridays are quiet', '-', '-', '-', '-', 'insight'],
    ]);
  });

  test('counts the insights when there is nothing to do', () => {
    expect(grid(actionsClip(view({ actions: [insight()] }))[0]!).map((r) => r[0])).toEqual(['Outcome', 'No actions or experiments, 1 insight.', 'Reviews are the bottleneck', 'Next facilitator']);
  });

  test('says so when no actions were agreed and nobody was chosen', () => {
    expect(grid(actionsClip(view({ actions: [], nextFacilitator: null }))[0]!).map((r) => r.slice(0, 2))).toEqual([
      ['Outcome', 'Owner'],
      ['No actions agreed.', ''],
      ['Next facilitator', 'not chosen'],
    ]);
  });

  test('a split grid repeats its heading and names the next facilitator once, last', () => {
    const clips = actionsClip(view({ actions: Array.from({ length: 28 }, () => action({ outcome: 'o'.repeat(280) })) }));
    expect(clips).toHaveLength(2);
    inLimit(clips);
    for (const c of clips) expect(grid(c)[0]![0]).toBe('Outcome');
    expect(clips.map((c) => grid(c).filter((r) => r[0] === 'Next facilitator').length)).toEqual([0, 1]);
  });
});

describe('summaryClip', () => {
  test('purpose, mood, previous actions, discussed topics and the recap, as one list', () => {
    const previous = [
      { id: 'p1', text: 'Tidy <CI>', ownerHint: 'Sam', due: 'Fri', status: { kind: 'done' } },
      { id: 'p2', text: 'Demo', ownerHint: '', due: '', status: { kind: 'carried' } },
    ] as unknown as NotesView['previous'];
    const [clip] = summaryClip(view({ previous }));
    const lines = clip!.text.split('\n');
    expect(lines[0]).toBe('- Purpose: Look back');
    expect(lines[1]).toMatch(/^- Mood: .+ 0, .+ 1, .+ 0, .+ 2, .+ 0$/);
    expect(lines.slice(2)).toEqual([
      '- Previous action: Tidy <CI> (Sam, Fri): done',
      '- Previous action: Demo: carried',
      '- Discussed: Focus',
      '- Recap: 3 people, 4 cards, 2 themes, 1 of 2 previous actions done',
    ]);
    expect(clip!.html).toMatch(/^<ul>(<li>[^<]+<\/li>){6}<\/ul>$/);
    expect(clip!.html).toContain('Tidy &lt;CI&gt;');
  });

  test('a topic with a note carries it on the same line', () => {
    expect(summaryClip(view({ topicNotes: { [T2]: 'Fewer meetings,\nmore pairing' } }))[0]!.text).toContain('\n- Discussed: Focus: Fewer meetings, more pairing\n');
  });

  test('closed confidence votes and the rating sit before the recap, by average or as too few answers', () => {
    const actions = [action(), action({ id: 'a2' as ActionId, outcome: 'Fewer meetings' })];
    const confidence = { kind: 'closed', totals: { ['a1' as ActionId]: { sum: 13, n: 3 }, ['a2' as ActionId]: null } } as const;
    const lines = (rating: NotesView['rating']) => summaryClip(view({ actions, confidence, rating }))[0]!.text.split('\n').slice(-4, -1);
    expect(lines({ kind: 'closed', total: { sum: 21, n: 5 } })).toEqual([
      '- How sure we are: Halve the deploy time: 4.3 of 5 (3 answers)',
      '- How sure we are: Fewer meetings: too few answers',
      '- Worth the time: 4.2 of 5 (5 answers)',
    ]);
    expect(lines({ kind: 'closed', total: null })[2]).toBe('- Worth the time: too few answers');
  });

  test('a withheld mood is left out, and empty sections say so', () => {
    const { text } = summaryClip(view({ purpose: '', discussed: [], cards: [], mood: { kind: 'closed', histogram: null } }))[0]!;
    expect(text).not.toContain('Mood');
    expect(text).toContain('- Purpose: not set\n- Previous actions: none\n- Discussed: no topics');
  });
});

test('no copy carries an author, even after authors are revealed', () => {
  for (const c of [...themesClip(view()), ...actionsClip(view()), ...summaryClip(view())]) {
    expect(c.html + c.text).not.toMatch(/QZ|F7B6C8|player-/);
  }
});
