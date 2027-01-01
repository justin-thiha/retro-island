import type { CSSProperties, ReactNode } from 'react';
import { PALETTE } from '../../world/look/palette';
import './scene.css';

/** Every palette role as `--pal-<role>`, so a scene's CSS takes its colours from look.json. */
const PALETTE_VARS = Object.fromEntries(Object.entries(PALETTE).map(([role, colour]) => [`--pal-${role}`, colour])) as CSSProperties;

/**
 * One picture that fills the board body, with the panel's content in a column on top of it.
 * `backdrop` is SVG in a 1400 by 640 box. It is anchored to the bottom centre and never drawn
 * smaller than life, so its ground stays under whatever stands just above the tray.
 * Signs and the tray are the `scene-sign` and `scene-tray` classes.
 */
export function Scene({ backdrop, children }: { backdrop: ReactNode; children: ReactNode }) {
  return (
    <div className="scene" style={PALETTE_VARS}>
      <svg className="scene-backdrop" viewBox="0 0 1400 640" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {backdrop}
      </svg>
      {children}
    </div>
  );
}
