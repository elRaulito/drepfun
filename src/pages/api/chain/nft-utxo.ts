import type { NextApiRequest, NextApiResponse } from 'next';
import { koiosPost } from '../../../lib/koios';

// Returns the current on-chain UTXO holding the given asset (policy id + hex asset name)
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { asset } = req.query;
  if (!asset || typeof asset !== 'string' || asset.length < 56) return res.status(400).json({ error: 'Missing asset' });

  try {
    const utxos = await koiosPost<{ tx_hash: string; tx_index: number }[]>(
      '/asset_utxos', { _asset_list: [[asset.slice(0, 56), asset.slice(56)]] }
    );
    if (!utxos.length) return res.status(404).json({ error: 'No UTXO found for asset' });
    res.json({ tx_hash: utxos[0].tx_hash, tx_index: utxos[0].tx_index });
  } catch {
    res.status(500).json({ error: 'Failed to look up NFT UTXO' });
  }
}
