// The seam of the ball: pairs of slanted stitches along a path of Bézier curves.

function pointOn([p0, p1, p2, p3], t) {
  const u = 1 - t;
  return [0, 1].map((axis) => u ** 3 * p0[axis] + 3 * u * u * t * p1[axis] + 3 * u * t * t * p2[axis] + t ** 3 * p3[axis]);
}

/** A straight piece, written as a curve so it can join the others. */
export const straight = (x, from, to) => [[x, from], [x, from + (to - from) / 3], [x, from + (2 * (to - from)) / 3], [x, to]];

export function stitchPath(curves, { step = 11, width = 7, slant = 5 } = {}) {
  const points = curves.flatMap((curve) => Array.from({ length: 201 }, (_, i) => pointOn(curve, i / 200)));
  let path = '';
  let walked = 0;
  let nextStitch = step / 2;
  for (let i = 1; i < points.length; i += 1) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const length = Math.hypot(bx - ax, by - ay);
    if (length === 0) continue;
    const [dx, dy] = [(bx - ax) / length, (by - ay) / length]; // direction along the seam
    while (walked + length >= nextStitch) {
      const t = nextStitch - walked;
      const [x, y] = [ax + dx * t, ay + dy * t];
      for (const side of [1, -1]) {
        const [nx, ny] = [-dy * side, dx * side]; // straight out from the seam
        path += `M${(x + nx * 1.6).toFixed(1)} ${(y + ny * 1.6).toFixed(1)}L${(x + nx * width - dx * slant).toFixed(1)} ${(y + ny * width - dy * slant).toFixed(1)}`;
      }
      nextStitch += step;
    }
    walked += length;
  }
  return path;
}
