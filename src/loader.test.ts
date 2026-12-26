import { describe, expect, it, vi } from 'vitest';
import { Loader } from './loader';

/** A loader whose loads finish only when told to. */
function byHand(parallel: number) {
  const asked: string[] = [];
  const finish = new Map<string, (ok: boolean) => void>();
  const loader = new Loader<string>((id) => {
    asked.push(id);
    return new Promise((resolve, reject) => finish.set(id, (ok) => (ok ? resolve(id.toUpperCase()) : reject(new Error(`no ${id}`)))));
  }, parallel);
  const settle = async (id: string, ok = true) => {
    finish.get(id)!(ok);
    await new Promise((r) => setTimeout(r));
  };
  return { loader, asked, settle };
}

describe('Loader', () => {
  it('loads in order, a few at a time', async () => {
    const { loader, asked, settle } = byHand(2);
    loader.want(['a', 'b', 'c', 'd']);
    expect(asked).toEqual(['a', 'b']);
    await settle('b');
    expect(asked).toEqual(['a', 'b', 'c']);
    expect(loader.loaded.get('b')).toBe('B');
  });

  it('follows a new order without loading anything twice', async () => {
    const { loader, asked, settle } = byHand(1);
    loader.want(['a', 'b', 'c']);
    await settle('a');
    loader.want(['c', 'a', 'b']);
    await settle('b');
    await settle('c');
    expect(asked).toEqual(['a', 'b', 'c']);
  });

  it('says when a group is ready', async () => {
    const { loader, settle } = byHand(3);
    const progress: number[] = [];
    let ready = false;
    loader.want(['a', 'b', 'c']);
    void loader.ready(['a', 'b'], (done) => progress.push(done)).then(() => (ready = true));
    await settle('a');
    expect(ready).toBe(false);
    await settle('b');
    expect(ready).toBe(true);
    expect(progress).toEqual([0, 1, 2]);
  });

  it('tries again after a failure, then gives up and carries on', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { loader, asked, settle } = byHand(1);
    loader.want(['a', 'b']);
    const ready = loader.ready(['a']);
    const outcome = expect(ready).rejects.toThrow('no a');
    await settle('a', false);
    await settle('a', false);
    await settle('a', false);
    await outcome;
    expect(asked).toEqual(['a', 'a', 'a', 'b']);
    quiet.mockRestore();
  });
});
