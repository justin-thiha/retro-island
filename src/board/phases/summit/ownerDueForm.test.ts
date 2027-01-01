import { describe, expect, test } from 'vitest';
import type { ActionDue, ActionOwner, PlayerId } from '../../../retro/types';
import { DEFAULT_OWNER_DUE, dueOf, fieldsOf, ownerDuePatch, ownerOf, unfilled } from './ownerDueForm';

const ana = { kind: 'player', id: 'player-ana' as PlayerId } as const;
const saved: { owner: ActionOwner; due: ActionDue } = { owner: ana, due: { kind: 'date', date: '2026-10-20' } };

describe('the owner and due controls', () => {
  test('start as the team and next retro, complete without a click', () => {
    expect([ownerOf(DEFAULT_OWNER_DUE), dueOf(DEFAULT_OWNER_DUE), unfilled(DEFAULT_OWNER_DUE)]).toEqual([{ kind: 'team' }, { kind: 'next-retro' }, null]);
  });

  test('hold every owner and due without changing it', () => {
    for (const owner of [{ kind: 'team' }, ana, { kind: 'outside', name: 'Sam' }, { kind: 'none' }] as const) expect(ownerOf(fieldsOf(owner, saved.due))).toEqual(owner);
    for (const due of [{ kind: 'next-retro' }, saved.due, { kind: 'none' }] as const) expect(dueOf(fieldsOf(ana, due))).toEqual(due);
  });

  test('someone outside needs a name and a date needs picking', () => {
    expect(unfilled({ ...DEFAULT_OWNER_DUE, owner: 'outside', name: ' ' })).toBe('owner-name');
    expect(unfilled({ ...DEFAULT_OWNER_DUE, owner: 'outside', name: 'Sam' })).toBeNull();
    expect(unfilled({ ...DEFAULT_OWNER_DUE, due: 'date' })).toBe('due-date');
  });

  test('a patch names only what changed, whatever was typed and then left', () => {
    const f = fieldsOf(saved.owner, saved.due);
    expect(ownerDuePatch({ ...f, name: 'typed, then switched back' }, saved)).toEqual({});
    expect(ownerDuePatch({ ...f, owner: 'none' }, saved)).toEqual({ owner: { kind: 'none' } });
    expect(ownerDuePatch({ ...f, date: '2026-10-21' }, saved)).toEqual({ due: { kind: 'date', date: '2026-10-21' } });
  });
});
