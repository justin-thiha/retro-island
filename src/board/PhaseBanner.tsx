import { useClientStore } from '../app/clientStore';
import { PHASE_INFO } from './phases';

/** Names the phase the room has just moved to (T95): in sight, or for screen readers alone while a cover plays. */
export function PhaseBanner() {
  const banner = useClientStore((s) => s.phaseBanner);
  return (
    <div className={banner?.shown ? 'phase-banner-slot' : 'sr-only'} role="status">
      {banner && (
        <p key={banner.phase} className="phase-banner" data-phase-banner={banner.phase} data-shown={banner.shown}>
          {PHASE_INFO[banner.phase].label}
        </p>
      )}
    </div>
  );
}
