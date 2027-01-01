import type { PlayerView } from '../retro/project';
import { LIMITS } from '../retro/rules';

/**
 * Who sees what (D5), in plain words for the help panel. The rules themselves live in
 * src/retro/project.ts and rules.ts; change this with them. Numbers come from LIMITS.
 */
export const ANONYMITY: readonly { readonly id: string; readonly title: string; readonly text: string }[] = [
  {
    id: 'text',
    title: 'What you write',
    text: `Only you can read your card until the facilitator reveals the cards. Not even the facilitator can read it before that. A reveal turns over every waiting card at once, in shuffled order. It takes at least ${LIMITS.revealMinCards} cards from at least ${LIMITS.revealMinAuthors} people, unless the facilitator chooses to reveal fewer.`,
  },
  {
    id: 'counts',
    title: 'While you write',
    text: `Everyone else sees only how many cards wait in each column. That count updates every ${LIMITS.pendingStepMs / 1000} seconds and at each reveal, never as you add a card.`,
  },
  {
    id: 'authors',
    title: 'Who wrote it',
    text: "Nobody is shown who wrote a card, the facilitator included, unless the facilitator uses Reveal authors. That cannot be undone. From then on everyone sees the writer's initials and colour on every revealed card, including cards revealed later.",
  },
  {
    id: 'clarify',
    title: 'Ask to clarify',
    text: 'The request goes only to the person who wrote the card, if they are still here, and does not say who asked.',
  },
  {
    id: 'answers',
    title: 'Moods, health check, confidence and rating',
    text: `Only you see your own answers. While one is open, others see only how many people have answered. Once it closes, everyone sees the totals, but only where ${LIMITS.moodHistogramMin} or more people answered.`,
  },
  {
    id: 'pebbles',
    title: 'Pebbles',
    text: 'Only you see where you put your pebbles. While voting is open, others see only how many people have used all of theirs. Once it closes, everyone sees the total on each theme, however few people voted.',
  },
  {
    id: 'reactions',
    title: 'Reactions on the board',
    text: 'A reaction to a topic or a card on the board shows only as a total. The total updates every few seconds, never as you react. Nobody is shown who reacted.',
  },
  {
    id: 'named',
    title: 'What does carry your name',
    text: 'Raised hands and the owners of actions are shown to everyone, and a reaction you make on the island shows over your head. People can also see where your character stands, but not what you answer there.',
  },
];

/** Where this retro stands, for someone who joined after the button was pressed. */
export function authorsLine(view: Pick<PlayerView, 'authorsRevealed'>): string {
  return view.authorsRevealed ? 'In this retro, authors have been revealed.' : 'In this retro, authors have not been revealed.';
}
