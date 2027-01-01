import type { RootState } from '@react-three/fiber';

/**
 * The seconds a frame moves on by. A frame asked for just before the canvas stopped still runs, and R3F gives that one
 * the page's age in milliseconds as its delta, which would end everything playing.
 */
export const frameSeconds = ({ frameloop }: Pick<RootState, 'frameloop'>, delta: number): number => (frameloop === 'never' ? 0 : delta);
