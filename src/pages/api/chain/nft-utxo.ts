import type { NextApiRequest, NextApiResponse } from 'next';
import { koiosPost } from '../../../lib/koios';

// Koios is a pool of community instances; a request can hit a lagging or rate-limited one,
// so retry a few times before giving up.
const ATTEMPTS = 3;

// Returns the current on-chain UTXO holding the given asset (policy id + hex asset name)
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { asset } = req.query;
  if (!asset || typeof asset !== 'string' || asset.length < 56) return res.status(400).json({ error: 'Missing asset' });

  let lastError = 'no unspent UTXO holds this asset';
  for (let i = 0; i < ATTEMPTS; i++) {
    if (i > 0) await new Promise(r => setTimeout(r, 500 * i));
    try {
      const utxos = await koiosPost<{ tx_hash: string; tx_index: number; is_spent?: boolean }[]>(
        '/asset_utxos', { _asset_list: [[asset.slice(0, 56), asset.slice(56)]] }
      );
      const live = utxos.find(u => !u.is_spent);
      if (live) return res.json({ tx_hash: live.tx_hash, tx_index: live.tx_index });
      lastError = 'no unspent UTXO holds this asset';
    } catch (e) {
      lastError = e instanceof Error ? e.message.slice(0, 200) : 'Koios request failed';
    }
  }
  res.status(502).json({ error: `Auth NFT lookup failed after ${ATTEMPTS} tries: ${lastError}` });
}
