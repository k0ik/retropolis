/** Boxes that hold other boxes, on the way to a track's type. */
const PARENTS = new Set(['moov', 'trak', 'mdia']);

/**
 * A copy of an MP4 without its sound, for the picture to play from. The sound is
 * played separately, and phones are stricter with films that have any: they can
 * start late, and stop one another. The sound track is relabelled as free space,
 * so nothing moves and the picture isn't re-encoded.
 */
export function silence(file: ArrayBuffer): ArrayBuffer {
  const copy = file.slice(0);
  const view = new DataView(copy);
  const name = (at: number) => String.fromCharCode(...new Uint8Array(copy, at, 4));

  /** Visit the boxes between two positions. `trak` is where the track around them starts. */
  const walk = (from: number, to: number, trak?: number) => {
    for (let at = from; at + 8 <= to; ) {
      let size = view.getUint32(at);
      let header = 8;
      if (size === 1 && at + 16 <= to) {
        size = Number(view.getBigUint64(at + 8));
        header = 16;
      } else if (size === 0) size = to - at; // runs to the end
      if (size < header || at + size > to) return; // not a box, so leave the rest alone
      const type = name(at + 4);
      if (PARENTS.has(type)) walk(at + header, at + size, type === 'trak' ? at : trak);
      else if (type === 'hdlr' && trak !== undefined && size >= header + 12 && name(at + header + 8) === 'soun') {
        view.setUint32(trak + 4, 0x66726565); // 'free'
      }
      at += size;
    }
  };
  walk(0, copy.byteLength);
  return copy;
}
