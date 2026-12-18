export type DrawRandomSource = () => number;

/**
 * Returns a uniformly shuffled copy using Fisher–Yates.
 * Supplying a random source keeps the draw reproducible in unit tests.
 */
export function shuffleForDraw<T>(
  items: readonly T[],
  random: DrawRandomSource = Math.random,
): T[] {
  const shuffled = [...items];

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const sample = random();
    if (!Number.isFinite(sample) || sample < 0 || sample >= 1) {
      throw new RangeError('La source aléatoire doit renvoyer une valeur comprise entre 0 et 1.');
    }

    const swapIndex = Math.floor(sample * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}
