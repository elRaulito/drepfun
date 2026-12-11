import type { NextApiRequest, NextApiResponse } from 'next';
import { getProposals } from '../../../lib/koios';

// Koios calls it NewCommittee; the UI uses the ledger/Blockfrost name.
const TYPE_ALIASES: Record<string, string> = { NewCommittee: 'UpdateCommittee' };

export default async function handler(_req: NextApiRequest, res: NextApiResponse) {
  try {
    const proposals = await getProposals();
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.json(proposals.map(p => ({
      tx_hash: p.proposal_tx_hash,
      cert_index: p.proposal_index,
      type: TYPE_ALIASES[p.proposal_type] ?? p.proposal_type,
      epoch_no: p.expiration,
      deposit: p.deposit,
    })));
  } catch {
    res.status(500).json({ error: 'Failed to fetch proposals' });
  }
}
