import { useEffect, useMemo, useState } from 'react';
import type { PlayerView } from '../../retro/project';
import type { CardId } from '../../retro/types';
import { awayCards, FLIGHT_MS, flightsFor, type Flight } from './crystal';
import type { HeightAt } from './layout';

export interface CrystalCubes {
  /** Cards whose home cube is hidden: on the crystal or flying to or from it. */
  readonly away: ReadonlySet<CardId>;
  readonly flights: readonly Flight[];
}

const NONE: CrystalCubes = { away: new Set(), flights: [] };

/**
 * Tracks which cubes are away from home. The flights start in the same render that sees
 * the new projected card, so no frame shows a cube in two places or in none.
 */
export function useCrystalCubes(view: PlayerView | null, heightAt: HeightAt): CrystalCubes {
  const crystal = view?.crystal ?? null;
  // Undefined until the first view: a card already on the crystal at join does not fly there.
  const [seen, setSeen] = useState<CardId | null | undefined>(view ? crystal : undefined);
  const [flights, setFlights] = useState<readonly Flight[]>([]);
  if (view && crystal !== seen) {
    setSeen(crystal);
    if (seen !== undefined) {
      const started = flightsFor(view, heightAt, seen, performance.now());
      setFlights((list) => [...list.filter((f) => !started.some((s) => s.card === f.card)), ...started]);
    }
  }

  useEffect(() => {
    if (flights.length === 0) return;
    const next = Math.min(...flights.map((f) => f.startedAt)) + FLIGHT_MS;
    const t = setTimeout(
      () => setFlights((list) => list.filter((f) => performance.now() < f.startedAt + FLIGHT_MS)),
      Math.max(0, next - performance.now()),
    );
    return () => clearTimeout(t);
  }, [flights]);

  const away = useMemo(() => awayCards(crystal, flights), [crystal, flights]);
  return view ? { away, flights } : NONE;
}
