import type {PoolCase} from './data/cases';

export interface WatchChange {
  mint: string; old: string; next: string; from: string; to: string; at: number;
}

export function supersededBy(item: PoolCase, status: string, changes: WatchChange[]) {
  const captured = Date.parse(item.capturedAt);
  return changes.find(change => change.mint === item.mint && change.old === item.old.address &&
    change.next === item.next.address && change.at > captured && change.to !== status);
}
