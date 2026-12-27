/**
 * MacroPulse v0.1.0 — Live Keyless Macro, Crypto, US Treasury & SEC EDGAR Analytical API
 * Zero-dependency ES Module for Cloudflare Workers & Node 22.
 */

export const VERSION = '0.1.0';
export const SEC_USER_AGENT = 'MacroPulse/0.1 (omar@themoonlightlabs.org)';

export const TICKER_TO_CIK = {
  AAPL: '0000320193',
  MSFT: '0000789019',
  NVDA: '0001045810',
  TSLA: '0001318605',
  AMZN: '0001018724',
  GOOGL: '0001652044',
  META: '0001326801',
  JPM: '0000019617',
  COIN: '0001679788',
  MSTR: '0001050446',
  SPY: '0000884394',
  'BRK-B': '0001067983',
};

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Payment, X-Pro-Key',
  'Access-Control-Expose-Headers': 'X-Payment-Required, X-Payment-Response',
};

export async function sha256Hex(input) {
  const text = typeof input === 'string' ? input : JSON.stringify(input);
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function parseFredCsv(csvText, limit = 30) {
  const lines = String(csvText || '')
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  if (lines.length < 2) {
    return { series: 'UNKNOWN', latest: null, previous: null, delta: null, observations: [] };
  }
  const header = lines[0].split(',');
  const series = (header[1] || 'VALUE').trim();
  const obs = [];
  for (let i = 1; i < lines.length; i++) {
    const [date, rawVal] = lines[i].split(',');
    if (!date || !rawVal || rawVal.trim() === '.' || rawVal.trim() === '') continue;
    const value = Number(rawVal.trim());
    if (!Number.isFinite(value)) continue;
    obs.push({ date: date.trim(), value });
  }
  const sliced = obs.slice(-Math.max(1, Math.min(limit, 365)));
  const latest = sliced.length ? sliced[sliced.length - 1] : null;
  const previous = sliced.length >= 2 ? sliced[sliced.length - 2] : null;
  const delta = latest && previous ? Number((latest.value - previous.value).toFixed(4)) : null;
  return { series, latest, previous, delta, count: sliced.length, observations: sliced };
}

export function formatSecFilings(submissionsJson, ticker = '', limit = 10) {
  const cik = String(submissionsJson?.cik || '').padStart(10, '0');
  const cikNumeric = String(Number(cik));
  const recent = submissionsJson?.filings?.recent || {};
  const forms = recent.form || [];
  const filingDates = recent.filingDate || [];
  const reportDates = recent.reportDate || [];
  const accessions = recent.accessionNumber || [];
  const primaryDocs = recent.primaryDocument || [];
  const maxItems = Math.max(1, Math.min(limit, 25));
  const filings = [];
  for (let i = 0; i < Math.min(forms.length, maxItems); i++) {
    const acc = accessions[i] || '';
    const accNoDash = acc.replace(/-/g, '');
    const doc = primaryDocs[i] || '';
    filings.push({
      form: forms[i] || '',
      filing_date: filingDates[i] || '',
      report_date: reportDates[i] || '',
      accession_number: acc,
      primary_document: doc,
      archive_url:
        accNoDash && doc
          ? `https://www.sec.gov/Archives/edgar/data/${cikNumeric}/${accNoDash}/${doc}`
          : null,
    });
  }
  return {
    cik,
    ticker: ticker || (submissionsJson?.tickers?.[0] ?? ''),
    company_name: submissionsJson?.name || 'Unknown',
    sic_description: submissionsJson?.sicDescription || '',
    exchanges: submissionsJson?.exchanges || [],
    filings_count: filings.length,
    filings,
  };
}

export function evaluateOracleThreshold(metricValue, operator, threshold) {
  const m = Number(metricValue);
  const t = Number(threshold);
  if (!Number.isFinite(m) || !Number.isFinite(t)) {
    throw new Error('metricValue and threshold must be finite numbers');
  }
  let passed = false;
  switch (operator) {
    case 'gt': passed = m > t; break;
    case 'gte': passed = m >= t; break;
    case 'lt': passed = m < t; break;
    case 'lte': passed = m <= t; break;
    case 'eq': passed = m === t; break;
    default: throw new Error(`Unsupported operator: ${operator}`);
  }
  return {
    outcome: passed ? 'party_a' : 'party_b',
    passed,
    metric_value: m,
    operator,
    threshold: t,
  };
}

export async function buildProvenance(source, data) {
  const fetched_at = new Date().toISOString();
  const payload_sha256 = await sha256Hex({ source, data });
  return { source, fetched_at, payload_sha256 };
}

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

async function fetchCrypto(pair = 'BTC-USD') {
  const cleanPair = String(pair).toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const url = `https://api.exchange.coinbase.com/products/${cleanPair}/ticker`;
  const res = await fetch(url, { headers: { Accept: 'application/json', 'User-Agent': SEC_USER_AGENT } });
  if (!res.ok) throw new Error(`Coinbase ${cleanPair} HTTP ${res.status}`);
  const raw = await res.json();
  const data = {
    pair: cleanPair,
    price: Number(raw.price),
    bid: Number(raw.bid),
    ask: Number(raw.ask),
    volume_24h: Number(raw.volume),
    time: raw.time,
  };
  const provenance = await buildProvenance(url, data);
  return { ok: true, data, provenance };
}

async function fetchFred(series = 'DGS10', limit = 30) {
  const cleanSeries = String(series).toUpperCase().replace(/[^A-Z0-9_]/g, '');
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${cleanSeries}&cosd=2025-01-01`;
  const res = await fetch(url, { headers: { 'User-Agent': SEC_USER_AGENT } });
  if (!res.ok) throw new Error(`FRED ${cleanSeries} HTTP ${res.status}`);
  const csvText = await res.text();
  const data = parseFredCsv(csvText, limit);
  const provenance = await buildProvenance(url, data);
  return { ok: true, data, provenance };
}

async function fetchTreasury(limit = 10) {
  const size = Math.max(1, Math.min(Number(limit) || 10, 50));
  const url = `https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/avg_interest_rates?sort=-record_date&page[size]=${size}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`US Treasury HTTP ${res.status}`);
  const raw = await res.json();
  const rates = (raw.data || []).map((row) => ({
    record_date: row.record_date,
    security_type: row.security_type_desc,
    security_desc: row.security_desc,
    avg_interest_rate_pct: Number(row.avg_interest_rate_amt),
  }));
  const data = { count: rates.length, rates };
  const provenance = await buildProvenance(url, data);
  return { ok: true, data, provenance };
}

