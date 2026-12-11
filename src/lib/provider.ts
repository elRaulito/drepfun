import { KoiosProvider } from '@meshsdk/core';
import { KOIOS_BASE } from './koios';

// Mesh's KoiosProvider doesn't implement fetchCostModels, so MeshTxBuilder silently falls back to
// its built-in cost models, which are stale vs mainnet. The script data hash then doesn't match
// and the node rejects Plutus txs with a script integrity hash mismatch. Fetch the live ones instead.
class KoiosProviderWithCostModels extends KoiosProvider {
  async fetchCostModels(epoch?: number): Promise<number[][]> {
    const filter = epoch === undefined ? 'order=epoch_no.desc&limit=1' : `_epoch_no=${epoch}`;
    const token = process.env.NEXT_PUBLIC_KOIOS_TOKEN;
    const r = await fetch(`${KOIOS_BASE}/epoch_params?${filter}&select=cost_models`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    if (!r.ok) throw new Error(`Koios ${r.status}: ${await r.text()}`);
    const [{ cost_models: c }] = await r.json();
    return [c.PlutusV1, c.PlutusV2, c.PlutusV3];
  }
}

// Koios token is optional; the public tier works without one
export function createKoiosProvider() {
  return new KoiosProviderWithCostModels('api', process.env.NEXT_PUBLIC_KOIOS_TOKEN!);
}
