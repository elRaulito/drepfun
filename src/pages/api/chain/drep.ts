import type { NextApiRequest, NextApiResponse } from 'next';
import { koiosPost } from '../../../lib/koios';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { drep_id } = req.query;
  if (!drep_id || typeof drep_id !== 'string') return res.status(400).json({ error: 'Missing drep_id' });

  try {
    // Koios accepts both CIP-105 and CIP-129 DRep ids
    const [info] = await koiosPost<{ drep_id: string; active: boolean; drep_status: string }[]>(
      '/drep_info', { _drep_ids: [drep_id] }
    );
    if (!info) return res.status(404).json({ error: 'DRep not found' });
    res.json({ ...info, registered: info.drep_status === 'registered' });
  } catch {
    res.status(500).json({ error: 'Failed to fetch DRep info' });
  }
}
