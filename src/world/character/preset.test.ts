import { describe, expect, it } from 'vitest';
import spec from '../../../art/house-head/spec.json';
import { PALETTE, PALETTE_NAMES } from '../../net/protocol';
import { chimneyOffset, PRESETS } from './preset';

describe('presets', () => {
  it('maps every palette colour to the spec preset of that colour', () => {
    for (const colour of PALETTE) {
      const want = spec.presets.find((p) => p.colour === colour)!;
      expect(PRESETS[colour]).toEqual({
        name: want.name,
        colour,
        eyeStyle: want.eyeStyle,
        doorStyle: want.doorStyle,
        trim: want.trim,
        chimneyX: want.chimneyX,
        glow: want.glow,
      });
      expect(PRESETS[colour].name).toBe(PALETTE_NAMES[colour]);
    }
  });

  it('puts the base chimney where the GLB build asserts it', () => {
    const [x, y, z] = chimneyOffset(0.34);
    expect(x).toBeCloseTo(0.2176, 4);
    expect(y).toBeCloseTo(0.59216, 4);
    expect(z).toBeCloseTo(-0.0768, 4);
  });
});
