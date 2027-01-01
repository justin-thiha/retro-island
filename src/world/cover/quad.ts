// The one full-screen quad every cover is drawn with: the lab's shader (art/motion/fx-lab.html), with the iris worked out in place of a mask.

import { Camera, Color, LinearFilter, Mesh, NoColorSpace, PlaneGeometry, Scene, ShaderMaterial, TextureLoader, Vector2, type Texture, type WebGLRenderer } from 'three';
import contextMask from '../../../art/motion/masks/context.png';
import finishMask from '../../../art/motion/masks/finish.png';
import voteMask from '../../../art/motion/masks/vote.png';
import fx from '../../../art/motion/fx.json';
import { LOOK, PALETTE, type PaletteRole } from '../look/palette';
import type { Mask } from '../transitions';
import { reach, type Outline } from './iris';
import type { Look } from './stage';

const MASKS: Readonly<Record<Mask, string>> = { context: contextMask, vote: voteMask, finish: finishMask };
const MASK_SIZE = new Vector2(512, 288);
const OUTLINE = fx.covers.teleport.outline as unknown as Outline;
/** Below this width in CSS pixels the lab thins the ink. */
const WIDE_PX = 700;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMask;
  uniform vec2 uFit, uTexel, uView, uCentre, uOutline[${OUTLINE.length}];
  uniform vec3 uMain, uBand, uInk;
  uniform float uShare, uOut, uWidth, uInkPx, uAlpha, uReach;
  varying vec2 vUv;
  float at(vec2 u) {
    float m = texture2D(uMask, u).r;
    return uOut > 0.5 ? 1.0 - m : m;
  }
  // How far outside the outline drawn at this scale, in half screen heights; negative inside.
  float outside(vec2 p, float scale) {
    if (scale <= 0.0) return 1e3;
    float near = 1e9, side = 1.0;
    for (int i = 0; i < ${OUTLINE.length}; i++) {
      vec2 a = uOutline[i] * scale, b = uOutline[(i + 1) % ${OUTLINE.length}] * scale;
      vec2 e = a - b, w = p - b;
      vec2 off = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
      near = min(near, dot(off, off));
      bvec3 crossed = bvec3(p.y >= b.y, p.y < a.y, e.x * w.y > e.y * w.x);
      if (all(crossed) || all(not(crossed))) side = -side;
    }
    return side * sqrt(near);
  }
  void main() {
    if (uAlpha >= 0.0) {
      gl_FragColor = vec4(uMain, uAlpha);
      #include <colorspace_fragment>
      return;
    }
    // How far past the edge this pixel is, and past the band behind it, in pixels.
    float px, behind;
    float front = uShare * (1.0 + uWidth + 0.04) - 0.02;
    if (uReach > 0.0) {
      vec2 p = (vUv - uCentre) * 2.0 * vec2(uView.x / uView.y, 1.0);
      px = outside(p, (1.0 - front) * uReach) * uView.y * 0.5;
      behind = outside(p, (1.0 - front + uWidth) * uReach) * uView.y * 0.5;
    } else {
      // The mask is the order its pixels are covered in, 0 first; its slope turns that into ink widths. It is dithered, so each sample is averaged with its neighbours.
      vec2 u = (vUv - 0.5) * uFit + 0.5, e = uTexel * 2.0;
      float r = at(u + vec2(e.x, 0.0)), l = at(u - vec2(e.x, 0.0)), t = at(u + vec2(0.0, e.y)), b = at(u - vec2(0.0, e.y));
      float d = front - (at(u) + r + l + t + b) / 5.0;
      float slope = max(length(vec2(r - l, t - b) / (2.0 * e) * uFit / uView), 1e-5);
      px = d / slope;
      behind = (d - uWidth) / slope;
    }
    float cover = smoothstep(-0.7, 0.7, px);
    float edge = 1.0 - smoothstep(uInkPx - 0.7, uInkPx + 0.7, px);
    float line = 1.0 - smoothstep(uInkPx * 0.6 - 0.7, uInkPx * 0.6 + 0.7, abs(behind));
    vec3 c = mix(uMain, uBand, 1.0 - smoothstep(-0.7, 0.7, behind));
    gl_FragColor = vec4(mix(c, uInk, max(edge, line)), cover);
    #include <colorspace_fragment>
  }`;

const colour = (role: string) => new Color(PALETTE[role as PaletteRole]);

export class CoverQuad {
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly masks = new Map<Mask, Texture>();
  private live = true;
  private readonly uniforms = {
    uMask: { value: null as Texture | null },
    uFit: { value: new Vector2(1, 1) },
    uTexel: { value: new Vector2(1 / MASK_SIZE.x, 1 / MASK_SIZE.y) },
    uView: { value: new Vector2(1, 1) },
    uCentre: { value: new Vector2(0.5, 0.5) },
    uOutline: { value: OUTLINE.map(([x, y]) => new Vector2(x, y)) },
    uMain: { value: new Color() },
    uBand: { value: new Color() },
    uInk: { value: new Color(LOOK.outline.colour) },
    uShare: { value: 0 },
    uOut: { value: 0 },
    uWidth: { value: 0 },
    uInkPx: { value: 0 },
    uAlpha: { value: -1 },
    uReach: { value: 0 },
  };
  private readonly quad = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      name: 'cover',
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FRAGMENT,
    }),
  );

  /** Links the program and fetches the masks now, so the first cover costs no hitch. */
  constructor(private readonly gl: WebGLRenderer) {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    gl.compile(this.scene, this.camera);
    const loader = new TextureLoader();
    for (const [id, url] of Object.entries(MASKS) as [Mask, string][]) {
      loader.loadAsync(url).then(
        (texture) => {
          if (!this.live) return texture.dispose();
          texture.colorSpace = NoColorSpace;
          texture.generateMipmaps = false;
          texture.minFilter = texture.magFilter = LinearFilter;
          gl.initTexture(texture);
          this.masks.set(id, texture);
        },
        // Without its mask a cover gives way to the fade.
        () => undefined,
      );
    }
  }

  ready(id: Mask): boolean {
    return this.masks.has(id);
  }

  /** Draws over the finished frame. `centre` is the iris's, 0 to 1 from the bottom left. */
  draw(look: Look, centre: { readonly x: number; readonly y: number }): void {
    if (look.share <= 0) return;
    const u = this.uniforms;
    const style = fx.covers[look.id];
    const { x: w, y: h } = this.gl.getDrawingBufferSize(u.uView.value);
    const ratio = this.gl.getPixelRatio();
    u.uMain.value.copy(colour(style.colour));
    u.uBand.value.copy(colour(style.band));
    u.uWidth.value = style.bandWidth;
    u.uInkPx.value = fx.coverRules.inkPx * ratio * (w / ratio > WIDE_PX ? 1 : 0.6);
    u.uAlpha.value = look.fade ? look.share : -1;
    u.uShare.value = look.share;
    u.uOut.value = look.leaving && style.out === 'through' ? 1 : 0;
    if (look.id === 'teleport') {
      u.uCentre.value.set(centre.x, centre.y);
      u.uReach.value = reach(OUTLINE, centre.x, centre.y, w / h);
    } else {
      u.uReach.value = 0;
      u.uMask.value = this.masks.get(look.id) ?? null;
      // Cropped to the screen, never stretched.
      const wider = w / h / (MASK_SIZE.x / MASK_SIZE.y);
      u.uFit.value.set(Math.min(1, wider), Math.min(1, 1 / wider));
    }
    const { autoClear } = this.gl;
    this.gl.autoClear = false;
    this.gl.render(this.scene, this.camera);
    this.gl.autoClear = autoClear;
  }

  dispose(): void {
    this.live = false;
    for (const mask of this.masks.values()) mask.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
