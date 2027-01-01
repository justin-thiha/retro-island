// The sea's surface: the flat toon sea with look.json `sea.foam` painted on it before the light, so
// foam takes the same ramp, shadows and fog as the water. The look is option A2 of
// art/island/water/lab.html: a rim at the waterline, a line that rolls in to it, and flecks beyond.

import { Color, DataTexture, LinearFilter, RedFormat, Vector2, type MeshToonMaterial } from 'three';
import { SHORE_TEXELS, type ShoreField } from '../ground/shore';
import { WHIRLPOOL } from '../whirlpool';
import { LOOK, PALETTE } from './palette';
import { toonMaterial } from './toon';

const FOAM = LOOK.sea.foam;

export interface Sea {
  readonly material: MeshToonMaterial;
  /** The foam's clock, and how much of the foam shows. */
  readonly time: { value: number };
  readonly shown: { value: number };
  dispose(): void;
}

const float = (v: number) => v.toFixed(4);
const pair = (v: readonly number[]) => `vec2(${v.map(float).join(', ')})`;

// Edges are softened over the metres one pixel covers: MSAA never smooths an edge drawn inside a
// surface, and far foam would crawl without it.
const FOAM_GLSL = /* glsl */ `
  #define FOAM_WIDTH ${float(FOAM.width)}
  #define FOAM_REACH ${float(FOAM.width * FOAM.line.reach)}
  #define FLECK_CELL ${float(FOAM.fleck.cell)}
  varying vec2 vSea;
  uniform sampler2D shoreMap;
  uniform float shoreSize;
  uniform vec2 shoreSpan;
  uniform float foamTime;
  uniform float foamShown;
  uniform vec3 foamColour;

  float foamHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  float foamNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(foamHash(i), foamHash(i + vec2(1.0, 0.0)), f.x),
      mix(foamHash(i + vec2(0.0, 1.0)), foamHash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  /** 1 below the edge, 0 above it, blended over one pixel. */
  float below(float edge, float v, float pixel) {
    return clamp((edge - v) / pixel + 0.5, 0.0, 1.0);
  }

  /** 0 at the whirlpool's rim, which would slice the foam, to 1 a little way off it. */
  float clearOfWhirlpool(vec2 p) {
    return smoothstep(${FOAM.whirlpoolFade.map(float).join(', ')}, distance(p, vec2(${float(WHIRLPOOL.x)}, ${float(WHIRLPOOL.z)})) - ${float(WHIRLPOOL.radius)});
  }

  /** How far across the rolling line a phase sits: 0 at its middle, half its thickness at its edges. */
  float acrossLine(float phase, float thick) {
    return abs(fract(phase - thick * 0.5 + 0.5) - 0.5);
  }

  // Most of the sea carries no foam, so each part leaves as soon as nothing of it can show here.
  float foamAmount() {
    float shore = mix(shoreSpan.x, shoreSpan.y, texture2D(shoreMap, vSea / shoreSize + 0.5).r);
    float shorePixel = max(fwidth(shore), 0.0001);
    float pixel = length(fwidth(vSea));
    if (shore < FOAM_REACH) {
      float phase = shore / FOAM_REACH + foamTime * ${float(FOAM.line.rate)};
      float linePixel = shorePixel / FOAM_REACH;
      // The line thins to nothing at its reach, and breaks where the noise runs low.
      float thick = ${float(FOAM.line.thick)} * (1.0 - shore / FOAM_REACH);
      bool pastRim = shore > FOAM_WIDTH * ${float(FOAM.rim[0]! + FOAM.rim[1]!)} + shorePixel;
      if (pastRim && acrossLine(phase, thick) > (thick + linePixel) * 0.5) return 0.0;
      thick *= clearOfWhirlpool(vSea);
      float n = foamNoise(vSea * ${float(FOAM.noiseScale)} + foamTime * vec2(0.7, 0.4));
      float rim = below(FOAM_WIDTH * (${float(FOAM.rim[0]!)} + ${float(FOAM.rim[1]!)} * n), shore, shorePixel);
      float line = below(thick * 0.5, acrossLine(phase, thick), linePixel) * min(1.0, thick / linePixel) * (1.0 - below(${float(FOAM.line.breaks)}, n, max(pixel * ${float(FOAM.noiseScale)}, 0.0001)));
      return max(rim, line);
    }
    if (pixel > ${float(FOAM.fleck.radius)}) return 0.0;
    vec2 drift = foamTime * ${pair(FOAM.fleck.drift)};
    vec2 g = vSea / FLECK_CELL + drift;
    vec2 cell = floor(g);
    float h = foamHash(cell);
    if (h > ${float(FOAM.flecks)}) return 0.0;
    vec2 middle = cell + 0.25 + 0.5 * vec2(foamHash(cell + 17.0), foamHash(cell + 31.0));
    float off = length((g - middle) * vec2(1.0, ${float(FOAM.fleck.squash)}));
    if (off > (${float(FOAM.fleck.radius)} + pixel) / FLECK_CELL) return 0.0;
    float life = fract(foamTime * ${float(FOAM.fleck.renew)} + h * 7.0);
    float r = ${float(FOAM.fleck.radius / FOAM.fleck.cell)} * min(1.0, 3.0 * (1.0 - abs(life * 2.0 - 1.0)));
    r *= clearOfWhirlpool((middle - drift) * FLECK_CELL);
    return below(r, off, pixel / FLECK_CELL) * smoothstep(pixel, pixel * 2.0, r * FLECK_CELL);
  }`;

/** One sea for one shore. Its owner advances `time` and disposes it. */
export function createSea(shore: ShoreField): Sea {
  const map = new DataTexture(shore.data, SHORE_TEXELS, SHORE_TEXELS, RedFormat);
  map.minFilter = LinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  // Starts with the rolling line half way in, so reduced motion, which holds the clock here, still shows it.
  const time = { value: 0.5 / FOAM.line.rate };
  const shown = { value: 1 };
  const uniforms = {
    shoreMap: { value: map },
    shoreSize: { value: shore.size },
    shoreSpan: { value: new Vector2(shore.near, shore.far) },
    foamTime: time,
    foamShown: shown,
    foamColour: { value: new Color(PALETTE[FOAM.role]) },
  };
  const material = toonMaterial('sea', { opacity: LOOK.sea.opacity }).clone();
  material.customProgramCacheKey = () => 'sea-foam';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSea = (modelMatrix * vec4(transformed, 1.0)).xz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FOAM_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor = mix(diffuseColor, vec4(foamColour, ${float(FOAM.opacity)}), foamAmount() * foamShown);`);
  };
  return {
    material,
    time,
    shown,
    dispose() {
      map.dispose();
      material.dispose();
    },
  };
}
