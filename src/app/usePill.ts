import { seaFor } from '../retro/sea';
import { useClientStore } from './clientStore';
import { pillOf, type Pill } from './pill';
import { useOffer, type Offer } from './useOffer';

export function usePill(): { readonly pill: Pill | null; readonly offer: Offer } {
  const offer = useOffer();
  const near = useClientStore((s) => s.nearWhirlpool);
  return { offer, pill: pillOf(offer, near ? seaFor(offer.view.phase) : null) };
}
