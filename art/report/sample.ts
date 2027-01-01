import { FORMATS } from '../../src/retro/formats';
import type { Notes } from '../../src/retro/notes';

const { columns } = FORMATS.classic;
const [well, improve, ask] = columns;

/** Invented, generic notes (D1) that fill every part of the report. */
export const SAMPLE: Notes = {
  header: 'For the team page',
  date: '2026-10-13',
  purpose: 'Ship smaller changes, with fewer surprises on release day',
  mood: [0, 1, 2, 4, 1],
  health: [
    { text: 'We release with confidence', total: { sum: 21, n: 8 } },
    { text: 'We have fun', total: { sum: 34, n: 8 } },
    { text: 'We help each other when someone is stuck', total: { sum: 36, n: 8 } },
    { text: 'We know why our work matters', total: { sum: 27, n: 7 } },
    { text: 'We can say what we really think', total: 'too few' },
  ],
  previous: [
    { text: 'Write the runbook', detail: 'Sam, 2026-10-01', status: 'done', rescopedAs: null },
    { text: 'Trial pairing on reviews', detail: 'Ana, 2026-10-03', status: 'carried', rescopedAs: null },
    { text: 'Fix every flaky test', detail: 'Ben, next sprint', status: 'rescoped', rescopedAs: { outcome: 'Quarantine the worst three flaky tests', detail: 'Ben, 2026-10-21' } },
    { text: 'Tidy the backlog', detail: '', status: 'open', rescopedAs: null },
  ],
  columns,
  themes: [
    {
      name: 'Release flow',
      votes: 7,
      cards: [
        { column: well, text: 'The staged rollout caught a bad config before anyone noticed' },
        { column: improve, text: 'Deploys took an hour' },
        { column: improve, text: 'Release notes were late again, and two people wrote the same ones' },
        { column: ask, text: 'Can we release on Fridays?' },
      ],
    },
    {
      name: 'Working together',
      votes: 4,
      cards: [
        { column: well, text: 'Pairing helped' },
        { column: well, text: 'Reviews were quick' },
      ],
    },
    { name: 'Alerts', votes: 1, cards: [{ column: improve, text: 'Too many alerts that nobody acts on' }, { column: ask, text: 'Who owns the alerts?' }] },
  ],
  ungrouped: [{ column: well, text: 'The new coffee machine' }],
  discussed: [{ name: 'Release flow', note: 'Split the deploy job in two, then time each half for a week' }, { name: 'Working together', note: null }],
  experiments: [
    { outcome: 'Trial pairing on reviews for two weeks', owner: 'Ana', due: '2026-10-27', link: null, status: 'not started', confidence: { sum: 11, n: 4 } },
  ],
  insights: [
    { outcome: 'A staged rollout finds a bad config sooner than a longer review does', draft: false, link: 'https://example.com/notes/7' },
    { outcome: 'Most alerts come from two old jobs', draft: false, link: null },
  ],
  actions: [
    { outcome: 'Cut deploys to ten minutes', owner: 'Cyd', due: '2026-10-28', link: 'https://example.com/board/42', status: 'not started', confidence: { sum: 17, n: 4 } },
    { outcome: 'Quarantine the worst three flaky tests', owner: 'Ben', due: '2026-10-21', link: null, status: 'in progress', confidence: 'too few' },
  ],
  open: [
    { outcome: 'Get a second test environment', owner: 'the platform group', outside: true, due: 'next retro', kind: 'action', waited: 2 },
    { outcome: 'Trial pairing on reviews for two weeks', owner: 'Ana', outside: false, due: '2026-10-27', kind: 'experiment', waited: 1 },
    { outcome: 'Cut deploys to ten minutes', owner: 'Cyd', outside: false, due: '2026-10-28', kind: 'action', waited: 0 },
  ],
  rating: { sum: 21, n: 5 },
  nextFacilitator: 'Ben',
};

export const EMPTY: Notes = {
  header: '', date: '2026-10-13', purpose: null, mood: null, health: null, previous: [], columns, themes: [], ungrouped: [], discussed: [], experiments: [], actions: [], insights: [], open: [], rating: null, nextFacilitator: null,
};
