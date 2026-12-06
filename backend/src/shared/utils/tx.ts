import { db, type Tx } from '../../db/client.js';
import { isRetryableTxError } from '../errors.js';

/**
 * Run a READ COMMITTED transaction, retrying on InnoDB deadlocks / lock-wait timeouts.
 * Row locks (SELECT ... FOR UPDATE) are what guarantee correctness; READ COMMITTED avoids
 * gap locks so unrelated inserts don't contend.
 */
export async function withTransaction<T>(fn: (tx: Tx) => Promise<T>, maxAttempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.transaction(fn, { isolationLevel: 'read committed' });
    } catch (err) {
      if (attempt >= maxAttempts || !isRetryableTxError(err)) throw err;
      await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 30));
    }
  }
}
