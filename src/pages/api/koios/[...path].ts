import type { NextApiRequest, NextApiResponse } from 'next';
import { KOIOS_BASE } from '../../../lib/koios';

// Same-origin proxy for browser-side Koios calls (Mesh KoiosProvider). Koios answers CORS
// preflights but omits Access-Control-Allow-Origin on actual responses, so browsers block them.
export const config = { api: { bodyParser: false } };

async function readBody(req: NextApiRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  return Buffer.concat(chunks);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const path = ([] as string[]).concat(req.query.path ?? []).join('/');
  // Koios v1 endpoints are single lowercase segments (tip, epoch_params, utxo_info, submittx, ...)
  if (!/^[a-z_]+$/.test(path)) return res.status(400).json({ error: 'Invalid Koios endpoint' });
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end();

  const qs = req.url?.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  const token = process.env.KOIOS_TOKEN ?? process.env.NEXT_PUBLIC_KOIOS_TOKEN;
  const headers: Record<string, string> = { accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (req.headers['content-type']) headers['content-type'] = req.headers['content-type'];

  try {
    const r = await fetch(`${KOIOS_BASE}/${path}${qs}`, {
      method: req.method,
      headers,
      body: req.method === 'POST' ? await readBody(req) : undefined,
    });
    res.status(r.status);
    res.setHeader('content-type', r.headers.get('content-type') ?? 'application/json');
    res.send(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.status(502).json({ error: 'Koios unreachable' });
  }
}
