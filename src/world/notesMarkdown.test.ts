import { describe, expect, test } from 'vitest';
import { parseInline, parseNotes } from './notesMarkdown';

const plain = (text: string) => [{ text, bold: false }];

describe('parseNotes', () => {
  test('reads every construct the notes write', () => {
    const md = [
      '# Retro notes',
      '',
      'Team page',
      '',
      'Date: 2026-10-07',
      '',
      '## Mood',
      '',
      '- Flat: 1',
      '- Good: 2',
      '',
      '### Release flow (2 votes)',
      '',
      '- To improve: Deploys took an hour',
      '',
      '## Discussed',
      '',
      '1. Release flow',
      '   - Note: Split the **deploy** job',
      '2. Teamwork',
      '',
      '## Actions',
      '',
      '| Outcome | Owner | Due | Link | Status |',
      '| --- | --- | --- | --- | --- |',
      '| Cut deploys \\| to ten minutes | Cyd | 2026-10-28 | https://example.com/a\\|b | not started |',
      '',
    ].join('\n');
    expect(parseNotes(md)).toEqual([
      { kind: 'heading', level: 1, text: plain('Retro notes') },
      { kind: 'paragraph', text: plain('Team page') },
      { kind: 'paragraph', text: plain('Date: 2026-10-07') },
      { kind: 'heading', level: 2, text: plain('Mood') },
      {
        kind: 'list',
        ordered: false,
        items: [
          { marker: '•', text: plain('Flat: 1') },
          { marker: '•', text: plain('Good: 2') },
        ],
      },
      { kind: 'heading', level: 3, text: plain('Release flow (2 votes)') },
      { kind: 'list', ordered: false, items: [{ marker: '•', text: plain('To improve: Deploys took an hour') }] },
      { kind: 'heading', level: 2, text: plain('Discussed') },
      {
        kind: 'list',
        ordered: true,
        items: [
          {
            marker: '1.',
            text: plain('Release flow'),
            under: [
              { text: 'Note: Split the ', bold: false },
              { text: 'deploy', bold: true },
              { text: ' job', bold: false },
            ],
          },
          { marker: '2.', text: plain('Teamwork') },
        ],
      },
      { kind: 'heading', level: 2, text: plain('Actions') },
      {
        kind: 'table',
        header: ['Outcome', 'Owner', 'Due', 'Link', 'Status'].map(plain),
        rows: [['Cut deploys | to ten minutes', 'Cyd', '2026-10-28', 'https://example.com/a|b', 'not started'].map(plain)],
      },
    ]);
  });

  test('a pipe in ordinary text is not a table, and lines of one paragraph join', () => {
    expect(parseNotes('Ship smaller | faster\nand calmer\n\n| not | a table |\n')).toEqual([
      { kind: 'paragraph', text: plain('Ship smaller | faster and calmer') },
      { kind: 'paragraph', text: plain('| not | a table |') },
    ]);
  });

  test('a list ends where a different block starts', () => {
    const blocks = parseNotes('- one\n- two\n1. first\n## After');
    expect(blocks.map((b) => b.kind)).toEqual(['list', 'list', 'heading']);
  });
});

describe('parseInline', () => {
  test('bold runs between pairs of double stars', () => {
    expect(parseInline('Ship **now** and **often**')).toEqual([
      { text: 'Ship ', bold: false },
      { text: 'now', bold: true },
      { text: ' and ', bold: false },
      { text: 'often', bold: true },
    ]);
  });

  test('an unpaired double star stays as typed', () => {
    expect(parseInline('a **b** c ** d')).toEqual([
      { text: 'a ', bold: false },
      { text: 'b', bold: true },
      { text: ' c ** d', bold: false },
    ]);
    expect(parseInline('**')).toEqual(plain('**'));
  });
});
