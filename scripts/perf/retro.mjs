// A room for a perf tool: the page that opens it, players made of a socket alone, and a retro played
// to Agree actions through the app's own events, so what is measured is an island with every station in use.
import { randomBytes } from 'node:crypto';
import { APP, ROOM } from './env.mjs';

/** Creates a room in `page` as its facilitator, past setup and onto the island. Returns the room's ID. */
export async function openRoom(page) {
  await page.goto(`${APP}?quality=high`, { timeout: 120_000 });
  await page.getByText('Share this link with your team').waitFor({ timeout: 60_000 });
  await page.getByLabel('Your name').fill('Walker');
  await page.getByRole('radio', { name: 'coral', exact: true }).check();
  // The tab that created the room holds Join until its facilitator link is ticked as saved, then opens setup.
  await page.locator('[data-link-saved]').check();
  await page.getByRole('button', { name: 'Join' }).click();
  const steps = page.locator('[data-setup] [data-setup-nav]');
  await steps.first().waitFor({ timeout: 60_000 });
  await steps.last().click();
  await page.locator('[data-setup] [data-setup-action="open"]').click();
  await page.locator('[data-setup]').waitFor({ state: 'detached', timeout: 15_000 });
  return /#\/r\/([A-Za-z0-9_-]{22})/.exec(page.url())[1];
}

/** Another player: a socket that sends poses and events and draws nothing. */
export function bot(roomId, i, colour) {
  const token = randomBytes(16).toString('base64url');
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://${ROOM}/parties/retro-room/${roomId}`);
    const timer = setTimeout(() => rej(new Error(`bot ${i} got no welcome`)), 20_000);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'join', protocol: 3, token, name: `Bot ${i + 1}`, initials: `B${(i + 1) % 10}`, colour }));
    const replies = new Map();
    const dispatch = (event) =>
      new Promise((ok, no) => {
        const id = crypto.randomUUID();
        replies.set(id, (msg) => (msg.type === 'ack' ? ok() : no(new Error(`bot ${i} ${event.type}: ${JSON.stringify(msg.reason)}`))));
        ws.send(JSON.stringify({ type: 'event', id, event }));
      });
    ws.onmessage = (e) => {
      const msg = JSON.parse(String(e.data));
      if (msg.type === 'ack' || msg.type === 'reject') replies.get(msg.id)?.(msg);
      if (msg.type === 'welcome') {
        clearTimeout(timer);
        res({ send: (m) => ws.send(JSON.stringify(m)), dispatch, close: () => ws.close() });
      }
      if (msg.type === 'refused') rej(new Error(`bot ${i} refused: ${e.data}`));
    };
  });
}

/** Drafts that come from the signposts rather than from here. */
const CARRIED = 2;
/** The most outcomes a room holds (LIMITS.actions, src/retro/rules.ts), as every kind the summit draws apart. */
const OUTCOMES = [
  ...Array(8).fill({ kind: 'action', plant: true }),
  ...Array(8).fill({ kind: 'experiment', plant: true }),
  ...Array(CARRIED).fill({ kind: 'action', plant: false, carried: true }),
  ...Array(2).fill({ kind: 'action', plant: false }),
  ...Array(4).fill({ kind: 'experiment', plant: false }),
  ...Array(16).fill({ kind: 'insight', plant: true }),
];
/** A flag for each action and experiment, drafts included. Insights stand as lanterns. */
export const FLAGS = OUTCOMES.filter((o) => o.kind !== 'insight').length;
const COLUMNS = ['well', 'improve', 'ask'];
const THEMES = 6;
/** The fewest a health check takes. */
const STATEMENTS = 5;

/** The page facilitates; the bots write, vote and answer. */
export async function playToSummit(page, bots) {
  const view = () => page.evaluate(() => window.__retro.view());
  const facilitate = async (event) => {
    const refused = await page.evaluate((e) => window.__retro.dispatch(e), event);
    if (refused) throw new Error(`${event.type}: ${JSON.stringify(refused)}`);
  };
  const seen = (test, arg) => page.waitForFunction(test, arg, { timeout: 15_000 });
  const advance = async (phase) => {
    await facilitate({ type: 'phase/advance' });
    await seen((p) => window.__retro.view().phase === p, phase);
  };
  const everyone = (event) => Promise.all([facilitate(event(0)), ...bots.map((b, i) => b.dispatch(event(i + 1)))]);

  await facilitate({ type: 'health/set', statements: Array.from({ length: STATEMENTS }, (_, i) => `Statement ${i + 1}`) });
  await seen(() => window.__retro.view().health.statements.length > 0);
  const [statement] = (await view()).health.statements;
  await everyone((i) => ({ type: 'mood/log', mood: (i % 4) + 1 }));
  await everyone((i) => ({ type: 'health/score', statement: statement.id, score: (i % 5) + 1 }));
  await facilitate({ type: 'previous/set', items: Array.from({ length: 8 }, (_, i) => ({ text: `Item ${i + 1}`, ownerHint: '', due: '' })) });

  await advance('review');
  const { previous } = await view();
  // A board has a colour for each of these, and the carried and re-scoped items each leave a draft action.
  await facilitate({ type: 'previous/mark', id: previous[0].id, status: { kind: 'done' } });
  await facilitate({ type: 'previous/mark', id: previous[1].id, status: { kind: 'carried' } });
  await facilitate({ type: 'previous/mark', id: previous[2].id, status: { kind: 'rescoped', outcome: 'A smaller item', ownerHint: '', due: null } });

  await advance('gather');
  for (const column of COLUMNS) await everyone((i) => ({ type: 'card/add', column, text: `Card ${i + 1} ${column}` }));
  const cards = (bots.length + 1) * COLUMNS.length;
  await facilitate({ type: 'cards/reveal', force: true });
  await seen((n) => window.__retro.view().cards.length === n, cards);

  await advance('cluster');
  const revealed = (await view()).cards;
  for (let t = 0; t < THEMES && t * 2 + 1 < revealed.length; t++) {
    await facilitate({ type: 'theme/create', name: `Theme ${t + 1}`, cards: [revealed[t * 2].id, revealed[t * 2 + 1].id] });
  }
  const { themes } = await view();
  // Two thirds of the rest are stacked; the others stay loose in the meadow.
  await Promise.all(revealed.slice(THEMES * 2).map((c, i) => i % 3 !== 0 && facilitate({ type: 'card/assign', card: c.id, theme: themes[i % themes.length].id })));
  await facilitate({ type: 'crystal/place', card: revealed[0].id });

  await advance('vote');
  await everyone((i) => ({ type: 'vote/cast', theme: themes[i % themes.length].id }));
  await facilitate({ type: 'voting/close' });
  await facilitate({ type: 'topic/start', theme: themes[0].id });

  await advance('actions');
  for (const [i, { kind, plant, carried }] of OUTCOMES.entries()) if (!carried) await facilitate({ type: 'action/draft', kind, outcome: `Outcome ${i + 1}`, plant });
  await seen((n) => window.__retro.view().actions.length === n, OUTCOMES.length);
}
