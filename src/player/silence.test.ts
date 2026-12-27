import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { silence } from './silence';

const count = (bytes: Uint8Array, word: string) => Buffer.from(bytes).toString('latin1').split(word).length - 1;

describe('silence', () => {
  const files = readdirSync('footage').filter((f) => f.endsWith('.mp4'));

  it('relabels only the sound track of every clip, and leaves the original alone', () => {
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const before = new Uint8Array(readFileSync(`footage/${file}`));
      const kept = before.slice();
      const after = new Uint8Array(silence(before.buffer as ArrayBuffer));
      expect(before, file).toEqual(kept);
      const changed = [...after.keys()].filter((i) => after[i] !== before[i]);
      expect(changed.length, file).toBe(3); // trak and free share an r
      const label = (b: Uint8Array) => Buffer.from(b.slice(changed[0], changed[0] + 4)).toString();
      expect([label(before), label(after)], file).toEqual(['trak', 'free']);
      expect(count(after, 'trak'), file).toBeGreaterThan(0);
    }
  });

  it('leaves something that is not an MP4 as it is', () => {
    const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(new Uint8Array(silence(junk.buffer))).toEqual(junk);
  });
});
