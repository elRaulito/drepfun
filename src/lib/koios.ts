// Koios (https://koios.rest) — free, community-run Cardano API. Works without a key;
// set KOIOS_TOKEN (server) / NEXT_PUBLIC_KOIOS_TOKEN (browser) for higher rate limits.
export const KOIOS_BASE = 'https://api.koios.rest/api/v1';

function headers(): Record<string, string> {
  const token = process.env.KOIOS_TOKEN ?? process.env.NEXT_PUBLIC_KOIOS_TOKEN;
  return {
    accept: 'application/json',
    'content-type': 'application/json',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

export async function koiosGet<T>(path: string): Promise<T> {
  const r = await fetch(`${KOIOS_BASE}${path}`, { headers: headers() });
  if (!r.ok) throw new Error(`Koios ${r.status}: ${await r.text()}`);
  return r.json();
}

export async function koiosPost<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${KOIOS_BASE}${path}`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`Koios ${r.status}: ${await r.text()}`);
  return r.json();
}

export interface KoiosProposal {
  proposal_tx_hash: string;
  proposal_index: number;
  proposal_type: string;
  deposit: string;
  expiration: number | null;
  meta_url: string | null;
  meta_hash: string | null;
  meta_json: object | null;
}

// The proposal list (with inline metadata) is shared by the proposals and metadata routes.
// Cache it per server instance so a page load costs one Koios call, not one per proposal.
const CACHE_MS = 5 * 60 * 1000;
let cache: { at: number; data: Promise<KoiosProposal[]> } | null = null;

export function getProposals(): Promise<KoiosProposal[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  const data = koiosGet<KoiosProposal[]>(
    '/proposal_list?order=block_time.desc&select=block_time,proposal_tx_hash,proposal_index,proposal_type,deposit,expiration,meta_url,meta_hash,meta_json'
  );
  cache = { at: Date.now(), data };
  data.catch(() => { cache = null; });
  return data;
}
