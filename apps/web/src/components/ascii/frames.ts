const BRAILLE = 0x2800;
/** Braille dot bits by pixel row (0 top) for the left and right dot columns of a cell. */
const DOT_BITS = [
  [0x01, 0x08],
  [0x02, 0x10],
  [0x04, 0x20],
  [0x40, 0x80],
] as const;
/** Lit dot rows per column, from the comet's head back along its tail, kept near the middle. */
const COMET_TAIL = [[1, 2], [1, 2], [1, 2], [1], [2], [1]] as const;

export const COMET_CELLS = 5;

/** One frame of a braille comet crossing `cells` cells, two dot columns each. It leaves the track empty for a beat before it wraps. */
export function cometFrame(frame: number, cells = COMET_CELLS): string {
  const columns = cells * 2;
  const head = frame % (columns + COMET_TAIL.length);
  let out = "";
  for (let cell = 0; cell < cells; cell++) {
    let bits = 0;
    for (const side of [0, 1] as const) {
      const behind = head - (cell * 2 + side);
      const rows = behind >= 0 ? COMET_TAIL[behind] : undefined;
      for (const row of rows ?? []) bits |= DOT_BITS[row]![side];
    }
    out += String.fromCodePoint(BRAILLE + bits);
  }
  return out;
}

/** A comet frame with the head mid-track, for reduced motion and the server render. */
export const COMET_STILL = Math.floor(COMET_CELLS * 1.5);

const GLOW = "░▒▓▓▒░";
const TRACK = "·";

/** A sweep frame with the glow centred, for reduced motion and the server render. */
export const sweepStill = (cells: number): number => Math.floor((cells - GLOW.length) / 2);

/** One frame of an indeterminate bar: a shaded block sweeping back and forth along a dotted track of `cells` cells. */
export function sweepFrame(frame: number, cells: number): string {
  const travel = cells - GLOW.length;
  const step = frame % (travel * 2);
  const at = step <= travel ? step : travel * 2 - step;
  return TRACK.repeat(at) + GLOW + TRACK.repeat(travel - at);
}
