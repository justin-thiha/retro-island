import { Component, useEffect, useState, type ReactNode } from 'react';
import { useClientStore } from './clientStore';
import { reloadOntoLatest } from './serviceWorker';
import './quality.css';

/** Shown only if the island takes a moment to download. */
export function IslandLoading() {
  return (
    <p className="chip island-loading" role="status" data-island-loading>
      Loading the island...
    </p>
  );
}

/** Stands in for the island when its files could not be fetched: the network dropped, or a newer version replaced it. */
export function IslandFailed() {
  const [reloading, setReloading] = useState(false);
  // A plain reload would open the stored page, which asks for the same missing file.
  const reload = () => {
    setReloading(true);
    void reloadOntoLatest('outdated');
  };
  return (
    <div className="chip quality-toast island-failed" role="alert" data-island-failed>
      <p>The island could not load. Reload to try again, or carry on with the board.</p>
      <div className="quality-actions">
        <button type="button" className="btn" data-island-action="reload" disabled={reloading} onClick={reload}>
          {reloading ? 'Reloading...' : 'Reload'}
        </button>
        <button type="button" className="btn" data-island-action="board" onClick={() => useClientStore.getState().chooseQuality('board', true)}>
          Board only
        </button>
      </div>
    </div>
  );
}

const BACK_SHOWN_MS = 8000;

/** Why a phone is on the board again (T116). It asked for the island, so it is told, then left alone. */
export function BackOnBoard() {
  const back = useClientStore((s) => s.backOnBoard);
  useEffect(() => {
    if (!back) return;
    const timer = setTimeout(() => useClientStore.setState({ backOnBoard: false }), BACK_SHOWN_MS);
    return () => clearTimeout(timer);
  }, [back]);
  if (!back) return null;
  return (
    <div className="chip quality-toast island-failed" role="status" data-back-on-board>
      <p>The island ran slowly on this phone, so you are back on the board. Open it again whenever you like.</p>
    </div>
  );
}

/** Keeps the board when the island fails after its code arrived, such as on a model that is missing. */
export class IslandBoundary extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <IslandFailed /> : this.props.children;
  }
}
