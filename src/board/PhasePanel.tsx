import type { ComponentType } from 'react';
import { useRetro } from '../app/store';
import type { Phase } from '../retro/types';
import { ContextPanel } from './ContextPanel';
import { ActionsPanel } from './phases/actions/ActionsPanel';
import { ClusterPanel } from './phases/cluster/ClusterPanel';
import { FinishedPanel } from './phases/done/FinishedPanel';
import { GatherPanel } from './phases/gather/GatherPanel';
import { ReviewPanel } from './phases/review/ReviewPanel';
import { VotePanel } from './phases/vote/VotePanel';

/** Each phase ticket (T10 to T15) registers its board controls here. */
export const PANELS: Partial<Record<Phase, ComponentType>> = {
  context: ContextPanel,
  review: ReviewPanel,
  gather: GatherPanel,
  cluster: ClusterPanel,
  vote: VotePanel,
  actions: ActionsPanel,
  done: FinishedPanel,
};

export function PhasePanel() {
  const phase = useRetro((s) => s.view.phase);
  const Panel = PANELS[phase];
  return Panel ? <Panel /> : <p className="placeholder">This phase has no board controls yet.</p>;
}
