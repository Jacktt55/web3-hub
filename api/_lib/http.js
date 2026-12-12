/**
 * Server-only helpers for the /api routes: bounded-timeout fetch,
 * JSON responses with CDN cache headers, input validation.
 * Never imported by the browser bundle.
 */

// `public` is required for Vercel's CDN to actually cache the
// function response (verified live: without it X-Vercel-Cache
// stays MISS); s-maxage/SWR values are the spec's.
export const CACHE_CONTROL =
  'public, s-maxage=60, stale-while-revalidate=300';
export const NO_STORE = 'no-store';

/** Fetch with a strict AbortController timeout. Throws on failure. */
export async function fetchWithTimeout(url, { timeoutMs, ...init } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs ?? 7000);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * JSON GET with a strict per-attempt timeout + retries on
 * 5xx/network/timeout (public explorers have 500 stretches and
 * whale addresses answer slowly; a retry often hits a warm
 * upstream cache — same 3-attempt policy as the browser path.
 * 4xx never retries). The error message names the upstream
 * status class only — never the URL, which may carry the
 * Alchemy key.
 */
export async function fetchJsonUpstream(
  url,
  { timeoutMs = 6000, label = 'Upstream', attempts = 3 } = {},
) {
  let lastError = new Error(`${label} unreachable`);
  const backoffMs = [0, 500, 1500].slice(0, attempts);
  for (let attempt = 0; attempt < backoffMs.length; attempt++) {
    const attemptStarted = Date.now();
    if (backoffMs[attempt] > 0) {
      await new Promise((r) => setTimeout(r, backoffMs[attempt]));
    }
    try {
      const res = await fetchWithTimeout(url, {
        timeoutMs,
        headers: { accept: 'application/json' },
      });
      if (res.ok) return await res.json();
      lastError = new Error(`${label} HTTP ${res.status}`);
      if (res.status < 500) break;
      // A slow 5xx already burned the budget; retrying would
      // double the function time for the same likely result.
      if (Date.now() - attemptStarted >= timeoutMs) break;
    } catch (e) {
      const timedOut = e instanceof Error && e.name === 'AbortError';
      lastError = new Error(
        timedOut ? `${label} timed out` : `${label} unreachable`,
      );
      // Timeout = the full budget is spent; a retry would spend
      // it again. Fast network failures still retry.
      if (timedOut) break;
    }
  }
  throw lastError;
}

/** POST JSON (Alchemy JSON-RPC) with timeout. Throws on failure. */
export async function postJsonUpstream(url, body, { timeoutMs = 7000, label = 'Upstream' } = {}) {
  let res;
  try {
    res = await fetchWithTimeout(url, {
      timeoutMs,
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw e instanceof Error && e.name === 'AbortError'
      ? new Error(`${label} timed out`)
      : new Error(`${label} unreachable`);
  }
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
  const json = await res.json();
  if (json && typeof json === 'object' && json.error) {
    // JSON-RPC error: surface the message class, never the request.
    throw new Error(`${label} RPC error`);
  }
  return json;
}

/** Send a JSON response with the route's cache policy. */
export function sendJson(res, status, body, cacheControl = CACHE_CONTROL) {
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(status).json(body);
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export function isValidAddress(v) {
  return typeof v === 'string' && ADDRESS_RE.test(v);
}

/** Read a single query param (Vercel may give string | string[]). */
export function queryParam(req, name) {
  const v = req.query?.[name];
  if (Array.isArray(v)) return v[0] ?? null;
  return typeof v === 'string' ? v : null;
}

/** Reject non-GET with 405. Returns true when handled. */
export function rejectNonGet(req, res) {
  if (req.method === 'GET') return false;
  res.setHeader('Allow', 'GET');
  sendJson(res, 405, { error: 'Method not allowed' }, NO_STORE);
  return true;
}
