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
    for (const text of [SAMPLE.header, SAMPLE.date, SAMPLE.purpose!, ...cards.map((c) => c.text), ...SAMPLE.themes.map((t) => t.name), ...SAMPLE.previous.map((p) => p.text), ...SAMPLE.actions.flatMap((a) => [a.outcome, a.owner!, a.due!])]) {
      expect(html).toContain(text);
    }
    expect(html).toContain('Now: Quarantine the worst three flaky tests (Ben, 2026-10-21)');
  });

  test('an unfinished or empty part says so, and an untaken mood is left out', () => {
    const html = render(EMPTY);
    for (const text of ['Not set.', 'None.', 'No cards were revealed.', 'No topics discussed.', 'No actions agreed.', 'Not chosen.']) expect(html).toContain(text);
    expect(html).not.toContain('Mood');
  });

  test('what players type stays text', () => {
    const html = render({ ...EMPTY, header: '<script>alert(1)</script>', ungrouped: [{ column: 'well', text: '<img src=x onerror=alert(1)>' }] });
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
