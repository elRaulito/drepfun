import { KoiosProvider } from '@meshsdk/core';

// Browser-side Koios calls go through our own /api/koios proxy: Koios omits
// Access-Control-Allow-Origin on GET responses, so direct calls from the browser fail.
// The proxy adds the Koios token (if any) server-side.
const PROXY_PATH = '/api/koios';

// Mesh's KoiosProvider doesn't implement fetchCostModels, so MeshTxBuilder silently falls back to
// its built-in cost models, which are stale vs mainnet. The script data hash then doesn't match
// and the node rejects Plutus txs with a script integrity hash mismatch. Fetch the live ones instead.
class KoiosProviderWithCostModels extends KoiosProvider {
  async fetchCostModels(epoch?: number): Promise<number[][]> {
    const filter = epoch === undefined ? 'order=epoch_no.desc&limit=1' : `_epoch_no=${epoch}`;
    // Koios (PostgREST) can only order by a selected column, so epoch_no must be in select
    const r = await fetch(`${PROXY_PATH}/epoch_params?${filter}&select=epoch_no,cost_models`);
    if (!r.ok) throw new Error(`Koios ${r.status}: ${await r.text()}`);
    const c = (await r.json())?.[0]?.cost_models;
    if (!Array.isArray(c?.PlutusV3)) throw new Error('Koios returned no cost models');
    return [c.PlutusV1, c.PlutusV2, c.PlutusV3];
  }
}

interface OgmiosScriptError { validator?: { index: number; purpose: string }; error?: { message?: string; data?: { validationError?: string } } }

// Run the ledger's script evaluation (Ogmios via Koios) on an unsigned tx, so a tx that would fail
// is caught before the wallet asks for a signature. Returns a readable error, or null if it passes.
// If the evaluator itself is unreachable we don't block the vote — returns null and logs.
export async function preflightEvaluate(txHex: string): Promise<string | null> {
  let body: { result?: unknown; error?: { code: number; message: string; data?: unknown } };
  try {
    const r = await fetch(`${PROXY_PATH}/ogmios`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'evaluateTransaction', params: { transaction: { cbor: txHex } } }),
    });
    body = await r.json();
  } catch (e) {
    console.warn('Preflight evaluation unavailable, continuing without it:', e);
    return null;
  }
  if (!body.error) return null;
  const details = Array.isArray(body.error.data)
    ? (body.error.data as OgmiosScriptError[]).map(d =>
        `${d.validator?.purpose ?? 'script'} #${d.validator?.index ?? '?'}: ${d.error?.data?.validationError ?? d.error?.message ?? 'failed'}`
      ).join('\n')
    : JSON.stringify(body.error.data ?? '');
  return `${body.error.message}\n${details}`.trim();
}

export function createKoiosProvider() {
  return new KoiosProviderWithCostModels(`${window.location.origin}${PROXY_PATH}`);
}
