/**
 * Which key did a touch mean? Like a phone keyboard, a touch never lands "between" keys:
 * it goes to the nearest one, so the gaps and the panel edge count too. And keys for the
 * letters you are likely to type next quietly get a larger target, so a finger that lands
 * on the edge of their neighbour still hits them; what the keys look like doesn't change.
 */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * How much a certain next letter grows: its target reaches this share of half a key into
 * the neighbouring key (0.5 = a quarter of the neighbour's width).
 */
export const MAX_BOOST = 0.5;

/**
 * Distance from the key's centre in half-key units, measured separately across and down and
 * taking the larger: anything inside a key scores at most 1, anything outside more, so
 * without a boost a touch inside a key always picks it. A boost (0..MAX_BOOST) is
 * subtracted, moving the key's edge outwards.
 */
export function pickKey<T>(x: number, y: number, keys: Iterable<{ key: T; box: Box; boost?: number }>): T | null {
  let best: T | null = null;
  let bestScore = Infinity;
  for (const { key, box, boost = 0 } of keys) {
    if (box.width <= 0 || box.height <= 0) continue;
    const across = Math.abs(x - (box.left + box.width / 2)) / (box.width / 2);
    const down = Math.abs(y - (box.top + box.height / 2)) / (box.height / 2);
    // The smaller distance only breaks ties (a touch far off the panel edge).
    const score = Math.max(across, down) + Math.min(across, down) / 1000 - Math.min(Math.max(boost, 0), MAX_BOOST);
    if (score < bestScore) {
      best = key;
      bestScore = score;
    }
  }
  return best;
}
