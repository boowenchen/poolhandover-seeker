import { Buffer } from 'buffer';
import { canonical, verifyReceipt, type Receipt } from './receipt';

const prefix = 'PH1.';
export const invalidTransfer = 'TAMPERED / SIGNATURE INVALID';
const compactBody = (json: string) => Buffer.from(json, 'utf8').toString('base64')
  .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

export function exportReceipt(receipt: Receipt, format: 'json'|'compact' = 'compact'): string {
  if (verifyReceipt(receipt) === 'invalid') throw Error(invalidTransfer);
  const json = canonical(receipt);
  return format === 'json' ? json : prefix + compactBody(json);
}

export function importReceipt(text: string, now = Date.now()) {
  try {
    if (!text.length || text.length > 96000) throw Error();
    const compact = text.startsWith(prefix);
    const body = compact ? text.slice(prefix.length) : text;
    if (compact && !/^[A-Za-z0-9_-]+$/.test(body)) throw Error();
    const json = compact ? Buffer.from(body.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8') : body;
    if (compact && compactBody(json) !== body) throw Error();
    const receipt = JSON.parse(json) as Receipt;
    const validity = verifyReceipt(receipt, now);
    if (validity === 'invalid' || canonical(receipt) !== json) throw Error();
    return { receipt, validity };
  } catch { throw Error(invalidTransfer); }
}
