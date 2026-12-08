// Shared settings for the clock cat.

/**
 * Pixel scale of the cat (and its bowl / yarn) on the clock: always 2x.
 * Exception (idea for stage 7): depth – the cat may get a bit smaller when it
 * walks "away" (behind the tiles) and bigger when it comes closer.
 */
export const CAT_SCALE = 2;

/**
 * Animations that have several versions. The behaviour picks one at random
 * every time, e.g. tail chasing: spinning in a circle or the side view.
 */
export const VARIANTS: Record<string, string[]> = {
  tail: ['tail_chase', 'tail_catch'],
};

/** Random version for a behaviour, avoiding the one played last time if possible. */
export function pickVariant(kind: string, last?: string): string {
  const list = VARIANTS[kind] ?? [kind];
  const options = list.length > 1 && last ? list.filter((n) => n !== last) : list;
  return options[Math.floor(Math.random() * options.length)];
}
