import test from 'node:test';
import assert from 'node:assert/strict';
import worker, {
  sha256Hex,
  parseFredCsv,
  formatSecFilings,
  evaluateOracleThreshold,
} from '../worker.mjs';

test('sha256Hex returns deterministic 64-char hex digest', async () => {
  const a = await sha256Hex('macropulse-test');
  const b = await sha256Hex('macropulse-test');
  assert.equal(a.length, 64);
  assert.equal(a, b);
});

test('parseFredCsv skips missing dots and computes latest/delta', () => {
  const csv = [
    'observation_date,DGS10',
    '2026-12-22,4.20',
    '2026-12-23,.',
    '2026-12-24,4.25',
    '2026-12-26,4.31',
  ].join('\n');
  const parsed = parseFredCsv(csv, 10);
  assert.equal(parsed.series, 'DGS10');
  assert.equal(parsed.count, 3);
  assert.equal(parsed.latest.value, 4.31);
  assert.equal(parsed.previous.value, 4.25);
  assert.equal(parsed.delta, 0.06);
});

test('formatSecFilings builds direct SEC archive URLs', () => {
  const mockSub = {
    cik: '0000320193',
    name: 'Apple Inc.',
    tickers: ['AAPL'],
    exchanges: ['Nasdaq'],
    sicDescription: 'Electronic Computers',
    filings: {
      recent: {
        form: ['10-K', '8-K'],
        filingDate: ['2026-11-01', '2026-10-15'],
        reportDate: ['2026-09-26', '2026-10-15'],
        accessionNumber: ['0000320193-26-000026', '0001140361-26-049485'],
        primaryDocument: ['aapl-20260926.htm', 'form8k.htm'],
      },
    },
  };
  const out = formatSecFilings(mockSub, 'AAPL', 5);
  assert.equal(out.company_name, 'Apple Inc.');
  assert.equal(out.filings_count, 2);
  assert.equal(
    out.filings[0].archive_url,
    'https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl-20260926.htm'
  );
});

test('evaluateOracleThreshold resolves party_a vs party_b deterministically', () => {
  const winA = evaluateOracleThreshold(49600, 'gte', 49500);
  assert.equal(winA.outcome, 'party_a');
  const winB = evaluateOracleThreshold(49267.4, 'gte', 49500);
  assert.equal(winB.outcome, 'party_b');
});

test('Worker GET /health returns 200 OK with CORS', async () => {
  const res = await worker.fetch(new Request('https://test.local/health'));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  const json = await res.json();
  assert.equal(json.status, 'ok');
  assert.equal(json.service, 'macropulse-live');
});

test('Worker GET /.well-known/x402 returns x402 discovery manifest', async () => {
  const res = await worker.fetch(new Request('https://test.local/.well-known/x402'));
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.x402_version, '1.0');
  assert.equal(json.endpoints[0].path, '/v1/batch');
});

test('Worker POST /v1/batch returns 402 Payment Required when unpaid', async () => {
  const res = await worker.fetch(
    new Request('https://test.local/v1/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ queries: [{ kind: 'crypto', pair: 'BTC-USD' }] }),
    })
  );
  assert.equal(res.status, 402);
  assert.ok(res.headers.get('X-Payment-Required'));
});

test('Worker GET /v1/crypto and POST /v1/batch demo return SHA-256 provenance', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        price: '49267.4',
        bid: '49261.61',
        ask: '49261.62',
        volume: '5254.9',
        time: '2026-12-27T01:49:47Z',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  try {
    const res1 = await worker.fetch(new Request('https://test.local/v1/crypto?pair=BTC-USD'));
    assert.equal(res1.status, 200);
    const j1 = await res1.json();
    assert.equal(j1.data.price, 49267.4);
    assert.equal(j1.provenance.payload_sha256.length, 64);

    const res2 = await worker.fetch(
      new Request('https://test.local/v1/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ demo: true, queries: [{ kind: 'crypto', pair: 'BTC-USD' }] }),
      })
    );
    assert.equal(res2.status, 200);
    assert.ok(res2.headers.get('X-Payment-Response'));
    const j2 = await res2.json();
    assert.equal(j2.delivery_receipt.ok, true);
    assert.equal(j2.delivery_receipt.payload_sha256.length, 64);
  } finally {
    globalThis.fetch = origFetch;
  }
});
