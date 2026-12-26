import type { Adjust } from '../clips/manifest';

/**
 * Where to draw a clip, as half its width and height and its centre, in
 * units that run from −1 to 1 across the screen, with y pointing up.
 *
 * By default the clip's centre square fills the screen's shorter side, so
 * landscape shows the whole frame and portrait crops the sides.
 */
export function place(
  screen: { width: number; height: number },
  film: { width: number; height: number },
  { fit = 'square', x = 0, y = 0, scale = 1 }: Adjust = {},
): { halfWidth: number; halfHeight: number; x: number; y: number } {
  const wide = screen.width / film.width;
  const high = screen.height / film.height;
  const square = Math.min(screen.width, screen.height);
  const size = { square: square / Math.min(film.width, film.height), contain: Math.min(wide, high), cover: Math.max(wide, high) }[fit] * scale;
  return {
    halfWidth: (film.width * size) / screen.width,
    halfHeight: (film.height * size) / screen.height,
    // Offsets are fractions of the centre square, y down, as in the manifest.
    x: (2 * x * square) / screen.width,
    y: (-2 * y * square) / screen.height,
  };
}
