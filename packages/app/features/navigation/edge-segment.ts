interface Division {
  orientation: 'vertical' | 'horizontal';
  separating: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Fit scrollable navigation into one contiguous segment in window dp.
 * Prefer the lower segment on a tie for tabletop controls. */
export function edgeSegment(
  folds: readonly Division[], left: number, right: number, top: number, bottom: number,
) {
  const cuts = folds.filter((f) =>
    f.separating && f.orientation === 'horizontal' &&
    [f.x, f.y, f.width, f.height].every(Number.isFinite) &&
    f.width > 0 && f.height >= 0 && f.x < right && f.x + f.width > left &&
    f.y < bottom && f.y + f.height > top,
  ).sort((a, b) => a.y - b.y);
  let cursor = top;
  let start = top;
  let height = 0;
  for (const cut of cuts) {
    if (cut.y - cursor >= height) {
      start = cursor;
      height = cut.y - cursor;
    }
    cursor = Math.max(cursor, cut.y + cut.height);
  }
  if (bottom - cursor >= height) {
    start = cursor;
    height = bottom - cursor;
  }
  return { start, height };
}
