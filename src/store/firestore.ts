import { randomUUID } from 'node:crypto';
import type { Firestore, Query, Transaction } from 'firebase-admin/firestore';
import type { Collection, Schema } from '../domain/index.js';
import type { Filter, Reader, Store, Unit } from './store.js';

/** Store backed by Firestore through the Admin SDK. */
export class FirestoreStore implements Store {
  constructor(private readonly db: Firestore) {}

  id() {
    return randomUUID();
  }

  private reader(tx?: Transaction): Reader {
    return {
      get: async <C extends Collection>(c: C, id: string) => {
        const ref = this.db.collection(c).doc(id);
        const snap = tx ? await tx.get(ref) : await ref.get();
        return snap.exists ? ({ ...snap.data(), id: snap.id } as unknown as Schema[C]) : null;
      },
      query: async <C extends Collection>(c: C, filters: Filter<C>[] = [], limit?: number) => {
        let q: Query = this.db.collection(c);
        for (const [field, op, value] of filters) q = q.where(field, op, value);
        if (limit) q = q.limit(limit);
        const snap = tx ? await tx.get(q) : await q.get();
        return snap.docs.map((d) => ({ ...d.data(), id: d.id }) as unknown as Schema[C]);
      },
    };
  }

  get<C extends Collection>(c: C, id: string) {
    return this.reader().get(c, id);
  }

  query<C extends Collection>(c: C, filters?: Filter<C>[], limit?: number) {
    return this.reader().query(c, filters, limit);
  }

  run<T>(fn: (tx: Unit) => Promise<T>) {
    return this.db.runTransaction((tx) =>
      fn({
        ...this.reader(tx),
        set: (c, id, data) => void tx.set(this.db.collection(c).doc(id), data),
        create: (c, id, data) => void tx.create(this.db.collection(c).doc(id), data),
        delete: (c, id) => void tx.delete(this.db.collection(c).doc(id)),
      }),
    );
  }
}
