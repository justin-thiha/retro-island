import { expect, test } from 'vitest';
import { parsePrevious } from '../retro/previous';
import { project } from '../retro/project';
import { runSheet } from '../retro/runsheet';
import { A, as, clustered, F, goTo, play, room, testCtx } from '../retro/testkit';
import { confirmBox } from './confirm';
import { notesContent, notesFile } from './files';

const fresh = { header: null, downloaded: null };

test('stepping back says the timer, and a running topic, are kept', () => {
  const ctx = testCtx();
  const { s: c, t1 } = clustered(ctx);
  const s = play(goTo(c, ctx, 'vote'), ctx, [as(F), { type: 'voting/close' }]);
  const box = (state: typeof s) => {
    const view = project(state, F);
    return confirmBox({ kind: 'back' }, runSheet(view, 0), view, fresh);
  };
  expect(box(s)).toMatchObject({ text: "Go back to Cluster and clarify? This phase's timer keeps its place.", sub: null });
  expect(box(play(s, ctx, [as(F), { type: 'topic/start', theme: t1 }])).sub).toBe('The topic on now stays on for when you return.');
});

test('the finish confirm counts the drafts it plants and drops, and says nothing with none left', () => {
  const ctx = testCtx();
  const s = goTo(room(ctx), ctx, 'actions');
  const sub = (state: typeof s) => {
    const view = project(state, F);
    return confirmBox({ kind: 'finish' }, runSheet(view, 0), view, fresh).sub;
  };
  expect(sub(s)).toBeNull();
  const drafted = play(s, ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time' }]);
  expect(sub(drafted)).toBe('Drafts to plant: 1. Empty drafts to drop: 0.');
  expect(sub(play(drafted, ctx, [as(A), { type: 'action/draft', outcome: '' }]))).toBe('Drafts to plant: 1. Empty drafts to drop: 1.');
});

test('the finish header starts from the last finish, until something is typed', () => {
  const ctx = testCtx();
  const actions = goTo(room(ctx), ctx, 'actions');
  const header = (state: typeof actions, typed: string | null) => {
    const view = project(state, F);
    return confirmBox({ kind: 'finish' }, runSheet(view, 0), view, { header: typed, downloaded: null }).field?.value;
  };
  expect(header(actions, null)).toBe('');
  const reopened = play(actions, ctx, [as(F), { type: 'retro/finish', header: 'Team page' }], [as(F), { type: 'phase/back' }]);
  expect(header(reopened, null)).toBe('Team page');
  expect(header(reopened, '')).toBe('');
  expect(header(reopened, 'Another')).toBe('Another');
});

test('closing the room says whether the notes as they are now were downloaded', () => {
  const ctx = testCtx();
  const saved = (state: typeof actions) => notesContent(project(state, F), null);
  const close = (state: typeof actions, downloaded: string | null) => {
    const view = project(state, F);
    return confirmBox({ kind: 'closeRoom' }, runSheet(view, 0), view, { header: null, downloaded });
  };
  const NEVER = 'The notes have not been downloaded in this tab. Download them first.';
  const CHANGED = 'The notes have changed since they were downloaded in this tab. Download them first.';
  const SAME = 'The notes were downloaded in this tab and have not changed since.';

  const actions = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time', plant: true }]);
  expect(close(actions, null)).toMatchObject({ text: 'Close the room? Cannot be undone. It ends the retro for everyone and wipes the room.', sub: NEVER });
  expect(close(actions, saved(actions)).sub).toBe(SAME);

  // Finishing closes the votes, so the notes say more than the draft did.
  const done = play(actions, ctx, [as(F), { type: 'retro/finish', header: 'Team page' }]);
  expect(close(done, saved(actions)).sub).toBe(CHANGED);
  expect(close(done, saved(done)).sub).toBe(SAME);

  const reopened = play(done, ctx, [as(F), { type: 'phase/back' }]);
  expect(close(reopened, saved(done)).sub).toBe(SAME);
  const edited = play(reopened, ctx, [as(A), { type: 'action/edit', id: actions.actions[0]!.id, patch: { outcome: 'Halve the build time' } }]);
  expect(close(edited, saved(done)).sub).toBe(CHANGED);
});

test('the notes file is a dated draft until the retro is finished, and pastes back with an empty draft on the board', () => {
  const ctx = testCtx();
  const now = new Date(2026, 9, 7).getTime();
  const actions = play(goTo(room(ctx), ctx, 'actions'), ctx, [as(A), { type: 'action/draft', outcome: 'Halve the deploy time', plant: true }], [as(A), { type: 'action/draft', outcome: '' }]);
  const draft = notesFile(project(actions, F), null, now);
  expect(draft.name).toBe('retro-notes-draft-2026-10-07.md');
  expect(parsePrevious(draft.text)).toMatchObject({ ok: true, value: [{ text: 'Halve the deploy time' }] });
  ctx.now = now;
  const done = play(actions, ctx, [as(F), { type: 'retro/finish', header: '' }]);
  expect(notesFile(project(done, F), null, now + 86_400_000).name).toBe('retro-notes-2026-10-07.md');
});
