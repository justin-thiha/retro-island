import type { Column, Phase } from '../retro/types';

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
    goal: 'Write cards on what went well, what to improve and what to ask. They stay face down until the reveal.',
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
    goal: 'Turn the discussion into actions, each with an owner and a due date.',
  },
  done: {
    label: 'Retro finished',
    goal: 'The notes are printed at the summit. The facilitator keeps the file.',
  },
};

/** The three card columns: the question each asks, its colour, and a darker shade for edges. */
export const COLUMN_INFO: Readonly<
  Record<Column, { readonly question: string; readonly colour: string; readonly shade: string }>
> = {
  well: { question: 'What went well?', colour: '#1A7A42', shade: '#125C31' },
  improve: { question: 'What could be improved?', colour: '#C93F27', shade: '#96301E' },
  ask: { question: 'What questions remain?', colour: '#2459B8', shade: '#1A4289' },
};
