/**
 * One write transaction at a time. Drizzle's own transaction() can't take async callbacks on the
 * sync expo driver, so this issues BEGIN/COMMIT itself and serialises callers through a queue.
 */
import { sql } from 'drizzle-orm';

import type { RepoCtx } from './types';

let queue: Promise<unknown> = Promise.resolve();

export function withTransaction<T>(ctx: RepoCtx, fn: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    await ctx.db.run(sql`BEGIN IMMEDIATE`);
    try {
      const out = await fn();
      await ctx.db.run(sql`COMMIT`);
      return out;
    } catch (e) {
      await ctx.db.run(sql`ROLLBACK`);
      throw e;
    }
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}
