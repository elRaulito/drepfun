import type { NextApiRequest, NextApiResponse } from 'next';
import { getProposals, koiosGet } from '../../../lib/koios';

const IPFS_GATEWAYS = [
  'https://ipfs.io/ipfs/',
  'https://dweb.link/ipfs/',
  'https://w3s.link/ipfs/',
  'https://gateway.pinata.cloud/ipfs/',
];

function resolveUrl(url: string): string[] {
  if (url.startsWith('ipfs://')) {
    const cid = url.slice(7);
    return IPFS_GATEWAYS.map(gw => gw + cid);
  }
  return [url];
}

// Fetch metadata from the source URL directly (fallback when Koios has no meta_json,
// e.g. on hash mismatch). Handles both https:// and ipfs:// URLs, trying multiple gateways for IPFS.
async function fetchFromUrl(url: string): Promise<object | null> {
  for (const resolved of resolveUrl(url)) {
    try {
      const r = await fetch(resolved, { signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const text = await r.text();
      return JSON.parse(text);
    } catch {
      continue;
    }
  }
  return null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { tx_hash, cert_index } = req.query;
  if (!tx_hash || cert_index === undefined) return res.status(400).json({ error: 'Missing tx_hash or cert_index' });

  try {
    const proposals = await getProposals();
    const p = proposals.find(x => x.proposal_tx_hash === tx_hash && x.proposal_index === Number(cert_index));
    if (!p) return res.status(404).json({ error: 'Metadata not found' });

    let json_metadata = p.meta_json;
    // Koios instances sync off-chain metadata independently; re-ask before going to the source URL.
    if (!json_metadata) {
      const [fresh] = await koiosGet<{ meta_json: object | null }[]>(
        `/proposal_list?proposal_tx_hash=eq.${p.proposal_tx_hash}&proposal_index=eq.${p.proposal_index}&select=meta_json`
      ).catch(() => []);
      json_metadata = fresh?.meta_json ?? null;
    }
    if (!json_metadata && p.meta_url) json_metadata = await fetchFromUrl(p.meta_url);

    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.json({ url: p.meta_url, hash: p.meta_hash, json_metadata });
  } catch {
    res.status(500).json({ error: 'Failed to fetch metadata' });
  }
}
