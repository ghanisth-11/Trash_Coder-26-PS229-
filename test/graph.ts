import type { Collection, Deal, Schema } from '../src/domain/index.js';
import type { Reader } from '../src/store/store.js';

/** Every reference in the data-model graph: collection, field, collection it points at. */
const edges = [
  ['tickets', 'listingId', 'listings'],
  ['tickets', 'kabadiwalaId', 'users'],
  ['tickets', 'operatorId', 'users'],
  ['listings', 'kabadiwalaId', 'users'],
  ['listings', 'middlemanId', 'users'],
  ['listings', 'dealId', 'deals'],
  ['listings', 'inventoryId', 'middlemanInventory'],
  ['listings', 'parentListingId', 'listings'],
  ['listings', 'processedInto', 'listings'],
  ['middlemanInventory', 'middlemanId', 'users'],
  ['middlemanInventory', 'sourcedFrom', 'listings'],
  ['middlemanInventory', 'dealId', 'deals'],
  ['deals', 'listingId', 'listings'],
  ['deals', 'inventoryId', 'middlemanInventory'],
  ['deals', 'sellerId', 'users'],
  ['deals', 'buyerId', 'users'],
  ['chatThreads', 'dealId', 'deals'],
  ['chatThreads', 'participantIds', 'users'],
  ['chatThreads', 'operatorId', 'users'],
  ['chatMessages', 'dealId', 'deals'],
  ['chatMessages', 'senderId', 'users'],
  ['ledgerEntries', 'dealId', 'deals'],
  ['ledgerEntries', 'userId', 'users'],
  ['ledgerEntries', 'listingId', 'listings'],
  ['notifications', 'userId', 'users'],
  ['whatsappRequests', 'assignedKabadiwalaId', 'users'],
  ['prioritySubscriptions', 'recyclerId', 'users'],
] as const satisfies ReadonlyArray<readonly [Collection, string, Collection]>;

const isOpen = (deal: Deal | undefined) => deal?.status === 'offered' || deal?.status === 'locked';

/**
 * Walks the whole database as a graph and lists what is wrong: references to
 * missing records, two-way links that disagree, and states that contradict
 * their neighbours (a reserved lot without a deal, a sale without a ledger).
 */
export async function graphProblems(store: Reader): Promise<string[]> {
  const problems: string[] = [];
  const load = async <C extends Collection>(collection: C) =>
    new Map((await store.query(collection)).map((row): [string, Schema[C]] => [row.id, row]));
  const names = [...new Set(edges.flatMap(([from, , to]) => [from, to]))];
  const rows = new Map(
    await Promise.all(names.map(async (name) => [name, await load(name)] as const)),
  );
  for (const [from, field, to] of edges)
    for (const [id, row] of rows.get(from)!)
      for (const target of [(row as unknown as Record<string, unknown>)[field]].flat())
        if (target != null && !rows.get(to)!.has(target as string))
          problems.push(`${from}/${id}.${field} points at missing ${to}/${String(target)}`);

  const [listings, batches, deals, tickets, ledger] = await Promise.all([
    load('listings'),
    load('middlemanInventory'),
    load('deals'),
    load('tickets'),
    load('ledgerEntries'),
  ]);
  const expect = (ok: unknown, problem: string) => void (ok || problems.push(problem));
  for (const l of listings.values()) {
    const deal = l.dealId ? deals.get(l.dealId) : undefined;
    const at = `listing ${l.id} (${l.status})`;
    expect(l.status !== 'priced', `${at} was never offered to a shop`);
    if (l.status === 'assigned') expect(isOpen(deal), `${at} has no open deal`);
    if (l.status === 'listed') expect(!l.dealId, `${at} is in the shop but still has a deal`);
    if (l.status === 'qc_pending')
      expect(
        [...tickets.values()].some((t) => t.listingId === l.id && t.qcStatus !== 'complete'),
        `${at} has no open QC ticket`,
      );
    if (l.inventoryId)
      expect(batches.get(l.inventoryId)?.sourcedFrom.includes(l.id), `${at} is not in its batch`);
  }
  for (const b of batches.values()) {
    const at = `batch ${b.id} (${b.status})`;
    const sources = b.sourcedFrom.map((id) => listings.get(id));
    expect(sources.length, `${at} has no source lots`);
    expect(
      sources.every((l) => l?.inventoryId === b.id && l.status === 'sold'),
      `${at} has a source lot that does not point back`,
    );
    expect(
      Math.abs(sources.reduce((sum, l) => sum + (l?.weight ?? 0), 0) - b.totalWeight) < 0.01,
      `${at} does not weigh the same as its source lots`,
    );
  }
  for (const d of deals.values()) {
    const at = `deal ${d.id} (${d.status})`;
    const item = d.inventoryId ? batches.get(d.inventoryId) : listings.get(d.listingId ?? '');
    const entries = [...ledger.values()].filter((e) => e.dealId === d.id);
    if (isOpen(d))
      expect(item?.status === 'assigned' && item.dealId === d.id, `${at} holds no reservation`);
    if (d.status === 'completed') {
      expect(item?.status === 'sold' && item.dealId === d.id, `${at} did not mark its item sold`);
      const wrote = (userId: string, direction: string) =>
        entries.some(
          (e) => e.userId === userId && e.direction === direction && e.amount === d.agreedPrice,
        );
      expect(
        entries.length === 2 && wrote(d.sellerId, 'credit') && wrote(d.buyerId, 'debit'),
        `${at} has the wrong ledger entries`,
      );
    } else expect(!entries.length, `${at} wrote the ledger before completion`);
  }
  return problems;
}
