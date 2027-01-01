import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { Canvas } from '@react-three/fiber';
import { useClientStore } from '../app/clientStore';
import { ControlsHint } from '../app/ControlsHint';
import { ExploreOverlay } from '../app/ExploreOverlay';
import { HoverPreview } from '../app/hud/HoverPreview';
import type { Recipe } from '../app/quality';
import { QualityToast } from '../app/QualityToast';
import { usePageVisible } from '../app/usePageVisible';
import { preloadHouseHead } from './character/arms';
import { NameTags } from './character/NameTags';
import { FrameMonitor, FrameTick } from './FrameRate';
import { preloadKit } from './look/kit';
import { MotionClock } from './motion/clock';
import { ShaderWarmup } from './ShaderWarmup';
import { World } from './World';

export { TouchControls } from '../app/TouchControls';

/** Not at import: the models' address depends on the host page's config. */
export function preloadModels(): void {
  preloadHouseHead();
  preloadKit();
}

interface IslandViewProps extends Omit<ComponentProps<typeof World>, 'fade'> {
  readonly recipe: Recipe;
  /** The canvas once it exists, and null when it goes. */
  readonly onCanvas: (canvas: HTMLCanvasElement | null) => void;
}

/** Everything only the island needs, behind App's dynamic import: the canvas, the world and the overlays drawn over it. */
export function IslandView({ recipe, onCanvas, ...world }: IslandViewProps) {
  const fade = useRef<HTMLDivElement>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => setWarm(true), []);
  const pageVisible = usePageVisible();
  const auto = useClientStore((s) => s.choice === 'auto');
  // A context keeps the antialiasing it was created with.
  const [antialias] = useState(recipe.msaa);
  const drawing = warm && pageVisible;

  useEffect(() => {
    onCanvas(canvas);
    return () => onCanvas(null);
  }, [canvas, onCanvas]);
  useEffect(() => {
    const { setCanvasMsaa } = useClientStore.getState();
    setCanvasMsaa(antialias);
    return () => setCanvasMsaa(null);
  }, [antialias]);

  return (
    <>
      <Canvas
        camera={{ near: 0.15, far: 800 }}
        shadows="percentage"
        flat
        gl={{ antialias }}
        dpr={[Math.min(1, recipe.dpr), recipe.dpr]}
        frameloop={!drawing ? 'never' : recipe.frameHz === null ? 'always' : 'demand'}
        onCreated={({ gl }) => {
          gl.domElement.tabIndex = 0;
          // Or a finger on the world scrolls or zooms the page.
          gl.domElement.style.touchAction = 'none';
          setCanvas(gl.domElement);
        }}
      >
        <MotionClock />
        <World recipe={recipe} fade={fade} {...world} />
        {!warm && <ShaderWarmup shadows={recipe.shadows} bothShadows={auto && recipe.shadows} onReady={onWarm} />}
        {drawing && recipe.frameHz !== null && <FrameTick hz={recipe.frameHz} />}
        {drawing && auto && <FrameMonitor />}
      </Canvas>
      {recipe.oneTagOverlay && <NameTags />}
      <ControlsHint />
      <ExploreOverlay />
      <HoverPreview room={world.room} />
      <div
        ref={fade}
        data-fade
        style={{ position: 'fixed', inset: 0, background: '#000', opacity: 0, pointerEvents: 'none' }}
      />
      <QualityToast />
    </>
  );
}
