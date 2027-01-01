import type { Phase } from '../retro/types';

/** Generic retrospective copy (D1). Display order comes from PHASES. */
export const PHASE_INFO: Readonly<Record<Phase, { readonly label: string; readonly goal: string }>> = {
  context: {
    label: 'Set the context',
    goal: 'Agree why we are here and share how the last stretch felt.',
  },
  review: {
    label: 'Review previous actions',
    goal: 'Go through the actions from last time and mark each one done, still relevant or re-scoped.',
  },
  gather: {
    label: 'Gather reflections',
    goal: 'Write a card for anything worth raising, in the column it fits. Cards stay face down until the reveal.',
  },
  cluster: {
    label: 'Cluster and clarify',
    goal: 'Group related cards into themes and ask for clarity on anything unclear.',
  },
  vote: {
    label: 'Vote and discuss',
    goal: 'Spend your pebbles on the themes worth discussing, then talk through the top ones.',
  },
  actions: {
    label: 'Agree actions',
    goal: 'Turn the discussion into actions. Each one needs only its outcome.',
  },
  done: {
    label: 'Retro finished',
    goal: 'The notes are printed at the summit. The facilitator keeps the file.',
  },
};
