import { useState } from 'react';
import { reloadOntoLatest, useUpdateReady, type Place } from './serviceWorker';
import './join.css';

/** Shown only outside a room. */
export function UpdateNotice() {
  if (!useUpdateReady()) return null;
  return (
    <div className="update-ready" role="status" data-update-ready>
      <p>A new version is ready</p>
      <ReloadButton place="outside" />
    </div>
  );
}

export function ReloadButton({ place, autoFocus = false }: { place: Exclude<Place, 'room'>; autoFocus?: boolean }) {
  const [reloading, setReloading] = useState(false);
  const reload = () => {
    setReloading(true);
    void reloadOntoLatest(place);
  };
  return (
    <button type="button" data-reload autoFocus={autoFocus} disabled={reloading} onClick={reload}>
      {reloading ? 'Reloading...' : 'Reload'}
    </button>
  );
}
