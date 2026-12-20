import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE, type Colour } from '../net/protocol';
import type { PlayerId } from '../retro/types';
import { admittedColour, BRAND_RED, headIconSvg } from './favicon';

describe('headIconSvg', () => {
  it('matches the static red icon the page loads before joining', () => {
    expect(readFileSync('public/favicon.svg', 'utf8').trim()).toBe(headIconSvg(BRAND_RED));
  });

  it.each(PALETTE)('paints %s as the body with well-formed shades', (colour) => {
    const svg = headIconSvg(colour);
    expect(svg).toContain(`fill="${colour}"`);
    for (const [, hex] of svg.matchAll(/fill="(#[^"]*)"/g)) expect(hex).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});

describe('admittedColour', () => {
  const you = 'p1' as PlayerId;
  const players = new Map<PlayerId, { colour: Colour }>([[you, { colour: '#A8E6C4' }]]);

  it('is null before the welcome names the player', () => {
    expect(admittedColour(null, players, null)).toBeNull();
  });

  it('is the colour the room admitted, not the one the tab asked for', () => {
    expect(admittedColour(you, players, null)).toBe('#A8E6C4');
  });

  it.each(['removed', 'replaced', 'room-closed'] as const)('is null once refused as %s', (reason) => {
    expect(admittedColour(you, players, { reason } as never)).toBeNull();
  });
});
