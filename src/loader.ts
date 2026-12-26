/**
 * Loads things a few at a time, in whatever order they are wanted, and keeps
 * them. Ask for a new order at any moment: what is loaded stays loaded.
 */
export class Loader<T> {
  readonly loaded = new Map<string, T>();
  private load: (id: string) => Promise<T>;
  private parallel: number;
  private queue: string[] = [];
  private active = new Set<string>();
  private failures = new Map<string, { count: number; error: unknown }>();
  private waiting = new Set<() => void>();

  constructor(load: (id: string) => Promise<T>, parallel = 4) {
    this.load = load;
    this.parallel = parallel;
  }

  /** Load these, first things first, instead of whatever was still to come. Past failures get another chance. */
  want(ids: Iterable<string>): void {
    this.failures.clear();
    this.queue = [...new Set(ids)];
    this.next();
  }

  /** Resolves when all of these are loaded. Rejects if one of them can't be. They must have been asked for. */
  ready(ids: readonly string[], onProgress?: (done: number, total: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const check = () => {
        const failed = ids.find((id) => this.hasFailed(id));
        const done = ids.filter((id) => this.loaded.has(id)).length;
        if (failed === undefined) onProgress?.(done, ids.length);
        if (failed === undefined && done < ids.length) return;
        this.waiting.delete(check);
        if (failed === undefined) resolve();
        else reject(this.failures.get(failed)!.error);
      };
      this.waiting.add(check);
      check();
    });
  }

  private hasFailed(id: string): boolean {
    return (this.failures.get(id)?.count ?? 0) >= TRIES;
  }

  private next(): void {
    while (this.active.size < this.parallel) {
      const at = this.queue.findIndex((id) => !this.loaded.has(id) && !this.active.has(id) && !this.hasFailed(id));
      if (at < 0) return;
      void this.fetch(this.queue[at]);
    }
  }

  private async fetch(id: string): Promise<void> {
    this.active.add(id);
    try {
      this.loaded.set(id, await this.load(id));
    } catch (error) {
      const count = (this.failures.get(id)?.count ?? 0) + 1;
      this.failures.set(id, { count, error });
      if (count >= TRIES) console.error(`[retropolis] couldn't load ${id}`, error);
    }
    this.active.delete(id);
    for (const check of [...this.waiting]) check();
    this.next();
  }
}

/** Attempts at each thing before giving up on it. */
const TRIES = 3;
