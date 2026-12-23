import type { Collection, Schema } from '../domain/index.js';

export type FilterOp = '==' | '<=' | '>=' | '<' | '>';
export type Filter<C extends Collection> = [keyof Schema[C] & string, FilterOp, unknown];

export interface Reader {
  get<C extends Collection>(collection: C, id: string): Promise<Schema[C] | null>;
  query<C extends Collection>(
    collection: C,
    filters?: Filter<C>[],
    limit?: number,
  ): Promise<Schema[C][]>;
}

/**
 * One transaction. Like Firestore, every read must happen before the first
 * write, and the whole unit rolls back if the callback throws.
 */
export interface Unit extends Reader {
  set<C extends Collection>(collection: C, id: string, data: Schema[C]): void;
  create<C extends Collection>(collection: C, id: string, data: Schema[C]): void;
  delete(collection: Collection, id: string): void;
}

export interface Store extends Reader {
  id(): string;
  run<T>(fn: (tx: Unit) => Promise<T>): Promise<T>;
}
