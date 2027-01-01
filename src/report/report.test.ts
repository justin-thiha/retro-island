import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { EMPTY, SAMPLE } from '../../art/report/sample';
import { buildNotes, type Notes } from '../retro/notes';
import { project } from '../retro/project';
import { A, B, C, EVERYONE, F, add, as, goTo, play, room, testCtx } from '../retro/testkit';
import { Report } from './Report';

const render = (notes: Notes) => renderToStaticMarkup(createElement(Report, { notes }));
const count = (html: string, needle: string) => html.split(needle).length - 1;

describe('Report', () => {
  test('says everything the notes say', () => {
    const html = render(SAMPLE);
    const cards = [...SAMPLE.themes.flatMap((t) => t.cards), ...SAMPLE.ungrouped];
    for (const text of [SAMPLE.header, SAMPLE.date, SAMPLE.purpose!, ...cards.map((c) => c.text), ...SAMPLE.themes.map((t) => t.name), ...SAMPLE.previous.map((p) => p.text), ...SAMPLE.health!.map((h) => h.text), ...SAMPLE.discussed.flatMap((t) => [t.name, t.note ?? '']), ...[...SAMPLE.experiments, ...SAMPLE.actions].flatMap((a) => [a.outcome, a.owner!, a.due!]), ...SAMPLE.insights.map((i) => i.outcome)]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('Now: Quarantine the worst three flaky tests (Ben, 2026-10-21)');
  });

  test('an unfinished or empty part says so, and an untaken mood is left out', () => {
    const html = render(EMPTY);
    for (const text of ['Not set.', 'None.', 'No cards were revealed.', 'No topics discussed.', 'No actions agreed.', 'Not chosen.']) expect(html).toContain(text);
    expect(html).not.toContain('Mood');
    expect(html).not.toContain('Health');
  });

  test('lists experiments, then actions, then insights, each under its own heading', () => {
    const html = render(SAMPLE);
    const at = ['>Experiments<', SAMPLE.experiments[0]!.outcome, '>Actions<', SAMPLE.actions[0]!.outcome, '>Insights<', SAMPLE.insights[0]!.outcome].map((text) => html.indexOf(text));
    expect(at).not.toContain(-1);
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  test('a retro with only insights says so, and gives them no owner, due or status', () => {
    const html = render({ ...EMPTY, insights: SAMPLE.insights });
    expect(html).toContain('No actions or experiments, 2 insights.');
    for (const text of ['>Experiments<', '<dt>Owner</dt>', '<dt>Due</dt>', '<dt>Status</dt>']) expect(html).not.toContain(text);
  });

  test('an action with no owner and no due shows a dash for each', () => {
    const html = render({ ...EMPTY, actions: [{ ...SAMPLE.actions[0]!, owner: null, due: null }] });
    expect(count(html, '<dd>-</dd>')).toBe(2);
  });

  test('lists what waits on someone outside, the longest wait first, and nothing the team owns', () => {
    const open = [
      { outcome: 'Ask for a licence', owner: 'Sam', outside: true, due: null, kind: 'action', waited: 0 },
      { outcome: 'Ours to do', owner: 'the team', outside: false, due: 'next retro', kind: 'action', waited: 5 },
      { outcome: 'Get a test account', owner: 'Kit', outside: true, due: 'next retro', kind: 'experiment', waited: 3 },
    ] as const;
    const html = render({ ...EMPTY, open: [...open].sort((a, b) => b.waited - a.waited) });
    const list = html.slice(html.indexOf('>Waiting on others<'));
    expect(list.indexOf('Get a test account')).toBeGreaterThan(0);
    expect(list.indexOf('Ask for a licence')).toBeGreaterThan(list.indexOf('Get a test account'));
    for (const text of ['<dd>3 retros</dd>', '<dd>New this retro</dd>']) expect(list).toContain(text);
    expect(html).not.toContain('Ours to do');
    expect(render(EMPTY)).not.toContain('Waiting on others');
  });

  test('what players type stays text', () => {
    const html = render({ ...EMPTY, header: '<script>alert(1)</script>', ungrouped: [{ column: EMPTY.columns[0]!, text: '<img src=x onerror=alert(1)>' }] });
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
  });

  test('only a web address becomes a link', () => {
    const action = SAMPLE.actions[0]!;
    const links = (link: string) => count(render({ ...EMPTY, actions: [{ ...action, link }] }), '<a ');
    expect(links('https://example.com/a|b')).toBe(1);
    expect(links('javascript:alert(1)')).toBe(0);
    expect(links('the team board')).toBe(0);
  });

  test('carries no author or player id, even after authors are revealed', () => {
    const ctx = testCtx();
    let s = play(goTo(room(ctx), ctx, 'gather'), ctx, add(A, 'Reviews were quick'), add(B, 'Pairing helped'), add(C, 'Deploys were slow', 'improve'));
    s = play(goTo(s, ctx, 'cluster'), ctx, [as(F), { type: 'cards/reveal', force: true }], [as(F), { type: 'authors/reveal' }]);
    const view = project(s, F);
    expect(view.cards[0]).toHaveProperty('author');
    const notes = buildNotes(view, '', '2026-10-07');
    for (const card of notes.ungrouped) expect(Object.keys(card).sort()).toEqual(['column', 'text']);
    const html = render(notes);
    expect(html).toContain('Reviews were quick');
    for (const id of EVERYONE) expect(html).not.toContain(id);
  });
});
