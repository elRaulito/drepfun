import type { NextApiRequest, NextApiResponse } from 'next';
import { koiosGet } from '../../../lib/koios';

const IPFS_GATEWAYS = [
  'https://ipfs.io/ipfs/',
  'https://dweb.link/ipfs/',
  'https://w3s.link/ipfs/',
  'https://gateway.pinata.cloud/ipfs/',
];

async function fetchJson(url: string): Promise<object> {
  const r = await fetch(url, { signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error(`${r.status}`);
  return JSON.parse(await r.text());
}

// Fetch metadata from the anchor URL directly. For ipfs:// all gateways are raced in parallel.
async function fetchFromUrl(url: string): Promise<object | null> {
  try {
    if (url.startsWith('ipfs://')) {
      const cid = url.slice(7);
      return await Promise.any(IPFS_GATEWAYS.map(gw => fetchJson(gw + cid)));
    }
    return await fetchJson(url);
  } catch {
    return null;
  }
}

interface ProposalMetaRow { meta_url: string | null; meta_hash: string | null; meta_json: object | null }
interface MetaResult { url: string | null; hash: string | null; json_metadata: object | null }

// Anchor content is committed by hash on-chain, so once resolved it never changes.
const resolved = new Map<string, MetaResult>();

// Koios is a pool of community instances that sync off-chain metadata independently;
// some lag badly, so a retry often lands on one that has it.
const KOIOS_ATTEMPTS = 3;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { tx_hash, cert_index } = req.query;
  if (typeof tx_hash !== 'string' || !/^[0-9a-f]{64}$/.test(tx_hash) || cert_index === undefined) {
    return res.status(400).json({ error: 'Missing tx_hash or cert_index' });
  }
  const index = Number(cert_index);
  const key = `${tx_hash}_${index}`;

  const cached = resolved.get(key);
  if (cached) {
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
    return res.json(cached);
  }

  let row: ProposalMetaRow | undefined;
  for (let i = 0; i < KOIOS_ATTEMPTS && !row?.meta_json; i++) {
    const [r] = await koiosGet<ProposalMetaRow[]>(
      `/proposal_list?proposal_tx_hash=eq.${tx_hash}&proposal_index=eq.${index}&select=meta_url,meta_hash,meta_json`
    ).catch(() => []);
    if (r) row = { ...r, meta_url: r.meta_url ?? row?.meta_url ?? null, meta_hash: r.meta_hash ?? row?.meta_hash ?? null };
  }
  if (!row) return res.status(404).json({ error: 'Metadata not found' });

  let json_metadata = row.meta_json;
  if (!json_metadata && row.meta_url) json_metadata = await fetchFromUrl(row.meta_url);

  const result = { url: row.meta_url, hash: row.meta_hash, json_metadata };
  if (json_metadata) {
    resolved.set(key, result);
    res.setHeader('Cache-Control', 's-maxage=86400, stale-while-revalidate=604800');
  } else {
    res.setHeader('Cache-Control', 'no-store');
  }
  res.json(result);
}
