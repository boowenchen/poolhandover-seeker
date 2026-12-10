import { validAddress, type PoolCase } from './data/cases';

export type PairInput = { mint: string; old: string; next: string };

export function sharedInput(text: string): PairInput {
  const tokens = (text.slice(0, 16384).match(/[A-Za-z0-9]+/g) ?? []).filter(validAddress);
  if (tokens.length === 1) return {mint: tokens[0], old: '', next: ''};
  if (tokens.length === 2 && tokens[0] !== tokens[1]) return {mint: '', old: tokens[0], next: tokens[1]};
  if (tokens.length === 3 && new Set(tokens).size === 3) return {mint: tokens[0], old: tokens[1], next: tokens[2]};
  throw Error('Share one mint, or an outgoing and incoming pool in that order.');
}

export function matchSnapshot(input: PairInput, snapshots: PoolCase[]): PoolCase | undefined {
  return snapshots.find(c => input.old
    ? (!input.mint || c.mint === input.mint) && c.old.address === input.old && c.next.address === input.next
    : [c.mint, c.old.address, c.next.address].includes(input.mint));
}

export {backendOrigin} from './marketOrigin';
