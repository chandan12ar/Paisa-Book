/** Wires services that react to new transactions. Called once at startup. */
import { matchTxnToEmi } from './emi';
import { registerAfterInsert } from './ingest';

let registered = false;

export function registerDataHooks(): void {
  if (registered) return;
  registered = true;
  registerAfterInsert(async (ctx, txnId) => {
    await matchTxnToEmi(ctx, txnId);
  });
}
