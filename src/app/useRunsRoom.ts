import { useClientStore } from './clientStore';
import { useRetro } from './store';

/** Whether this page shows the facilitator's controls. A phone never does: its facilitator takes part as a player does (D24). */
export function useRunsRoom(): boolean {
  const facilitating = useRetro((s) => s.view.you.isFacilitator);
  const phone = useClientStore((s) => s.phone);
  return facilitating && !phone;
}
