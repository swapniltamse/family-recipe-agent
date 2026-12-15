import { buildUpstreamBody } from './_validate.js';

export const config = { runtime: 'edge' };

// Allowed origins: set ALLOWED_ORIGINS in Vercel env vars as comma-separated URLs,
// e.g. "https://familyrecipe.swapniltamse.com,https://yourdomain.com".
// Leave unset to allow all origins (dev mode).
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim()).filter(Boolean)
  : [];

function isAllowedOrigin(req) {
  if (ALLOWED_ORIGINS.length === 0) return true;
  const origin = req.headers.get('origin') || req.headers.get('referer') || '';
  return ALLOWED_ORIGINS.some(allowed => origin.startsWith(allowed));
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

const fail = (message, status = 400) => json({ error: { message } }, status);

export default async function handler(req) {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
  if (!isAllowedOrigin(req)) return fail('Forbidden', 403);

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return fail('API key not configured on server.', 500);

  let raw;
  try { raw = await req.json(); } catch { return fail('Invalid JSON.'); }

  const model = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001';
  const { body, error } = buildUpstreamBody(raw, model);
  if (error) return fail(error);

  let upstream;
  try {
    upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    return fail('Could not reach the recipe service.', 502);
  }

  const data = await upstream.json().catch(() => ({ error: { message: 'Bad upstream response.' } }));
  return json(data, upstream.status);
}
