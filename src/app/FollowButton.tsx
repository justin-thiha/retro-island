import type { CSSProperties } from 'react';
import { useClientStore } from './clientStore';

/** Starts or stops following the facilitator (T86). `where` tells the tag's button from the board's. */
export function FollowButton({ where, label, className, style }: { where: 'tag' | 'board'; label: string; className?: string; style?: CSSProperties }) {
  const following = useClientStore((s) => s.following);
  return (
    <button
      type="button"
      className={className}
      style={style}
      data-follow={where}
      data-following={String(following)}
      onClick={() => useClientStore.getState().setFollowing(!following)}
    >
      {following ? 'Stop following' : label}
    </button>
  );
}

const ON_TAG: CSSProperties = {
  minHeight: 24,
  padding: '2px 10px',
  border: '2px solid #1d2433',
  borderRadius: 999,
  background: '#fffdf6',
  color: '#1d2433',
  font: '600 13px system-ui, sans-serif',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  pointerEvents: 'auto',
};

/** The button on the facilitator's name tag. A locked pointer cannot click it, and the open board covers the island. */
export function TagFollowButton() {
  const free = useClientStore((s) => s.input.mode === 'explore' && !s.input.locked);
  const touch = useClientStore((s) => s.touch);
  return free ? <FollowButton where="tag" label="Follow" style={touch ? { ...ON_TAG, minHeight: 44 } : ON_TAG} /> : null;
}
