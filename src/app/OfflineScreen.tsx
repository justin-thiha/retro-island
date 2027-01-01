import { useEffect } from 'react';
import './join.css';

export function OfflineScreen({ onRetry }: { onRetry: () => void }) {
  useEffect(() => {
    // The network can return before this screen is up.
    if (navigator.onLine) onRetry();
    window.addEventListener('online', onRetry);
    return () => window.removeEventListener('online', onRetry);
  }, []);
  return (
    <main className="join">
      <section className="closed" role="status" data-offline-screen>
        <h1>You are offline</h1>
        <p>A retro needs a connection; this page will retry when you are back online.</p>
      </section>
    </main>
  );
}
