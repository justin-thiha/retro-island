import { describe, expect, test } from 'vitest';
import type { Action, ActionId, PlayerId } from '../../../retro/types';
import { flagFields, flagPatch, rebase, toSave, unsaved } from './flagForm';

const draft: Action = {
  id: 'action-1' as ActionId,
  kind: 'action',
  stage: 'draft',
  outcome: 'Write the runbook',
  link: '',
  from: null,
  owner: { kind: 'team' },
  due: { kind: 'next-retro' },
  dueHint: '',
};
const planted: Action = { ...draft, stage: 'planted', progress: 'not started' };
const insight: Action = { id: draft.id, kind: 'insight', stage: 'planted', outcome: 'Pairs are quicker', link: '', from: null, owner: { kind: 'none' }, due: { kind: 'none' }, dueHint: '' };
const ana = { id: 'player-ana' as PlayerId, name: 'Ana' };
const players = [ana] as unknown as Parameters<typeof unsaved>[1];

describe('the flag form', () => {
  test('an untouched form sends nothing and has nothing to lose', () => {
    for (const action of [draft, planted, insight]) {
      const fields = flagFields(action);
      expect(flagPatch(fields, action)).toEqual({});
      expect(unsaved({ action, fields }, players)).toBeNull();
    }
  });

  test('a changed form names each change in words', () => {
    const fields = flagFields(planted);
    const edit = { ...fields, ownerDue: { ...fields.ownerDue, owner: ana.id }, link: 'https://example.com', progress: 'in progress' } as const;
    expect(flagPatch(edit, planted)).toEqual({ owner: { kind: 'player', id: ana.id }, link: 'https://example.com', progress: 'in progress' });
    expect(unsaved({ action: planted, fields: edit }, players)).toEqual({ outcome: 'Write the runbook', details: ['Ana', 'in progress', 'https://example.com'] });
  });

  test('a half-filled owner or due leaves no empty words', () => {
    const fields = flagFields(draft);
    const edit = { ...fields, ownerDue: { ...fields.ownerDue, owner: 'outside', due: 'date' as const } };
    expect(unsaved({ action: draft, fields: edit }, players)).toBeNull();
    expect(unsaved({ action: draft, fields: { ...edit, outcome: 'Write two runbooks' } }, players)).toEqual({ outcome: 'Write two runbooks', details: [] });
  });

  test('an insight turned into an action always sends an owner and a due', () => {
    const fields = { ...flagFields(insight), kind: 'action' as const };
    expect(flagPatch(fields, insight)).toMatchObject({ kind: 'action', owner: { kind: 'none' }, due: { kind: 'none' } });
  });

  test('a removed link is named', () => {
    const linked = { ...planted, link: 'https://example.com' };
    expect(unsaved({ action: linked, fields: { ...flagFields(linked), link: '' } }, players)?.details).toEqual(['link removed']);
  });

  test("someone else's change shows in the form, and what was typed here stays", () => {
    const typed = { ...flagFields(planted), outcome: 'Write two runbooks', ownerDue: { owner: ana.id, name: '', due: 'next-retro' as const, date: '' } };
    const theirs: Action = { ...planted, outcome: 'Write a page', link: 'https://example.com', due: { kind: 'date', date: '2026-10-20' }, progress: 'in progress' };
    const { action, fields } = rebase({ action: planted, fields: typed }, theirs);
    expect(action).toBe(theirs);
    expect(fields).toEqual({ kind: 'action', outcome: 'Write two runbooks', ownerDue: { owner: ana.id, name: '', due: 'date', date: '2026-10-20' }, link: 'https://example.com', progress: 'in progress' });
  });

  test('a save that lands leaves nothing unsaved but what was typed since', () => {
    const fields = { ...flagFields(planted), outcome: 'Write two runbooks' };
    const saved = { ...planted, outcome: 'Write two runbooks' };
    const sent = { action: planted, fields };
    const typedOn = { action: planted, fields: { ...fields, outcome: 'Write two runbooks today' } };
    expect(toSave(rebase(sent, saved))).toBe(false);
    expect(toSave(rebase(typedOn, saved))).toBe(true);
    // Once saved it is no longer a change made here, so the next one from elsewhere shows.
    const linked = rebase({ action: planted, fields: { ...fields, link: 'https://example.com' } }, saved);
    const theirs = { ...saved, outcome: 'Write a page' };
    expect(flagPatch(rebase(linked, theirs).fields, theirs)).toEqual({ link: 'https://example.com' });
  });

  test('a status picked on a draft that Finish plants is still unsaved', () => {
    const fields = { ...flagFields(draft), progress: 'in progress' as const };
    expect(toSave({ action: draft, fields })).toBe(false);
    expect(unsaved(rebase({ action: draft, fields }, planted), players)).toEqual({ outcome: 'Write the runbook', details: ['in progress'] });
  });

  test('a form already on the latest flag is left as it is', () => {
    const edit = { action: planted, fields: flagFields(planted) };
    expect(rebase(edit, planted)).toBe(edit);
  });

  test('spaces around the text are no change', () => {
    const fields = flagFields(planted);
    expect(toSave({ action: planted, fields: { ...fields, outcome: 'Write the runbook ', link: ' ' } })).toBe(false);
  });

  test("an insight turned into an action here takes the owner and due someone else gave it", () => {
    const fields = { ...flagFields(insight), kind: 'action' as const, ownerDue: { owner: 'team', name: '', due: 'next-retro' as const, date: '' } };
    const theirs = { ...planted, outcome: insight.outcome, owner: { kind: 'player' as const, id: ana.id } };
    expect(toSave(rebase({ action: insight, fields }, theirs))).toBe(false);
  });
});