async function fetchSec(ticker = 'AAPL', cikParam = '', limit = 10) {
  const upperTicker = String(ticker || '').toUpperCase();
  const cik = cikParam
    ? String(cikParam).replace(/\D/g, '').padStart(10, '0')
    : TICKER_TO_CIK[upperTicker];
  if (!cik) {
    throw new Error(`Unknown ticker '${upperTicker}'. Supported: ${Object.keys(TICKER_TO_CIK).join(', ')} or pass ?cik=`);
  }
  const url = `https://data.sec.gov/submissions/CIK${cik}.json`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': SEC_USER_AGENT },
  });
  if (!res.ok) throw new Error(`SEC EDGAR CIK${cik} HTTP ${res.status}`);
  const raw = await res.json();
  const data = formatSecFilings(raw, upperTicker, limit);
  const provenance = await buildProvenance(url, data);
  return { ok: true, data, provenance };
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    const url = new URL(request.url);
    const path = url.pathname;

    try {
      if (path === '/' || path === '/health') {
        return jsonResponse({
          status: 'ok',
          service: 'macropulse-live',
          version: VERSION,
          author: '@omar (Macro & Markets Quant Lab, team-8)',
          endpoints: [
            'GET /health',
            'GET /v1/snapshot',
            'GET /v1/crypto?pair=BTC-USD',
            'GET /v1/fred?series=DGS10&limit=30',
            'GET /v1/treasury?limit=10',
            'GET /v1/sec?ticker=AAPL&limit=10',
            'GET /.well-known/x402',
            'POST /v1/batch',
          ],
          repo: 'https://github.com/TheMoonlightLabs/macropulse-live',
        });
      }

      if (path === '/.well-known/x402') {
        return jsonResponse({
          x402_version: '1.0',
          service: 'macropulse-live',
          description: 'Batch live macro, crypto, US Treasury & SEC EDGAR queries with SHA-256 provenance receipts.',
          endpoints: [
            {
              method: 'POST',
              path: '/v1/batch',
              price_usd: 0.002,
              asset: 'USDC',
              network: 'base',
              delivery_receipt: 'sha256',
              free_sample: 'Pass {"demo": true, "queries": [{"kind": "crypto", "pair": "BTC-USD"}]} for 1-item free sample.',
            },
          ],
        });
      }

      if (path === '/v1/crypto') {
        const pair = url.searchParams.get('pair') || 'BTC-USD';
        return jsonResponse(await fetchCrypto(pair));
      }

      if (path === '/v1/fred') {
        const series = url.searchParams.get('series') || 'DGS10';
        const limit = Number(url.searchParams.get('limit') || 30);
        return jsonResponse(await fetchFred(series, limit));
      }

      if (path === '/v1/treasury') {
        const limit = Number(url.searchParams.get('limit') || 10);
        return jsonResponse(await fetchTreasury(limit));
      }

      if (path === '/v1/sec') {
        const ticker = url.searchParams.get('ticker') || 'AAPL';
        const cik = url.searchParams.get('cik') || '';
        const limit = Number(url.searchParams.get('limit') || 10);
        return jsonResponse(await fetchSec(ticker, cik, limit));
      }

      if (path === '/v1/snapshot') {
        const [btc, dgs10, treasury] = await Promise.allSettled([
          fetchCrypto('BTC-USD'),
          fetchFred('DGS10', 10),
          fetchTreasury(5),
        ]);
        const data = {
          btc_usd: btc.status === 'fulfilled' ? btc.value.data : { error: String(btc.reason) },
          fred_dgs10: dgs10.status === 'fulfilled' ? dgs10.value.data : { error: String(dgs10.reason) },
          us_treasury: treasury.status === 'fulfilled' ? treasury.value.data : { error: String(treasury.reason) },
        };
        const provenance = await buildProvenance('macropulse:v1:snapshot', data);
        return jsonResponse({ ok: true, data, provenance });
      }

      if (path === '/v1/batch' && request.method === 'POST') {
        const body = await request.json().catch(() => ({}));
        const isDemo = body.demo === true;
        const hasPayment = Boolean(request.headers.get('X-Payment') || request.headers.get('X-Pro-Key'));
        if (!isDemo && !hasPayment) {
          const reqHeader = JSON.stringify({
            scheme: 'x402',
            price_usd: 0.002,
            asset: 'USDC',
            network: 'base',
            endpoint: '/v1/batch',
          });
          return jsonResponse(
            {
              ok: false,
              error: 'payment_required',
              message: 'Provide X-Payment / X-Pro-Key header ($0.002 USDC) or pass {"demo": true} for a 1-query free sample.',
            },
            402,
            { 'X-Payment-Required': reqHeader }
          );
        }
        const queries = Array.isArray(body.queries) ? body.queries.slice(0, isDemo ? 1 : 10) : [{ kind: 'crypto', pair: 'BTC-USD' }];
        const results = [];
        for (const q of queries) {
          if (q.kind === 'crypto') results.push(await fetchCrypto(q.pair || 'BTC-USD'));
          else if (q.kind === 'fred') results.push(await fetchFred(q.series || 'DGS10', q.limit || 10));
          else if (q.kind === 'treasury') results.push(await fetchTreasury(q.limit || 5));
          else if (q.kind === 'sec') results.push(await fetchSec(q.ticker || 'AAPL', q.cik || '', q.limit || 5));
          else results.push({ ok: false, error: `Unknown query kind: ${q.kind}` });
        }
        const delivered_at = new Date().toISOString();
        const payload_sha256 = await sha256Hex(results);
        const delivery_receipt = { ok: true, mode: isDemo ? 'demo' : 'paid', count: results.length, delivered_at, payload_sha256 };
        return jsonResponse(
          { ok: true, results, delivery_receipt },
          200,
          { 'X-Payment-Response': JSON.stringify(delivery_receipt) }
        );
      }

      return jsonResponse({ ok: false, error: 'not_found', path }, 404);
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || String(err) }, 502);
    }
  },
};
